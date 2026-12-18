-- Staff can be granted and revoked from the admin screen instead of by SQL.
begin;

create or replace function public.store_staff_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_store_admin() then raise exception 'ไม่มีสิทธิ์จัดการร้าน'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', s.user_id, 'email', u.email, 'name', p.display_name,
      'created_at', s.created_at, 'is_me', s.user_id = auth.uid()) order by s.created_at), '[]'::jsonb)
    from public.staff_members s
    join auth.users u on u.id = s.user_id
    left join public.profiles p on p.id = s.user_id);
end;
$$;

create or replace function public.store_staff_change(change text, staff_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid; confirmed timestamptz; wanted text := lower(btrim(coalesce(staff_email, '')));
begin
  if not public.is_store_admin() then raise exception 'ไม่มีสิทธิ์จัดการร้าน'; end if;
  if wanted = '' then raise exception 'กรุณาระบุอีเมล'; end if;
  select id, email_confirmed_at into target, confirmed from auth.users where lower(email) = wanted;
  if target is null then
    raise exception 'ไม่พบบัญชีสมาชิกอีเมลนี้ ให้เจ้าของอีเมลสมัครสมาชิกที่หน้าร้านก่อน';
  end if;
  -- Serialise changes so two admins cannot remove each other at the same moment.
  perform pg_advisory_xact_lock(hashtext('store_staff_change'));
  if change = 'add' then
    if confirmed is null then raise exception 'บัญชีนี้ยังไม่ได้ยืนยันอีเมล'; end if;
    insert into public.staff_members(user_id) values (target) on conflict (user_id) do nothing;
    if not found then raise exception 'บัญชีนี้เป็นพนักงานอยู่แล้ว'; end if;
  elsif change = 'remove' then
    if target = auth.uid() then raise exception 'ถอนสิทธิ์ของตัวเองไม่ได้ ให้พนักงานอีกคนเป็นผู้ถอน'; end if;
    delete from public.staff_members where user_id = target;
    if not found then raise exception 'บัญชีนี้ไม่ได้เป็นพนักงาน'; end if;
  else
    raise exception 'คำสั่งไม่ถูกต้อง';
  end if;
  insert into public.audit_log(actor, action, entity_id, details)
  values (auth.uid(), 'staff_' || change, target::text, jsonb_build_object('email', wanted));
end;
$$;

revoke all on function public.store_staff_list() from public, anon;
revoke all on function public.store_staff_change(text, text) from public, anon;
grant execute on function public.store_staff_list() to authenticated;
grant execute on function public.store_staff_change(text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
