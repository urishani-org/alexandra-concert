create type public.app_role as enum ('admin','manager','performer','announcer');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select, insert, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create table public.invites (
  email text primary key,
  role app_role not null default 'performer',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.invites to authenticated;
grant all on public.invites to service_role;
alter table public.invites enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_member(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id)
$$;
create or replace function public.can_manage(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('admin','manager'))
$$;

create policy "members read profiles" on public.profiles for select to authenticated using (public.is_member(auth.uid()) or id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid());

create policy "read own or members read roles" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.is_member(auth.uid()));
create policy "admin insert roles" on public.user_roles for insert to authenticated with check (public.has_role(auth.uid(),'admin'));
create policy "admin delete roles" on public.user_roles for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create policy "admin manage invites" on public.invites for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare inv record;
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (new.id, new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
    new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  if lower(new.email) = 'uri.shani@gmail.com' then
    insert into public.user_roles(user_id, role) values (new.id, 'admin') on conflict do nothing;
  end if;
  select * into inv from public.invites where lower(email) = lower(new.email);
  if found then
    insert into public.user_roles(user_id, role) values (new.id, inv.role) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- when admin adds an invite for an existing user, grant immediately
create or replace function public.apply_invite()
returns trigger language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(new.email);
  if uid is not null then
    insert into public.user_roles(user_id, role) values (uid, new.role) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger on_invite_added after insert on public.invites for each row execute function public.apply_invite();

create table public.pieces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '',
  composer text not null default '',
  duration_sec integer not null default 0,
  announcement text not null default '',
  announce_sec integer not null default 30,
  applause_sec integer not null default 20,
  taught_by_alexandra boolean not null default false,
  links text[] not null default '{}',
  audio_path text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.pieces to authenticated;
grant all on public.pieces to service_role;
alter table public.pieces enable row level security;
create policy "members read pieces" on public.pieces for select to authenticated using (public.is_member(auth.uid()));
create policy "owner or manager insert pieces" on public.pieces for insert to authenticated with check (public.is_member(auth.uid()) and (owner_id = auth.uid() or public.can_manage(auth.uid())));
create policy "owner or manager update pieces" on public.pieces for update to authenticated using (owner_id = auth.uid() or public.can_manage(auth.uid()));
create policy "owner or manager delete pieces" on public.pieces for delete to authenticated using (owner_id = auth.uid() or public.can_manage(auth.uid()));

create table public.program_items (
  id uuid primary key default gen_random_uuid(),
  position integer not null default 0,
  kind text not null default 'piece',
  piece_id uuid references public.pieces(id) on delete cascade,
  break_minutes integer not null default 15,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.program_items to authenticated;
grant all on public.program_items to service_role;
alter table public.program_items enable row level security;
create policy "members read program" on public.program_items for select to authenticated using (public.is_member(auth.uid()));
create policy "managers write program" on public.program_items for all to authenticated using (public.can_manage(auth.uid())) with check (public.can_manage(auth.uid()));

create table public.concert_settings (
  id integer primary key default 1,
  opening_announcement text not null default '',
  opening_sec integer not null default 120,
  changeover_sec integer not null default 45,
  start_time text not null default '19:00',
  constraint single_row check (id = 1)
);
grant select, insert, update on public.concert_settings to authenticated;
grant all on public.concert_settings to service_role;
alter table public.concert_settings enable row level security;
create policy "members read settings" on public.concert_settings for select to authenticated using (public.is_member(auth.uid()));
create policy "managers write settings" on public.concert_settings for update to authenticated using (public.can_manage(auth.uid()) or public.has_role(auth.uid(),'announcer'));
insert into public.concert_settings (id) values (1);

create policy "members read audio" on storage.objects for select to authenticated using (bucket_id = 'audio' and public.is_member(auth.uid()));
create policy "members upload audio" on storage.objects for insert to authenticated with check (bucket_id = 'audio' and public.is_member(auth.uid()));
create policy "members delete audio" on storage.objects for delete to authenticated using (bucket_id = 'audio' and public.is_member(auth.uid()));