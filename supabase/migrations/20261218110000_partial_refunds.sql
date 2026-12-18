-- Partial refunds: a return can refund part of what was paid. The order keeps
-- its paid state until the whole amount has been returned.
begin;

alter table public.orders
  add column if not exists refunded_amount numeric(12,2) not null default 0;
update public.orders set refunded_amount = total
  where payment_status = 'refunded' and refunded_amount = 0;
alter table public.orders drop constraint if exists orders_refunded_amount_check;
alter table public.orders add constraint orders_refunded_amount_check
  check (refunded_amount >= 0 and refunded_amount <= total);
alter table public.return_requests
  add column if not exists refund_amount numeric(12,2) check (refund_amount is null or refund_amount > 0);

create or replace function public.store_admin_action(action text, entity uuid, payload jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare order_ref uuid; r public.return_requests; o public.orders; i public.order_items;
  target text := payload->>'status'; remaining numeric(12,2); amount numeric(12,2); requested text;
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
      if o.payment_status <> 'paid' then raise exception 'คำสั่งซื้อนี้ไม่มียอดชำระที่คืนได้'; end if;
      -- Refunds never exceed what was paid, across every request on the order.
      remaining := o.total - o.refunded_amount;
      requested := btrim(coalesce(payload->>'amount', ''));
      if requested = '' then
        amount := remaining;
      elsif requested !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'ยอดคืนเงินไม่ถูกต้อง';
      else
        amount := requested::numeric;
      end if;
      if amount <= 0 or amount > remaining then
        raise exception 'ยอดคืนเงินต้องมากกว่า 0 และไม่เกิน % บาท', remaining;
      end if;
      update public.return_requests set refund_amount = amount where id = r.id;
      if amount = remaining then
        -- Everything is returned. Goods that never left the store go back to
        -- stock and the order closes as cancelled.
        update public.orders set payment_status = 'refunded', refunded_amount = o.total,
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
      else
        -- The store cannot know which units came back from an amount alone.
        if coalesce((payload->>'restock')::boolean, false) then
          raise exception 'การคืนเงินบางส่วนไม่คืนสต็อกอัตโนมัติ กรุณาปรับจำนวนสินค้าที่รับคืนในเมนูปรับสต็อก';
        end if;
        update public.orders set refunded_amount = o.refunded_amount + amount, updated_at = now()
          where id = o.id;
      end if;
    end if;
    if target in ('rejected','refunded','closed') then
      update public.return_requests set resolved_at = now() where id = r.id;
    end if;
    insert into public.notifications(user_id, title, message, href)
    values (r.user_id, 'อัปเดตคำขอคืนสินค้า',
      case target when 'approved' then 'ร้านอนุมัติคำขอแล้ว กรุณาดูรายละเอียดขั้นตอนถัดไป'
        when 'rejected' then 'ร้านไม่อนุมัติคำขอ: ' || coalesce(payload->>'note','')
        when 'refunded' then 'ร้านบันทึกการคืนเงิน ' || to_char(amount, 'FM999,999,990.00') || ' บาทแล้ว'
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

-- A new return can be filed while part of the payment is still refundable.
-- (Fully refunded orders are already refused by guard_return_request.)

-- Dashboard: received money is net of refunds; refunds are what was returned.
create or replace function public.store_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_store_admin() then raise exception 'ไม่มีสิทธิ์'; end if;
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'products', (select count(*) from products where is_active),
      'slips', (select count(*) from payment_slips where status='submitted'),
      'toShip', (select count(*) from orders where status in ('paid','packing')),
      'paidTotal', (select coalesce(sum(total - refunded_amount),0) from orders where payment_status='paid'),
      'refundedTotal', (select coalesce(sum(refunded_amount),0) from orders),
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
        coalesce(sum(total - refunded_amount) filter (where payment_status='paid'),0) as paid,
        coalesce(sum(refunded_amount),0) as refunded,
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
