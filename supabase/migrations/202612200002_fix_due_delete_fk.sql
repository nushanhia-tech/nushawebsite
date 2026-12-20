begin;

alter table public.printer_bills
  drop constraint if exists printer_bills_due_id_fkey,
  add constraint printer_bills_due_id_fkey
    foreign key (due_id) references public.work_items(id) on delete cascade;

create or replace function public.admin_manage_item(item_id uuid, operation text, fields jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  item public.work_items%rowtype;
  points integer;
begin
  if public.portal_role() is distinct from 'admin' then raise exception 'Administrator access is required.'; end if;
  select * into item from public.work_items where id = item_id for update;
  if not found then raise exception 'Item unavailable.'; end if;

  if operation = 'delete' and item.kind in ('activity','booking','due','notice','result','support','outreach') then
    if item.kind = 'due' then
      delete from public.printer_bills where due_id = admin_manage_item.item_id;
      delete from public.work_items where related_id = admin_manage_item.item_id and kind = 'payment';
    end if;
    delete from public.work_items where id = admin_manage_item.item_id;
  elsif operation = 'mark_paid' and item.kind = 'due' and item.status = 'Pending' then
    update public.work_items set status = 'Paid' where id = item_id;
  elsif operation = 'edit' and item.kind = 'activity' then
    points := nullif(fields->>'score','')::integer;
    update public.work_items set title = trim(fields->>'title'), detail = trim(fields->>'detail'),
      scheduled_on = nullif(fields->>'scheduled_on','')::date,
      score = points, status = case when points is null then 'Pending' else 'Evaluated' end,
      admin_details = jsonb_build_object('time', fields->>'time', 'category', fields->>'category',
        'stage', fields->>'stage', 'month', fields->>'month', 'file', fields->>'file')
    where id = item_id;
  elsif operation = 'edit' and item.kind = 'outreach' and fields->>'category' in ('Article','Poem','Story') then
    update public.work_items set title = trim(fields->>'title'), detail = trim(fields->>'detail'),
      public_details = public_details || jsonb_build_object('category', fields->>'category',
        'author_name', fields->>'author_name', 'author_role', fields->>'author_role',
        'thumbnail', fields->>'thumbnail', 'author_photo', fields->>'author_photo')
    where id = item_id;
  else
    raise exception 'That action cannot be applied to this item.';
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
