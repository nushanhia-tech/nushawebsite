begin;

create or replace function public.record_programme_attendance(
  booking_uuid uuid,
  admission text,
  entry_type text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_role text := public.portal_role();
  booking public.work_items%rowtype;
  student public.profiles%rowtype;
  lookup text := trim(coalesce(admission, ''));
  inserted_id uuid;
begin
  if actor_role not in ('class', 'wing', 'admin') then
    raise exception 'Class, Wing, or Admin access is required.';
  end if;
  if entry_type not in ('participant', 'audience') then
    raise exception 'Choose participant or audience.';
  end if;
  if lookup = '' then
    raise exception 'Enter or scan a student admission number.';
  end if;

  select * into booking from public.work_items
  where id = booking_uuid and kind = 'booking' and status = 'Approved';
  if not found then
    raise exception 'Approved programme booking not found.';
  end if;
  if actor_role <> 'admin' and booking.owner_id <> auth.uid() then
    raise exception 'You can only manage your own approved programmes.';
  end if;

  if lookup like 'NUSHA-MEMBER:%' then
    lookup := trim(substring(lookup from 14));
  end if;

  select * into student from public.profiles
  where role = 'student' and active
    and (lower(coalesce(member_number, '')) = lower(lookup) or id::text = lookup)
  limit 1;
  if not found then
    raise exception 'No active student found for "%".', lookup;
  end if;

  insert into public.programme_attendance (booking_id, student_id, recorded_by, role_type)
  values (booking_uuid, student.id, auth.uid(), entry_type)
  on conflict (booking_id, student_id, role_type) do nothing
  returning id into inserted_id;

  return jsonb_build_object(
    'status', case when inserted_id is null then 'already_recorded' else 'added' end,
    'student_id', student.id,
    'student_name', student.display_name,
    'admission', coalesce(student.member_number, ''),
    'dsu_number', coalesce(student.dsu_number, ''),
    'batch', coalesce(student.batch, ''),
    'class_union', coalesce(student.class_union, ''),
    'phone', coalesce(student.phone, ''),
    'role_type', entry_type
  );
end;
$$;

create or replace function public.programme_conduct_entries(booking_uuid uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor_role text := public.portal_role();
  booking public.work_items%rowtype;
begin
  if actor_role not in ('class', 'wing', 'admin') then
    raise exception 'Access denied.';
  end if;
  select * into booking from public.work_items where id = booking_uuid and kind = 'booking';
  if not found then
    return jsonb_build_object('attendance', '[]'::jsonb, 'winners', '[]'::jsonb);
  end if;
  if actor_role <> 'admin' and booking.owner_id <> auth.uid() then
    raise exception 'Access denied.';
  end if;

  return jsonb_build_object(
    'attendance', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'student_id', p.id,
        'student_name', p.display_name,
        'admission', coalesce(p.member_number, ''),
        'dsu_number', coalesce(p.dsu_number, ''),
        'batch', coalesce(p.batch, ''),
        'class_union', coalesce(p.class_union, ''),
        'phone', coalesce(p.phone, ''),
        'role_type', a.role_type,
        'created_at', a.created_at
      ) order by a.created_at desc)
      from public.programme_attendance a
      join public.profiles p on p.id = a.student_id
      where a.booking_id = booking_uuid
    ), '[]'::jsonb),
    'winners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'student_id', p.id,
        'student_name', p.display_name,
        'admission', coalesce(p.member_number, ''),
        'dsu_number', coalesce(p.dsu_number, ''),
        'placement', w.detail,
        'created_at', w.created_at
      ) order by w.created_at desc)
      from public.work_items w
      join public.profiles p on p.id = w.recipient_id
      where w.kind = 'result' and w.admin_details->>'booking_id' = booking_uuid::text
    ), '[]'::jsonb)
  );
end;
$$;

notify pgrst, 'reload schema';

commit;
