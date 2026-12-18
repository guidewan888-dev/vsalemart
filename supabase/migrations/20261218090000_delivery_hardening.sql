-- Final-delivery hardening. Additive: no existing rows are deleted or rewritten.
-- Covers coupon entitlement limits, return/refund state machine with ledger effects,
-- review integrity and rating aggregation, customer receipt confirmation,
-- sold counters, quotation reuse after cancellation, and reconciliation reporting.
begin;

-- 1. Coupon entitlement -------------------------------------------------------
alter table public.coupons
  add column if not exists usage_limit integer check (usage_limit is null or usage_limit > 0),
  add column if not exists per_user_limit integer check (per_user_limit is null or per_user_limit > 0);
alter table public.orders
  add column if not exists coupon_id uuid references public.coupons(id),
  add column if not exists refunded_at timestamptz,
  add column if not exists completed_at timestamptz;
create index if not exists orders_coupon_idx on public.orders(coupon_id) where coupon_id is not null;

-- A cancelled or expired order releases its quotation so the customer can order again.
alter table public.orders drop constraint if exists orders_quote_id_key;
create unique index if not exists orders_live_quote on public.orders(quote_id)
  where quote_id is not null and status <> 'cancelled';

create or replace function public.store_checkout(lines jsonb, address_id uuid, shipping_id uuid, billing_id uuid, coupon_code text, request_key uuid, quote_ref uuid default null, note text default '', commit_order boolean default false, expected_total numeric default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); oid uuid; existing uuid; cfg jsonb; addr jsonb; tax jsonb; sm shipping_methods; p products; v product_variants; line jsonb; qty int; vid uuid; unit numeric; subtotal numeric:=0; discount_value numeric:=0; fee numeric; total_weight numeric:=0; tax_value numeric; total_value numeric; cp coupons; q quotes; snapshot jsonb:='[]'; wt numeric; rate numeric; used_total int; used_mine int;
begin
 if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
 if commit_order is null then raise exception 'คำขอไม่ถูกต้อง';end if;
 if request_key is null then raise exception 'คำขอไม่สมบูรณ์'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||request_key::text,0));
 select id into existing from orders where user_id=uid and idempotency_key=request_key;
 if existing is not null then return jsonb_build_object('id',existing); end if;
 select value into cfg from store_settings where id='store';
 if not coalesce((cfg->>'checkout_enabled')::boolean,false) or coalesce(cfg->>'bank_account','')='' or coalesce(cfg->>'bank_holder','')='' or coalesce(cfg->>'tax_id','')='' or coalesce(cfg->>'address','')='' or cfg->>'vat_rate' is null then raise exception 'ร้านยังไม่เปิดรับคำสั่งซื้อ กรุณาติดต่อร้าน'; end if;
 rate:=(cfg->>'vat_rate')::numeric; if rate<0 or rate>100 then raise exception 'การตั้งค่าภาษีไม่ถูกต้อง'; end if;
 select to_jsonb(a)-'user_id' into addr from addresses a where a.id=address_id and user_id=uid;
 if addr is null then raise exception 'กรุณาเลือกที่อยู่จัดส่ง'; end if;
 if billing_id is not null then select to_jsonb(t)-'user_id' into tax from tax_profiles t where t.id=billing_id and user_id=uid; if tax is null then raise exception 'ข้อมูลภาษีไม่ถูกต้อง'; end if; end if;
 select * into sm from shipping_methods where id=shipping_id and active;
 if sm.id is null or sm.base_fee is null then raise exception 'ยังไม่มีวิธีจัดส่งที่พร้อมใช้งาน'; end if;
 if quote_ref is not null then
 select * into q from quotes where id=quote_ref and user_id=uid for update;
 if q.id is null or q.status<>'sent' or q.offered_total is null or q.expires_at is null or q.expires_at<=now() then raise exception 'ใบเสนอราคาไม่พร้อมใช้งานหรือหมดอายุ'; end if;
 if not exists(select 1 from business_accounts where user_id=uid and status='approved') then raise exception 'บัญชีองค์กรยังไม่ได้รับอนุมัติ'; end if;
 lines:=q.items;
 end if;
 if lines is null or jsonb_typeof(lines)<>'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'กรุณาเลือกสินค้า 1–100 รายการ'; end if;
 -- Consistent lock order limits cross-order deadlocks. Each duplicate is decremented within this transaction.
 for line in select value from jsonb_array_elements(lines) order by value->>'product_id',value->>'variant_id' loop
 qty:=(line->>'quantity')::int; if qty is null or qty<1 or qty>10000 then raise exception 'จำนวนสินค้าไม่ถูกต้อง'; end if;
 select * into p from products where id=(line->>'product_id')::uuid and is_active and not is_demo for update;
 if p.id is null then raise exception 'สินค้าไม่พร้อมจำหน่าย'; end if;
 vid:=nullif(line->>'variant_id','')::uuid; unit:=p.price; wt:=null;
 if exists(select 1 from product_variants where product_id=p.id) and vid is null then raise exception 'กรุณาเลือกตัวเลือกสินค้า'; end if;
 if vid is not null then
 select * into v from product_variants where id=vid and product_id=p.id for update;
 if v.id is null or v.stock<qty then raise exception 'ตัวเลือกสินค้ามีสต็อกไม่เพียงพอ'; end if;
 if qty<coalesce(v.minimum_purchase_quantity,1) or qty>coalesce(v.maximum_purchase_quantity,10000) then raise exception 'จำนวนสินค้าอยู่นอกเงื่อนไขการซื้อ'; end if;
 unit:=v.price;wt:=v.weight_kg;if commit_order then update product_variants set stock=stock-qty where id=vid;end if;
 end if;
 if p.stock<qty then raise exception 'สินค้ามีสต็อกไม่เพียงพอ'; end if;
 if exists(select 1 from business_accounts where user_id=uid and status='approved') then
 select least(unit,coalesce(min(w.price),unit)) into unit from wholesale_prices w where w.product_id=p.id and w.variant_id is not distinct from vid and w.minimum_quantity<=qty;
 end if;
 if sm.mode='weight' and (wt is null or wt<=0) then raise exception 'สินค้ายังไม่มีน้ำหนัก กรุณาเลือกขนส่งราคาเดียวหรือติดต่อร้าน'; end if;
 total_weight:=total_weight+coalesce(wt,0)*qty;
 if commit_order then update products set stock=stock-qty where id=p.id;end if;
 subtotal:=subtotal+unit*qty;
 snapshot:=snapshot||jsonb_build_array(jsonb_build_object('product_id',p.id,'product_name',p.name,'variant_id',vid,'variant_name',case when vid is not null then v.name else null end,'unit_price',unit,'quantity',qty));
 end loop;
 if quote_ref is not null then
 -- An offered total is a merchandise discount, never a client-supplied order price.
 if q.offered_total>subtotal then raise exception 'ราคาสินค้าเปลี่ยน กรุณาขอใบเสนอราคาใหม่'; end if;
 discount_value:=subtotal-q.offered_total;
 elsif coalesce(trim(coupon_code),'')<>'' then
 -- Row lock serialises concurrent redemptions so limits cannot be exceeded.
 if commit_order then
 select * into cp from coupons where upper(code)=upper(trim(coupon_code)) and active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()) for update;
 else
 select * into cp from coupons where upper(code)=upper(trim(coupon_code)) and active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now());
 end if;
 if cp.id is null or subtotal<cp.minimum_total then raise exception 'คูปองไม่ถูกต้องหรือยอดไม่ถึงเงื่อนไข'; end if;
 -- Cancelled and expired orders return their entitlement automatically.
 select count(*),count(*) filter(where user_id=uid) into used_total,used_mine from orders where coupon_id=cp.id and status<>'cancelled';
 if cp.usage_limit is not null and used_total>=cp.usage_limit then raise exception 'คูปองนี้ถูกใช้ครบจำนวนสิทธิ์แล้ว'; end if;
 if cp.per_user_limit is not null and used_mine>=cp.per_user_limit then raise exception 'คุณใช้คูปองนี้ครบจำนวนสิทธิ์แล้ว'; end if;
 discount_value:=least(subtotal,case when cp.kind='percent' then round(subtotal*cp.amount/100,2) else cp.amount end);
 end if;
 fee:=case when sm.free_over is not null and subtotal-discount_value>=sm.free_over then 0 else sm.base_fee+case when sm.mode='weight' then ceil(total_weight)*sm.per_kg else 0 end end;
 total_value:=subtotal-discount_value+fee;
 if coalesce((cfg->>'prices_include_vat')::boolean,true) then tax_value:=round(total_value*rate/(100+rate),2);else tax_value:=round(total_value*rate/100,2);total_value:=total_value+tax_value;end if;
 if not commit_order then return jsonb_build_object('subtotal',subtotal,'discount',discount_value,'shipping_fee',fee,'vat_amount',tax_value,'vat_rate',rate,'total',total_value,'items',snapshot,'prices_include_vat',coalesce((cfg->>'prices_include_vat')::boolean,true)); end if;
 if expected_total is null or total_value<>expected_total then raise exception 'ยอดชำระเปลี่ยน กรุณาตรวจสอบยอดอีกครั้ง';end if;
 insert into orders(user_id,status,subtotal,shipping_fee,discount,total,shipping_address,tax_snapshot,seller_snapshot,vat_amount,vat_rate,shipping_method_id,idempotency_key,payment_due_at,quote_id,customer_note,coupon_id)
 values(uid,'pending',subtotal,fee,discount_value,total_value,addr,tax,jsonb_build_object('name',cfg->>'name','tax_id',cfg->>'tax_id','address',cfg->>'address','branch',cfg->>'branch'),tax_value,rate,sm.id,request_key,now()+make_interval(hours=>greatest(1,least(168,coalesce((cfg->>'payment_hours')::int,24)))),quote_ref,left(note,2000),cp.id) returning id into oid;
 insert into order_items(order_id,product_id,product_name,variant_id,variant_name,unit_price,quantity) select oid,(j->>'product_id')::uuid,j->>'product_name',(j->>'variant_id')::uuid,j->>'variant_name',(j->>'unit_price')::numeric,(j->>'quantity')::int from jsonb_array_elements(snapshot)j;
 if quote_ref is not null then update quotes set status='accepted' where id=quote_ref; else delete from cart_items where user_id=uid;end if;
 insert into notifications(user_id,title,message,href) values(uid,'รับคำสั่งซื้อแล้ว','กรุณาชำระเงินและแนบสลิปก่อนหมดเวลา','/account/orders/'||oid);
 return jsonb_build_object('id',oid);
