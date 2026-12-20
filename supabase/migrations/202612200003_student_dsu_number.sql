begin;

alter table public.profiles
  add column if not exists dsu_number text;

notify pgrst, 'reload schema';

commit;
