begin;

create table cargotrack_private.role_invite_codes (
    role text primary key check (role in ('user', 'admin')),
    code_hash bytea not null unique
);
alter table cargotrack_private.role_invite_codes enable row level security;
revoke all on cargotrack_private.role_invite_codes from public, anon, authenticated;

create table cargotrack_private.approved_signups (
    username text primary key check (
        username ~ '^[a-z0-9][a-z0-9._-]{0,62}$'
        and right(username, 1) <> '.' and strpos(username, '..') = 0
    ),
    role text not null check (role in ('user', 'admin'))
);
alter table cargotrack_private.approved_signups enable row level security;
revoke all on cargotrack_private.approved_signups from public, anon, authenticated;

create function cargotrack_private.set_invite_code(target_role text, new_code text)
returns void
language plpgsql
set search_path = ''
as $$
begin
    if new_code is null or char_length(btrim(new_code)) not between 4 and 128 then
        raise exception 'Use 4 to 128 characters for the invite code';
    end if;

    insert into cargotrack_private.role_invite_codes (role, code_hash)
    values (target_role, sha256(convert_to(lower(btrim(new_code)), 'UTF8')))
    on conflict (role) do update set code_hash = excluded.code_hash;
end;
$$;

revoke execute on function cargotrack_private.set_invite_code(text, text)
from public, anon, authenticated;

create or replace function cargotrack_private.redeem_workspace_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    invite_code text := new.raw_user_meta_data ->> 'workspace_invite';
    signup_username text := split_part(lower(new.email), '@', 1);
    invite_role text;
begin
    if invite_code is null and not exists (
        select 1 from cargotrack_private.approved_signups where username = signup_username
    ) then
        return new;
    end if;

    if invite_code is null or char_length(btrim(invite_code)) not between 4 and 128 or
       coalesce(new.email, '') !~ '^[a-z0-9][a-z0-9._-]{0,62}@aha-app\.com$' then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    select role into invite_role
    from cargotrack_private.role_invite_codes
    where code_hash = sha256(convert_to(lower(btrim(invite_code)), 'UTF8'))
    for share;

    if not found then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    delete from cargotrack_private.approved_signups
    where username = signup_username and role = invite_role;

    if not found then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    insert into public.workspace_members (user_id, role) values (new.id, invite_role);

    update auth.users
    set raw_user_meta_data = raw_user_meta_data - 'workspace_invite'
    where id = new.id;

    return new;
end;
$$;

commit;