end $$;

-- 2. Order side effects kept in one place ------------------------------------
create or replace function private.order_status_effects() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Sold counters follow confirmed payment, never an unpaid reservation.
  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid' and old.payment_status is distinct from 'refunded' then
    update public.products p set sold_count = p.sold_count + s.qty
    from (select product_id, sum(quantity)::int qty from public.order_items
          where order_id = new.id and product_id is not null group by product_id) s
    where p.id = s.product_id;
  end if;
  if new.payment_status = 'refunded' and old.payment_status = 'paid' then
    update public.products p set sold_count = greatest(0, p.sold_count - s.qty)
    from (select product_id, sum(quantity)::int qty from public.order_items
          where order_id = new.id and product_id is not null group by product_id) s
    where p.id = s.product_id;
  end if;
  -- A cancelled order frees an unexpired quotation for another attempt.
  if new.status = 'cancelled' and old.status <> 'cancelled' and new.quote_id is not null then
    update public.quotes set status = 'sent' where id = new.quote_id and status = 'accepted';
  end if;
  return new;
end;
$$;
drop trigger if exists order_status_effects on public.orders;
create trigger order_status_effects after update of status, payment_status on public.orders
for each row execute function private.order_status_effects();

create or replace function private.stamp_order_times() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'completed' and old.status <> 'completed' then new.completed_at := now(); end if;
  if new.payment_status = 'refunded' and old.payment_status <> 'refunded' then new.refunded_at := now(); end if;
  return new;
