create table public.offers (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  betrag_cents integer not null check (betrag_cents between 0 and 10000000),
  nachricht text check (char_length(nachricht) <= 500),
  status text not null default 'offen' check (status in ('offen','angenommen','abgelehnt','zurueckgezogen')),
  created_at timestamptz not null default now(),
  entschieden_at timestamptz
);
create index offers_conv_idx on public.offers (conversation_id, created_at);
create index offers_listing_idx on public.offers (listing_id, status);
-- pro Chat höchstens eine offene Kaufanfrage
create unique index offers_eine_offene on public.offers (conversation_id) where status = 'offen';

alter table public.offers enable row level security;
create policy "Kaufanfragen der Beteiligten" on public.offers for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));
create policy "Kaufanfrage als Käufer senden" on public.offers for insert to authenticated
  with check (
    (select auth.uid()) = buyer_id and status = 'offen' and not (select public.ist_gesperrt())
    and exists (select 1 from public.conversations c
                where c.id = conversation_id and c.buyer_id = offers.buyer_id
                  and c.seller_id = offers.seller_id and c.listing_id = offers.listing_id)
    and exists (select 1 from public.listings l where l.id = listing_id and l.status <> 'verkauft' and l.expires_at > now())
  );
-- Änderungen nur über die Funktionen unten

create or replace function public.angebot_antworten(p_id uuid, p_annehmen boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from public.offers where id = p_id for update;
  if o.id is null then raise exception 'Kaufanfrage nicht gefunden'; end if;
  if o.seller_id <> auth.uid() then raise exception 'Nur der Verkäufer kann antworten'; end if;
  if o.status <> 'offen' then raise exception 'Diese Kaufanfrage ist nicht mehr offen'; end if;
  if public.ist_gesperrt() then raise exception 'Konto gesperrt'; end if;
  update public.offers set status = case when p_annehmen then 'angenommen' else 'abgelehnt' end, entschieden_at = now() where id = p_id;
  if p_annehmen then
    update public.listings set status = 'reserviert' where id = o.listing_id and status = 'aktiv';
    -- andere offene Anfragen zur selben Anzeige ablehnen
    update public.offers set status = 'abgelehnt', entschieden_at = now()
      where listing_id = o.listing_id and status = 'offen' and id <> p_id;
  end if;
  update public.conversations set last_message_at = now() where id = o.conversation_id;
  return case when p_annehmen then 'angenommen' else 'abgelehnt' end;
end; $$;

create or replace function public.angebot_zurueckziehen(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from public.offers where id = p_id for update;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'Kaufanfrage nicht gefunden'; end if;
  if o.status <> 'offen' then raise exception 'Diese Kaufanfrage ist nicht mehr offen'; end if;
  update public.offers set status = 'zurueckgezogen', entschieden_at = now() where id = p_id;
end; $$;

create or replace function public.touch_conversation_offer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end; $$;
create trigger offers_touch after insert on public.offers for each row execute function public.touch_conversation_offer();

revoke all on function public.angebot_antworten(uuid, boolean) from public, anon;
revoke all on function public.angebot_zurueckziehen(uuid) from public, anon;
grant execute on function public.angebot_antworten(uuid, boolean) to authenticated;
grant execute on function public.angebot_zurueckziehen(uuid) to authenticated;
revoke all on function public.touch_conversation_offer() from public, anon, authenticated;

alter publication supabase_realtime add table public.offers;
