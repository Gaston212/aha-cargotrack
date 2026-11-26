create table public.workspace_members (
    user_id uuid primary key references auth.users (id) on delete cascade,
    role text not null check (role in ('user', 'admin'))
);

create table public.shipments (
    id bigint generated always as identity primary key,
    reference text generated always as ('CT-' || id::text) stored unique,
    revision integer not null default 1,
    snapshot jsonb not null,
    constraint shipment_snapshot_shape check (
        jsonb_typeof(snapshot) = 'object'
        and snapshot ?& array['cargo', 'origin', 'destination', 'destinationCountry', 'carrier', 'eta', 'state']
        and jsonb_typeof(snapshot -> 'cargo') = 'string'
        and jsonb_typeof(snapshot -> 'origin') = 'string'
        and jsonb_typeof(snapshot -> 'destination') = 'string'
        and jsonb_typeof(snapshot -> 'destinationCountry') = 'string'
        and jsonb_typeof(snapshot -> 'carrier') = 'string'
        and jsonb_typeof(snapshot -> 'eta') = 'string'
        and jsonb_typeof(snapshot -> 'state') = 'string'
        and snapshot ->> 'state' in ('transit', 'arrived', 'berthed', 'port', 'delivered', 'closed')
        and (not (snapshot ? 'draftReference') or (
            jsonb_typeof(snapshot -> 'draftReference') = 'string'
            and char_length(btrim(snapshot ->> 'draftReference')) between 1 and 150
        ))
    )
);

alter table public.workspace_members enable row level security;
alter table public.shipments enable row level security;

revoke all on table public.workspace_members, public.shipments from public, anon, authenticated;
grant select on table public.workspace_members, public.shipments to authenticated;
grant insert (snapshot), update (snapshot) on table public.shipments to authenticated;
grant delete on table public.shipments to authenticated;
grant usage on sequence public.shipments_id_seq to authenticated;

create policy "Members read their own role" on public.workspace_members
    for select to authenticated
    using (user_id = (select auth.uid()));

create policy "Members read shipments" on public.shipments
    for select to authenticated
    using (exists (
        select 1 from public.workspace_members
        where user_id = (select auth.uid())
    ));

create policy "Admins create shipments" on public.shipments
    for insert to authenticated
    with check (exists (
        select 1 from public.workspace_members
        where user_id = (select auth.uid()) and role = 'admin'
    ));

create policy "Admins update shipments" on public.shipments
    for update to authenticated
    using (exists (
        select 1 from public.workspace_members
        where user_id = (select auth.uid()) and role = 'admin'
    ))
    with check (exists (
        select 1 from public.workspace_members
        where user_id = (select auth.uid()) and role = 'admin'
    ));

create policy "Admins delete shipments" on public.shipments
    for delete to authenticated
    using (exists (
        select 1 from public.workspace_members
        where user_id = (select auth.uid()) and role = 'admin'
    ));

create function public.advance_shipment_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.revision := old.revision + 1;
    return new;
end;
$$;

revoke execute on function public.advance_shipment_revision() from public, anon, authenticated;

create trigger advance_shipment_revision
    before update on public.shipments
    for each row execute function public.advance_shipment_revision();
