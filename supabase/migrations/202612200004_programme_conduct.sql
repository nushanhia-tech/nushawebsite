begin;

create table if not exists public.programme_attendance (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.work_items(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  recorded_by uuid not null default auth.uid() references public.profiles(id),
  role_type text not null check (role_type in ('participant', 'audience')),
  created_at timestamptz not null default now(),
  unique (booking_id, student_id, role_type)
);

create index if not exists programme_attendance_booking_idx on public.programme_attendance(booking_id);
create index if not exists programme_attendance_student_idx on public.programme_attendance(student_id);

alter table public.programme_attendance enable row level security;
revoke all on public.programme_attendance from anon, authenticated;
grant select on public.programme_attendance to authenticated;

create policy programme_attendance_select on public.programme_attendance
  for select to authenticated using (
    public.portal_role() = 'admin'
    or student_id = auth.uid()
    or exists (
      select 1 from public.work_items w
      where w.id = booking_id and w.owner_id = auth.uid()
    )
  );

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
    'role_type', entry_type
  );
end;
$$;

create or replace function public.record_programme_winner(
  booking_uuid uuid,
  admission text,
  placement text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_role text := public.portal_role();
  booking public.work_items%rowtype;
  student public.profiles%rowtype;
  lookup text := trim(coalesce(admission, ''));
  result_text text := trim(coalesce(placement, ''));
  result_id uuid;
begin
  if actor_role not in ('class', 'wing', 'admin') then
    raise exception 'Class, Wing, or Admin access is required.';
  end if;
  if lookup = '' or result_text = '' then
    raise exception 'Enter both the winner admission number and placement/result.';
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

  insert into public.work_items (
    owner_id, recipient_id, kind, title, detail, status, scheduled_on, admin_details
  ) values (
    auth.uid(),
    student.id,
    'result',
    booking.title,
    result_text,
    'Published',
    booking.scheduled_on,
    jsonb_build_object('booking_id', booking_uuid, 'admission', coalesce(student.member_number, ''))
  ) returning id into result_id;

  return jsonb_build_object(
    'id', result_id,
    'student_name', student.display_name,
    'admission', coalesce(student.member_number, ''),
    'placement', result_text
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

create or replace function public.student_attendance_summary()
returns table(
  id uuid,
  booking_id uuid,
  programme_title text,
  scheduled_on date,
  organizer_name text,
  role_type text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    a.id,
    a.booking_id,
    w.title as programme_title,
    w.scheduled_on,
    org.display_name as organizer_name,
    a.role_type,
    a.created_at
  from public.programme_attendance a
  join public.work_items w on w.id = a.booking_id
  left join public.profiles org on org.id = w.owner_id
  where a.student_id = auth.uid()
  order by a.created_at desc;
$$;

create or replace function public.admin_attendance_report()
returns table(
  id uuid,
  booking_id uuid,
  programme_title text,
  scheduled_on date,
  organizer_name text,
  student_id uuid,
  student_name text,
  admission text,
  class_name text,
  batch text,
  class_union text,
  role_type text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    a.id,
    a.booking_id,
    w.title as programme_title,
    w.scheduled_on,
    org.display_name as organizer_name,
    s.id as student_id,
    s.display_name as student_name,
    coalesce(s.member_number, '') as admission,
    coalesce(c.display_name, s.class_union, '') as class_name,
    coalesce(s.batch, '') as batch,
    coalesce(s.class_union, '') as class_union,
    a.role_type,
    a.created_at
  from public.programme_attendance a
  join public.work_items w on w.id = a.booking_id
  join public.profiles s on s.id = a.student_id
  left join public.profiles org on org.id = w.owner_id
  left join public.profiles c on c.id = s.class_id
  where public.portal_role() = 'admin'
  order by a.created_at desc;
$$;

revoke all on function
  public.record_programme_attendance(uuid, text, text),
  public.record_programme_winner(uuid, text, text),
  public.programme_conduct_entries(uuid),
  public.student_attendance_summary(),
  public.admin_attendance_report()
from public, anon;

grant execute on function
  public.record_programme_attendance(uuid, text, text),
  public.record_programme_winner(uuid, text, text),
  public.programme_conduct_entries(uuid),
  public.student_attendance_summary(),
  public.admin_attendance_report()
to authenticated;

notify pgrst, 'reload schema';

commit;