end;
$$;
drop trigger if exists stamp_order_times on public.orders;
create trigger stamp_order_times before update of status, payment_status on public.orders
for each row execute function private.stamp_order_times();

-- 3. Customer confirms receipt ------------------------------------------------
create or replace function public.confirm_store_order_received(order_ref uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = order_ref and user_id = auth.uid() for update;
  if o.id is null then raise exception 'ไม่พบคำสั่งซื้อ'; end if;
  if o.status = 'completed' then return; end if;
  if o.status <> 'shipped' or o.payment_status <> 'paid' then
    raise exception 'ยืนยันรับสินค้าได้หลังร้านจัดส่งแล้วเท่านั้น';
  end if;
  update public.orders set status = 'completed', updated_at = now() where id = o.id;
  insert into public.audit_log(actor, action, entity_id) values (auth.uid(), 'confirm_received', o.id::text);
end;
$$;
revoke all on function public.confirm_store_order_received(uuid) from public, anon;
grant execute on function public.confirm_store_order_received(uuid) to authenticated;

-- 4. Returns and refunds ------------------------------------------------------
alter table public.return_requests
  add column if not exists restocked boolean not null default false,
  add column if not exists resolved_at timestamptz;
-- One open request per order; the customer may file again after a decision.
do $$ begin
  if not exists (select 1 from public.return_requests where status in ('requested','approved')
                 group by order_id having count(*) > 1) then
    create unique index if not exists return_one_open_per_order on public.return_requests(order_id)
      where status in ('requested','approved');
  end if;
end $$;

create or replace function private.guard_return_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.return_requests
             where order_id = new.order_id and status in ('requested','approved')) then
    raise exception 'คำสั่งซื้อนี้มีคำขอคืนสินค้าที่ร้านกำลังดำเนินการอยู่แล้ว';
  end if;
  if exists (select 1 from public.orders where id = new.order_id and payment_status = 'refunded') then
    raise exception 'คำสั่งซื้อนี้คืนเงินแล้ว';
  end if;
  if btrim(coalesce(new.reason,'')) = '' then raise exception 'กรุณาระบุรายละเอียดปัญหา'; end if;
  return new;
