begin;

create table cargotrack_private.shipment_search_identifiers (
  shipment_key text primary key,
  vin_numbers jsonb not null check (jsonb_typeof(vin_numbers) = 'array'),
  container_numbers jsonb not null check (jsonb_typeof(container_numbers) = 'array')
);
alter table cargotrack_private.shipment_search_identifiers enable row level security;
revoke all on cargotrack_private.shipment_search_identifiers from public, anon, authenticated;

create unique index shipments_master_id_unique
  on public.shipments (upper(btrim(snapshot ->> 'masterId')))
  where nullif(btrim(snapshot ->> 'masterId'), '') is not null;

create function cargotrack_private.preserve_shipment_search_identifiers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_key text;
  saved cargotrack_private.shipment_search_identifiers%rowtype;
begin
  if tg_op = 'DELETE' then
    target_key := upper(coalesce(nullif(btrim(old.snapshot ->> 'masterId'), ''), old.reference));
    saved.vin_numbers := case when jsonb_typeof(old.snapshot -> 'vinNumbers') = 'array' then old.snapshot -> 'vinNumbers' else '[]'::jsonb end;
    saved.container_numbers := case when jsonb_typeof(old.snapshot -> 'containerNumbers') = 'array' then old.snapshot -> 'containerNumbers' else '[]'::jsonb end;
    if saved.vin_numbers <> '[]'::jsonb or saved.container_numbers <> '[]'::jsonb then
      insert into cargotrack_private.shipment_search_identifiers as identifiers (shipment_key, vin_numbers, container_numbers)
        values (target_key, saved.vin_numbers, saved.container_numbers)
      on conflict on constraint shipment_search_identifiers_pkey do update
        set vin_numbers = excluded.vin_numbers, container_numbers = excluded.container_numbers;
    else
      delete from cargotrack_private.shipment_search_identifiers as identifiers where identifiers.shipment_key = target_key;
    end if;
    return old;
  end if;

  target_key := upper(nullif(btrim(new.snapshot ->> 'masterId'), ''));
  if target_key is not null then
    select identifiers.* into saved
      from cargotrack_private.shipment_search_identifiers as identifiers
      where identifiers.shipment_key = target_key;
    if found then
      if not (new.snapshot ? 'vinNumbers') then
        new.snapshot := jsonb_set(new.snapshot, '{vinNumbers}', saved.vin_numbers);
      end if;
      if not (new.snapshot ? 'containerNumbers') then
        new.snapshot := jsonb_set(new.snapshot, '{containerNumbers}', saved.container_numbers);
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function cargotrack_private.preserve_shipment_search_identifiers() from public, anon, authenticated;

create trigger archive_shipment_search_identifiers
  before delete on public.shipments
  for each row execute function cargotrack_private.preserve_shipment_search_identifiers();

create trigger restore_shipment_search_identifiers
  before insert on public.shipments
  for each row execute function cargotrack_private.preserve_shipment_search_identifiers();

commit;
