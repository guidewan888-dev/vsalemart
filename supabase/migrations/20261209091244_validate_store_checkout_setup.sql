begin;

create function public.store_settings_issues(settings jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select array_remove(array[
    case when btrim(coalesce(settings->>'name','')) = '' then 'ชื่อร้าน / ชื่อนิติบุคคล' end,
    case when btrim(coalesce(settings->>'address','')) = '' then 'ที่อยู่ร้านตามเอกสาร' end,
    case when coalesce(settings->>'tax_id','') !~ '^[0-9]{13}$' then 'เลขประจำตัวผู้เสียภาษี 13 หลัก' end,
    case when coalesce(settings->>'branch','') !~ '^[0-9]{5}$' then 'รหัสสาขา 5 หลัก' end,
    case when btrim(coalesce(settings->>'bank_name','')) = '' then 'ชื่อธนาคาร' end,
    case when coalesce(settings->>'bank_account','') !~ '^[0-9]{6,18}$' then 'เลขบัญชีรับเงิน 6–18 หลัก' end,
    case when btrim(coalesce(settings->>'bank_holder','')) = '' then 'ชื่อบัญชีรับเงิน' end,
    case when jsonb_typeof(settings->'vat_registered') is distinct from 'boolean' then 'สถานะการจด VAT' end,
    case when not (case when jsonb_typeof(settings->'vat_rate') = 'number' then
      (settings->>'vat_rate')::numeric between 0 and 100
      and (settings->>'vat_registered' is distinct from 'false' or (settings->>'vat_rate')::numeric = 0)
      else false end) then 'อัตรา VAT (0 หากไม่ได้จด VAT)' end,
    case when coalesce(settings->>'payment_hours','') !~ '^([1-9]|[1-9][0-9]|1[0-5][0-9]|16[0-8])$' then 'เวลาชำระเงิน 1–168 ชั่วโมง' end
  ], null);
$$;
revoke all on function public.store_settings_issues(jsonb) from public, anon;
grant execute on function public.store_settings_issues(jsonb) to authenticated;

create function public.validate_checkout_settings() returns trigger
language plpgsql set search_path = '' as $$
declare issues text[];
begin
  if new.id <> 'store' or new.value->'checkout_enabled' is distinct from 'true'::jsonb then
    return new;
  end if;
  issues := public.store_settings_issues(new.value);
  if cardinality(issues) > 0 then
    raise exception 'ตั้งค่าให้ครบก่อนเปิดรับคำสั่งซื้อ: %', array_to_string(issues, ', ');
  end if;
  if not exists (select 1 from public.shipping_methods where active) then
    raise exception 'เปิดใช้วิธีจัดส่งอย่างน้อยหนึ่งวิธีก่อนเปิดรับคำสั่งซื้อ';
  end if;
  return new;
end;
$$;
create trigger validate_checkout_settings before insert or update of value on public.store_settings
for each row execute function public.validate_checkout_settings();

-- Keep bank instructions out of the public configuration, even for logged-in visitors.
create or replace function public.checkout_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', value->>'name',
    'checkout_enabled', value->'checkout_enabled' = 'true'::jsonb
      and cardinality(public.store_settings_issues(value)) = 0
      and exists (select 1 from public.shipping_methods where active),
    'vat_registered', value->'vat_registered',
    'vat_rate', value->'vat_rate',
    'prices_include_vat', value->'prices_include_vat',
    'payment_hours', value->'payment_hours'
  ) from public.store_settings where id = 'store';
$$;

create schema if not exists private;
create table private.order_bank_instructions (
  order_id uuid primary key references public.orders(id) on delete cascade,
  instructions jsonb not null
);
alter table private.order_bank_instructions enable row level security;
revoke all on private.order_bank_instructions from public, anon, authenticated;

create function private.snapshot_checkout_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare settings jsonb;
begin
  select value into settings from public.store_settings where id = 'store';
  if not coalesce((public.checkout_config()->>'checkout_enabled')::boolean, false) then
    raise exception 'ร้านยังไม่พร้อมรับคำสั่งซื้อออนไลน์';
  end if;
  if new.tax_snapshot is not null and settings->'vat_registered' is distinct from 'true'::jsonb then
    raise exception 'ร้านยังไม่เปิดให้ขอใบกำกับภาษี';
  end if;
  insert into private.order_bank_instructions(order_id, instructions)
  values (new.id, jsonb_build_object('bank_name',settings->>'bank_name',
    'bank_account',settings->>'bank_account','bank_holder',settings->>'bank_holder'));
  return new;
end;
$$;
create trigger snapshot_checkout_settings after insert on public.orders
for each row when (new.idempotency_key is not null) execute function private.snapshot_checkout_settings();

create function public.order_bank_instructions(order_ref uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(b.instructions, case when nullif(s.value->>'bank_account','') is not null then
    jsonb_build_object('bank_name',s.value->>'bank_name','bank_account',s.value->>'bank_account',
      'bank_holder',s.value->>'bank_holder') end)
  from public.orders o
  left join private.order_bank_instructions b on b.order_id = o.id
  left join public.store_settings s on s.id = 'store'
  where o.id = order_ref and o.user_id = auth.uid()
    and o.status = 'pending' and o.payment_status in ('pending','rejected');
$$;
revoke all on function public.order_bank_instructions(uuid) from public, anon;
grant execute on function public.order_bank_instructions(uuid) to authenticated;

commit;