end;
$$;
drop trigger if exists guard_return_request on public.return_requests;
create trigger guard_return_request before insert on public.return_requests
for each row execute function private.guard_return_request();

-- 5. Reviews ------------------------------------------------------------------
create or replace function private.guard_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.user_id is not null and new.product_id is not null then
      perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':review:' || new.product_id::text, 0));
      if exists (select 1 from public.reviews where user_id = new.user_id and product_id = new.product_id) then
        raise exception 'คุณรีวิวสินค้านี้แล้ว';
      end if;
    end if;
    if btrim(coalesce(new.excerpt,'')) = '' then raise exception 'กรุณาเขียนรีวิว'; end if;
    return new;
  end if;
  -- Verified purchase is decided by order history at publication time, never by the client.
  if new.is_published and not old.is_published and new.user_id is not null then
    new.is_verified := exists (
      select 1 from public.order_items i join public.orders o on o.id = i.order_id
      where i.product_id = new.product_id and o.user_id = new.user_id and o.status = 'completed');
  end if;
  return new;
end;
$$;
drop trigger if exists guard_review on public.reviews;
create trigger guard_review before insert or update on public.reviews
for each row execute function private.guard_review();

create or replace function private.refresh_product_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  foreach target in array array[
    case when tg_op <> 'INSERT' then old.product_id end,
    case when tg_op <> 'DELETE' then new.product_id end] loop
    if target is not null then
      update public.products p set
        rating = (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.product_id = target and r.is_published),
        review_count = (select count(*) from public.reviews r where r.product_id = target and r.is_published)
      where p.id = target;
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists refresh_product_rating on public.reviews;
create trigger refresh_product_rating after insert or update or delete on public.reviews
for each row execute function private.refresh_product_rating();

