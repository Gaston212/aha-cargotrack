create or replace function cargotrack_private.redeem_workspace_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    invite_code text := lower(btrim(new.raw_user_meta_data ->> 'workspace_invite'));
    invite_role text;
begin
    if invite_code is null or char_length(invite_code) not between 4 and 128 or
       coalesce(new.email, '') !~ '^[a-z0-9][a-z0-9._-]{0,62}@aha-app\.com$' then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    select role into invite_role
    from cargotrack_private.role_invite_codes
    where code_hash = sha256(convert_to(invite_code, 'UTF8'))
    for share;

    if not found then
        raise exception 'Invalid CargoTrack invitation';
    end if;

    insert into public.workspace_members (user_id, role)
    values (new.id, invite_role);

    update auth.users
    set raw_user_meta_data = raw_user_meta_data - 'workspace_invite'
    where id = new.id;

    return new;
end;
$$;
