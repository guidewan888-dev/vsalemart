begin;

-- A formerly preselected registration status with no rate was never confirmed.
update public.store_settings
set value = value || '{"vat_registered":null}'::jsonb, updated_at = now()
where id = 'store' and value->'checkout_enabled' = 'false'::jsonb
  and value->'vat_registered' = 'true'::jsonb and value->>'vat_rate' is null;

create function public.save_store_settings(changes jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare saved jsonb;
begin
  if not public.is_store_admin() then
    raise exception 'ไม่มีสิทธิ์จัดการร้าน';
  end if;
  if jsonb_typeof(changes) is distinct from 'object' then
    raise exception 'ข้อมูลตั้งค่าร้านไม่ถูกต้อง';
  end if;
  update public.store_settings set value = value || changes, updated_at = now()
  where id = 'store' returning value into strict saved;
  return saved;
end;
$$;
revoke all on function public.save_store_settings(jsonb) from public, anon;
grant execute on function public.save_store_settings(jsonb) to authenticated;

-- Check the exact slip before delegating to the existing order state machine.
alter function public.store_admin_action(text,uuid,jsonb) rename to store_admin_action_impl;
alter function public.store_admin_action_impl(text,uuid,jsonb) set schema private;
revoke all on function private.store_admin_action_impl(text,uuid,jsonb) from public, anon, authenticated;

create function public.store_admin_action(action text, entity uuid, payload jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare order_ref uuid;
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
  end if;
  perform private.store_admin_action_impl(action, entity, payload);
end;
$$;
revoke all on function public.store_admin_action(text,uuid,jsonb) from public, anon;
grant execute on function public.store_admin_action(text,uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';

commit;
