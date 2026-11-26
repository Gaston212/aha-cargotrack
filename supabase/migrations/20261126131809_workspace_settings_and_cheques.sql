begin;

create table public.workspace_records (
    name text primary key check (name in ('inputs', 'cheques')),
    revision integer not null default 1,
    snapshot jsonb not null check (jsonb_typeof(snapshot) = 'array')
);

insert into public.workspace_records (name, snapshot)
values ('inputs', '[]'), ('cheques', '[]');

alter table public.workspace_records enable row level security;
revoke all on public.workspace_records from public, anon, authenticated;
grant select on public.workspace_records to authenticated;
grant update (snapshot) on public.workspace_records to authenticated;

create policy "Members read workspace records" on public.workspace_records
    for select to authenticated
    using (exists (select 1 from public.workspace_members where user_id = (select auth.uid())));

create policy "Admins update workspace records" on public.workspace_records
    for update to authenticated
    using (exists (select 1 from public.workspace_members where user_id = (select auth.uid()) and role = 'admin'))
    with check (exists (select 1 from public.workspace_members where user_id = (select auth.uid()) and role = 'admin'));

create trigger advance_workspace_record_revision
    before update on public.workspace_records
    for each row execute function public.advance_shipment_revision();

insert into storage.buckets (id, name, public, file_size_limit)
values ('cargotrack-documents', 'cargotrack-documents', false, 26214400);

create policy "Members read shipment documents" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'cargotrack-documents'
        and exists (select 1 from public.workspace_members where user_id = (select auth.uid()))
        and exists (select 1 from public.shipments where reference = split_part(storage.objects.name, '/', 1))
    );

create policy "Admins attach shipment documents" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'cargotrack-documents'
        and exists (select 1 from public.workspace_members where user_id = (select auth.uid()) and role = 'admin')
        and exists (select 1 from public.shipments where reference = split_part(storage.objects.name, '/', 1))
    );

commit;
