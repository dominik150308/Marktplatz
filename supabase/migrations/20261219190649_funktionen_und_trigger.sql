create or replace function public.plz_match(a text, b text, scope text)
returns boolean language sql immutable set search_path = '' as $$
  select case scope
    when 'ort' then a = b
    when 'region' then char_length(a) = char_length(b) and left(a,2) = left(b,2)
    when 'bereich' then char_length(a) = char_length(b) and left(a,1) = left(b,1)
    else true
  end;
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;
create trigger listings_touch before update on public.listings
for each row execute function public.touch_updated_at();

create or replace function public.match_new_listing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, search_id, listing_id)
  select s.user_id, s.id, new.id
  from public.searches s
  where s.active
    and s.user_id <> new.user_id
    and (s.category is null or s.category = new.category)
    and public.plz_match(s.plz, new.plz, s.scope)
    and new.search_vec @@ websearch_to_tsquery('german', s.query)
  on conflict do nothing;
  return new;
end; $$;
create trigger listings_match after insert on public.listings
for each row execute function public.match_new_listing();

create or replace function public.check_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select user_id into owner from public.listings where id = new.listing_id;
  if owner is null then raise exception 'Inserat nicht gefunden'; end if;
  if new.seller_id <> owner then raise exception 'Falscher Verkäufer'; end if;
  if new.buyer_id = owner then raise exception 'Eigenes Inserat'; end if;
  return new;
end; $$;
create trigger conversations_check before insert on public.conversations
for each row execute function public.check_conversation();

create or replace function public.touch_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end; $$;
create trigger messages_touch after insert on public.messages
for each row execute function public.touch_conversation();

create or replace function public.search_listings(q text default null, p_plz text default null, p_scope text default 'alle', p_category text default null)
returns setof public.listings language sql stable security invoker set search_path = '' as $$
  select l.* from public.listings l
  where l.status <> 'verkauft'
    and (p_category is null or l.category = p_category)
    and (p_plz is null or public.plz_match(p_plz, l.plz, coalesce(p_scope,'alle')))
    and (q is null or trim(q) = '' or l.search_vec @@ websearch_to_tsquery('german', q))
  order by l.created_at desc
  limit 60;
$$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  delete from auth.users where id = auth.uid();
end; $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.match_new_listing() from public, anon, authenticated;
revoke all on function public.check_conversation() from public, anon, authenticated;
revoke all on function public.touch_conversation() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.searches enable row level security;
alter table public.notifications enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;

create policy "Profile lesbar" on public.profiles for select using (true);
create policy "Eigenes Profil ändern" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "Inserate lesbar" on public.listings for select using (true);
create policy "Eigene Inserate anlegen" on public.listings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Eigene Inserate ändern" on public.listings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Eigene Inserate löschen" on public.listings for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Eigene Suchaufträge" on public.searches for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "Eigene Treffer lesen" on public.notifications for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Eigene Treffer markieren" on public.notifications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Eigene Treffer löschen" on public.notifications for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Chats der Beteiligten" on public.conversations for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));
create policy "Chat als Käufer starten" on public.conversations for insert to authenticated
  with check ((select auth.uid()) = buyer_id);

create policy "Nachrichten der Beteiligten" on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)));
create policy "Nachricht senden" on public.messages for insert to authenticated
  with check ((select auth.uid()) = sender_id and exists (select 1 from public.conversations c where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)));

create policy "Melden" on public.reports for insert to authenticated
  with check ((select auth.uid()) = reporter_id);

revoke update (user_id, created_at) on public.listings from authenticated;
revoke update (user_id, search_id, listing_id, created_at) on public.notifications from authenticated;

alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.notifications;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 2097152, array['image/jpeg','image/webp']);

create policy "Fotos in eigenen Ordner hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Eigene Fotos löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
