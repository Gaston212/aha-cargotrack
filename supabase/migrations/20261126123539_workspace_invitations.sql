begin;

create schema cargotrack_private;
revoke all on schema cargotrack_private from public, anon, authenticated;

create table cargotrack_private.invitations (
    code_hash bytea primary key,
    expires_at timestamptz not null default (now() + interval '7 days')
);

create function cargotrack_private.redeem_workspace_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    invite_code text := new.raw_user_meta_data ->> 'workspace_invite';
begin
    -- Accounts provisioned by the project owner can be assigned a role separately.
    if invite_code is null then
        return new;
    end if;

    if pg_catalog.length(invite_code) <> 36 or
       coalesce(new.email, '') !~ '^[a-z0-9][a-z0-9._-]{0,62}@aha-app\.com$' then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    delete from cargotrack_private.invitations
    where code_hash = pg_catalog.sha256(pg_catalog.convert_to(invite_code, 'UTF8'))
      and expires_at > now();

    if not found then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    insert into public.workspace_members (user_id, role) values (new.id, 'user');

    update auth.users
    set raw_user_meta_data = raw_user_meta_data - 'workspace_invite'
    where id = new.id;

    return new;
end;
$$;

revoke execute on function cargotrack_private.redeem_workspace_invitation() from public, anon, authenticated;

create trigger cargotrack_redeem_workspace_invitation
    after insert on auth.users
    for each row execute function cargotrack_private.redeem_workspace_invitation();

commit;
