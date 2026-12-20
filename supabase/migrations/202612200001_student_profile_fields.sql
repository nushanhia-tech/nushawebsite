begin;

alter table public.profiles
  add column if not exists father_name text,
  add column if not exists address text,
  add column if not exists date_of_birth date,
  add column if not exists phone text,
  add column if not exists batch text,
  add column if not exists class_union text;

notify pgrst, 'reload schema';

commit;