-- 6. Staff actions: enforce the return state machine before the existing implementation.
create or replace function public.store_admin_action(action text, entity uuid, payload jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare order_ref uuid; r public.return_requests; o public.orders; i public.order_items; target text := payload->>'status';
begin
  if not public.is_store_admin() then
    raise exception 'ไม่มีสิทธิ์จัดการร้าน';
  end if;
  if action = 'payment' then
    select order_id into order_ref from public.payment_slips where id = entity;
    perform 1 from public.orders where id = order_ref for update;
    if not found or entity is distinct from (
      select id from public.payment_slips where order_id = order_ref and status = 'submitted'
      order by created_at desc limit 1
    ) then
      raise exception 'สลิปนี้ไม่ได้รอตรวจแล้ว กรุณาเปิดสลิปล่าสุดก่อนตรวจยอด';
    end if;
  elsif action = 'return' then
    select * into r from public.return_requests where id = entity for update;
    if r.id is null then raise exception 'ไม่พบคำขอคืนสินค้า'; end if;
    if not ((r.status = 'requested' and target in ('approved','rejected'))
         or (r.status = 'approved' and target in ('refunded','closed','rejected'))
         or (r.status = 'refunded' and target = 'closed')) then
      raise exception 'เปลี่ยนสถานะคำขอนี้ไม่ได้ (สถานะปัจจุบัน: %)', r.status;
    end if;
    if target = 'refunded' then
      select * into o from public.orders where id = r.order_id for update;
      -- A refund is recorded once per order and never exceeds what was paid.
      if o.payment_status <> 'paid' then raise exception 'คำสั่งซื้อนี้ไม่มียอดชำระที่คืนได้'; end if;
      -- Goods that never left the store return to stock and the order closes as cancelled.
      update public.orders set payment_status = 'refunded',
        status = case when o.status in ('paid','packing') then 'cancelled' else o.status end,
        updated_at = now() where id = o.id;
      if o.status in ('paid','packing') or coalesce((payload->>'restock')::boolean, false) then
        for i in select * from public.order_items where order_id = o.id order by product_id, variant_id loop
          update public.products set stock = stock + i.quantity where id = i.product_id;
          if i.variant_id is not null then
            update public.product_variants set stock = stock + i.quantity where id = i.variant_id;
          end if;
        end loop;
        update public.return_requests set restocked = true where id = r.id;
      end if;
    end if;
    if target in ('rejected','refunded','closed') then
      update public.return_requests set resolved_at = now() where id = r.id;
    end if;
    insert into public.notifications(user_id, title, message, href)
    values (r.user_id, 'อัปเดตคำขอคืนสินค้า',
      case target when 'approved' then 'ร้านอนุมัติคำขอแล้ว กรุณาดูรายละเอียดขั้นตอนถัดไป'
        when 'rejected' then 'ร้านไม่อนุมัติคำขอ: ' || coalesce(payload->>'note','')
        when 'refunded' then 'ร้านบันทึกการคืนเงินแล้ว'
        else 'ร้านปิดคำขอแล้ว' end,
      '/account/returns/' || r.id);
  elsif action = 'support' then
    if btrim(coalesce(payload->>'reply','')) = '' then raise exception 'กรุณาเขียนคำตอบ'; end if;
  end if;
  perform private.store_admin_action_impl(action, entity, payload);
  if action = 'support' then
    insert into public.notifications(user_id, title, message, href)
    select user_id, 'ร้านตอบข้อความของคุณแล้ว', left(payload->>'reply', 200), '/contact'
    from public.support_tickets where id = entity;
  end if;
end;
$$;
revoke all on function public.store_admin_action(text,uuid,jsonb) from public, anon;
grant execute on function public.store_admin_action(text,uuid,jsonb) to authenticated;

-- 7. Dashboard figures come only from recorded orders -----------------------
create or replace function public.store_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_store_admin() then raise exception 'ไม่มีสิทธิ์'; end if;
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'products', (select count(*) from products where is_active),
      'slips', (select count(*) from payment_slips where status='submitted'),
      'toShip', (select count(*) from orders where status in ('paid','packing')),
      'paidTotal', (select coalesce(sum(total),0) from orders where payment_status='paid'),
      'refundedTotal', (select coalesce(sum(total),0) from orders where payment_status='refunded'),
      'orders', (select count(*) from orders),
      'awaitingPayment', (select count(*) from orders where status='pending'),
      'cancelled', (select count(*) from orders where status='cancelled'),
      'completed', (select count(*) from orders where status='completed'),
      'openReturns', (select count(*) from return_requests where status in ('requested','approved')),
      'openTickets', (select count(*) from support_tickets where status='open'),
      'lowStock', (select count(*) from products where is_active and not is_demo and stock<=10),
      'customers', (select count(*) from profiles)),
    'recent', (select coalesce(jsonb_agg(t),'[]') from (select id,reference,total,status,created_at from orders order by created_at desc limit 10)t),
    'daily', (select coalesce(jsonb_agg(d order by d.day desc),'[]') from (
      select (created_at at time zone 'Asia/Bangkok')::date as day,
        count(*) as orders,
        coalesce(sum(total) filter (where payment_status='paid'),0) as paid,
        coalesce(sum(total) filter (where payment_status='refunded'),0) as refunded,
        count(*) filter (where status='cancelled') as cancelled
      from orders where created_at >= now() - interval '90 days' group by 1) d),
    'topProducts', (select coalesce(jsonb_agg(t),'[]') from (
      select i.product_name as name, sum(i.quantity)::int as quantity, sum(i.quantity*i.unit_price) as amount
      from order_items i join orders o on o.id=i.order_id where o.payment_status='paid'
      group by i.product_name order by 2 desc limit 10) t));
end $$;
revoke all on function public.store_dashboard() from public, anon;
grant execute on function public.store_dashboard() to authenticated;

notify pgrst, 'reload schema';
commit;
