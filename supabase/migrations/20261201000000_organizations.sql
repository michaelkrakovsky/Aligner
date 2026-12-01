-- Organizations and members (roadmap Phase 1). Maps move from one owner to
-- the organization's workspace: every member can read every map in it, and
-- the map's owner_id records whose perspective (author) it is.

-- Tables -------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  -- Copied from the session when the person joins, so member lists can show
  -- who someone is without reading auth.users.
  email text,
  joined_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index organization_members_user_idx on public.organization_members (user_id);

-- Invites wait here until the person signs in with that email and accepts.
create table public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 320),
  role text not null default 'member' check (role in ('admin', 'member')),
  invited_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);

create index organization_invites_email_idx on public.organization_invites (email);

-- Helpers ------------------------------------------------------------------
-- Security definer so policies can check membership without running the
-- members table's own policies (which would recurse).

create function public.is_org_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = (select auth.uid())
  );
$$;

create function public.is_org_admin(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org
      and m.user_id = (select auth.uid())
      and m.role = 'admin'
  );
$$;

-- The signed-in person's email, lowercased, as invites store it.
create function public.session_email() returns text
language sql stable set search_path = '' as $$
  select lower(nullif((select auth.jwt()) ->> 'email', ''));
$$;

-- Creates an organization with the caller as its first admin.
create function public.create_organization(org_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  new_id uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.organizations (name, created_by)
    values (btrim(org_name), uid)
    returning id into new_id;
  insert into public.organization_members (organization_id, user_id, role, email)
    values (new_id, uid, 'admin', public.session_email());
  return new_id;
end;
$$;

-- Joins the organization of an invite sent to the caller's email.
create function public.accept_invite(invite_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  invite public.organization_invites;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into invite from public.organization_invites i
    where i.id = invite_id and i.email = public.session_email();
  if not found then
    raise exception 'Invite not found' using errcode = 'P0002';
  end if;
  insert into public.organization_members (organization_id, user_id, role, email)
    values (invite.organization_id, uid, invite.role, invite.email)
    on conflict (organization_id, user_id) do nothing;
  delete from public.organization_invites where id = invite.id;
  return invite.organization_id;
end;
$$;

revoke execute on function
  public.is_org_member(uuid),
  public.is_org_admin(uuid),
  public.session_email(),
  public.create_organization(text),
  public.accept_invite(uuid)
from public, anon;
grant execute on function
  public.is_org_member(uuid),
  public.is_org_admin(uuid),
  public.session_email(),
  public.create_organization(text),
  public.accept_invite(uuid)
to authenticated;

-- Every organization keeps at least one admin. Cascades (the organization
-- or the person's account being deleted) are allowed through.
create function public.keep_last_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;
  if old.role = 'admin'
    and (tg_op = 'DELETE' or new.role <> 'admin')
    and not exists (
      select 1 from public.organization_members m
      where m.organization_id = old.organization_id
        and m.role = 'admin'
        and m.user_id <> old.user_id
    )
  then
    raise exception 'An organization needs at least one admin' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger organization_members_keep_last_admin
  before update or delete on public.organization_members
  for each row execute function public.keep_last_admin();

-- Row level security -------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invites enable row level security;

-- Organizations are created through create_organization(); only the name
-- can change.
revoke insert, update, delete on public.organizations from anon, authenticated;
grant update (name) on public.organizations to authenticated;

create policy "Members and invitees can read the organization" on public.organizations
  for select to authenticated using (
    public.is_org_member(id)
    or exists (
      select 1 from public.organization_invites i
      where i.organization_id = organizations.id and i.email = public.session_email()
    )
  );
create policy "Admins can rename the organization" on public.organizations
  for update to authenticated
  using (public.is_org_admin(id))
  with check (public.is_org_admin(id));

-- People join through create_organization() and accept_invite(); admins can
-- change roles; anyone can leave and admins can remove people.
revoke insert, update on public.organization_members from anon, authenticated;
grant update (role) on public.organization_members to authenticated;

create policy "Members can see who else is in the organization" on public.organization_members
  for select to authenticated using (public.is_org_member(organization_id));
create policy "Admins can change roles" on public.organization_members
  for update to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));
create policy "Admins can remove members and anyone can leave" on public.organization_members
  for delete to authenticated using (
    public.is_org_admin(organization_id) or user_id = (select auth.uid())
  );

revoke update on public.organization_invites from anon, authenticated;

create policy "Admins and the invited person can see invites" on public.organization_invites
  for select to authenticated using (
    public.is_org_admin(organization_id) or email = public.session_email()
  );
create policy "Admins can invite" on public.organization_invites
  for insert to authenticated with check (
    public.is_org_admin(organization_id) and invited_by = (select auth.uid())
  );
create policy "Admins can revoke and the invited person can decline" on public.organization_invites
  for delete to authenticated using (
    public.is_org_admin(organization_id) or email = public.session_email()
  );

-- Maps move into organizations ---------------------------------------------
-- Each person who already has maps gets an organization of their own, as
-- its admin, and their maps move into it.

create temporary table personal_organizations as
  select owners.owner_id, gen_random_uuid() as organization_id, lower(u.email) as email
  from (select distinct owner_id from public.maps) owners
  join auth.users u on u.id = owners.owner_id;

insert into public.organizations (id, name, created_by)
  select organization_id,
    coalesce(nullif(split_part(email, '@', 1), ''), 'My') || '''s organization',
    owner_id
  from personal_organizations;

insert into public.organization_members (organization_id, user_id, role, email)
  select organization_id, owner_id, 'admin', email from personal_organizations;

alter table public.maps
  add column organization_id uuid references public.organizations (id) on delete cascade;
update public.maps m set organization_id = p.organization_id
  from personal_organizations p where p.owner_id = m.owner_id;
drop table personal_organizations;

alter table public.maps drop column workspace_id;
alter table public.maps rename column organization_id to workspace_id;
alter table public.maps alter column workspace_id set not null;

-- Rank is each author's own stack rank within the organization.
drop index public.maps_owner_rank_idx;
create index maps_workspace_owner_rank_idx on public.maps (workspace_id, owner_id, rank);

drop policy "Owners can read their maps" on public.maps;
drop policy "Owners can create maps" on public.maps;
drop policy "Owners can update their maps" on public.maps;
drop policy "Owners can delete their maps" on public.maps;

create policy "Members can read the organization's maps" on public.maps
  for select to authenticated using (public.is_org_member(workspace_id));
create policy "Members can create maps as themselves" on public.maps
  for insert to authenticated with check (
    owner_id = (select auth.uid()) and public.is_org_member(workspace_id)
  );
create policy "Authors can update their maps" on public.maps
  for update to authenticated
  using (owner_id = (select auth.uid()) and public.is_org_member(workspace_id))
  with check (owner_id = (select auth.uid()) and public.is_org_member(workspace_id));
create policy "Authors and admins can delete maps" on public.maps
  for delete to authenticated using (
    (owner_id = (select auth.uid()) and public.is_org_member(workspace_id))
    or public.is_org_admin(workspace_id)
  );
