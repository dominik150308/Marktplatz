-- ===== Admins und Sperren =====
create table public.admins (user_id uuid primary key references public.profiles(id) on delete cascade);
alter table public.admins enable row level security;
-- keine Policies: niemand liest/schreibt die Tabelle direkt über die API

alter table public.profiles add column gesperrt boolean not null default false;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.ist_gesperrt()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select gesperrt from public.profiles where id = auth.uid()), false);
$$;

-- Nur Admins dürfen "gesperrt" ändern
create or replace function public.schuetze_gesperrt()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.gesperrt is distinct from old.gesperrt and not public.is_admin() then
    new.gesperrt := old.gesperrt;
  end if;
  return new;
end; $$;
create trigger profiles_schuetze_gesperrt before update on public.profiles
for each row execute function public.schuetze_gesperrt();

-- ===== Ablaufdatum =====
alter table public.listings add column expires_at timestamptz not null default (now() + interval '60 days');
create index listings_expires_idx on public.listings (expires_at);

-- Lesbar: aktive (nicht abgelaufene) Anzeigen für alle, eigene immer, Admins alles
drop policy "Inserate lesbar" on public.listings;
create policy "Inserate lesbar" on public.listings for select
  using (expires_at > now() or (select auth.uid()) = user_id or (select public.is_admin()));

-- Gesperrte Nutzer dürfen nichts Neues anlegen
drop policy "Eigene Inserate anlegen" on public.listings;
create policy "Eigene Inserate anlegen" on public.listings for insert to authenticated
  with check ((select auth.uid()) = user_id and not (select public.ist_gesperrt()));
drop policy "Eigene Inserate ändern" on public.listings;
create policy "Eigene Inserate ändern" on public.listings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and not (select public.ist_gesperrt()));
drop policy "Chat als Käufer starten" on public.conversations;
create policy "Chat als Käufer starten" on public.conversations for insert to authenticated
  with check ((select auth.uid()) = buyer_id and not (select public.ist_gesperrt()));
drop policy "Nachricht senden" on public.messages;
create policy "Nachricht senden" on public.messages for insert to authenticated
  with check ((select auth.uid()) = sender_id and not (select public.ist_gesperrt())
    and exists (select 1 from public.conversations c where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)));

-- Verlängern: setzt Ablauf auf jetzt + 60 Tage (nur eigene, nur nicht gesperrt)
create or replace function public.verlaengern(p_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare neu timestamptz;
begin
  if public.ist_gesperrt() then raise exception 'Konto gesperrt'; end if;
  update public.listings set expires_at = now() + interval '60 days', status = case when status = 'verkauft' then status else 'aktiv' end
  where id = p_id and user_id = auth.uid() returning expires_at into neu;
  if neu is null then raise exception 'Nicht gefunden'; end if;
  return neu;
end; $$;
revoke all on function public.verlaengern(uuid) from public, anon;
grant execute on function public.verlaengern(uuid) to authenticated;

-- Suche nur über aktive Anzeigen
create or replace function public.search_listings(q text default null, p_plz text default null, p_scope text default 'alle', p_category text default null)
returns setof public.listings language sql stable security invoker set search_path = '' as $$
  select l.* from public.listings l
  where l.status <> 'verkauft' and l.expires_at > now()
    and (p_category is null or l.category = p_category)
    and (p_plz is null or public.plz_match(p_plz, l.plz, coalesce(p_scope,'alle')))
    and (q is null or trim(q) = '' or l.search_vec @@ websearch_to_tsquery('german', q))
  order by l.created_at desc
  limit 60;
$$;

-- ===== Moderation (Begründung an Betroffene, Art. 17 DSA) =====
create table public.moderation (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  titel text not null,
  grund text not null,
  created_at timestamptz not null default now()
);
alter table public.moderation enable row level security;
create policy "Eigene Moderationshinweise" on public.moderation for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

-- Admin-Rechte
create policy "Admins lesen Meldungen" on public.reports for select to authenticated using ((select public.is_admin()));
create policy "Admins löschen Meldungen" on public.reports for delete to authenticated using ((select public.is_admin()));

create or replace function public.admin_anzeige_entfernen(p_id uuid, p_grund text)
returns void language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  if not public.is_admin() then raise exception 'Keine Berechtigung'; end if;
  if coalesce(trim(p_grund), '') = '' then raise exception 'Begründung fehlt'; end if;
  select id, user_id, title into l from public.listings where id = p_id;
  if l.id is null then raise exception 'Nicht gefunden'; end if;
  insert into public.moderation (user_id, titel, grund) values (l.user_id, l.title, left(p_grund, 1000));
  delete from public.listings where id = p_id;
end; $$;

create or replace function public.admin_sperren(p_user uuid, p_sperren boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Keine Berechtigung'; end if;
  if p_user = auth.uid() then raise exception 'Du kannst dich nicht selbst sperren'; end if;
  update public.profiles set gesperrt = p_sperren where id = p_user;
end; $$;

create or replace function public.admin_gesperrte()
returns table (id uuid, display_name text, created_at timestamptz) language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.created_at from public.profiles p where p.gesperrt and public.is_admin() order by p.display_name;
$$;

revoke all on function public.admin_anzeige_entfernen(uuid, text) from public, anon;
revoke all on function public.admin_sperren(uuid, boolean) from public, anon;
revoke all on function public.admin_gesperrte() from public, anon;
grant execute on function public.admin_anzeige_entfernen(uuid, text) to authenticated;
grant execute on function public.admin_sperren(uuid, boolean) to authenticated;
grant execute on function public.admin_gesperrte() to authenticated;
revoke all on function public.schuetze_gesperrt() from public, anon, authenticated;
