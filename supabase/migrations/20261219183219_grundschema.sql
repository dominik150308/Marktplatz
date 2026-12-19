-- Profile: nur öffentlicher Anzeigename
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Nutzer' check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), 'Nutzer'));
  return new;
end; $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Inserate
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  category text not null check (category in ('Fliesen','Bodenbelag','Farbe & Lack','Tapete','Dämmung','Holz','Sanitär','Elektro','Fenster & Türen','Sonstiges')),
  manufacturer text check (char_length(manufacturer) <= 80),
  series text check (char_length(series) <= 80),
  color text check (char_length(color) <= 80),
  dimensions text check (char_length(dimensions) <= 80),
  quantity text not null check (char_length(quantity) between 1 and 80),
  price_cents integer check (price_cents is null or price_cents between 0 and 10000000),
  description text check (char_length(description) <= 2000),
  plz text not null check (plz ~ '^[0-9]{4,5}$'),
  seller_type text not null default 'privat' check (seller_type in ('privat','gewerblich')),
  status text not null default 'aktiv' check (status in ('aktiv','reserviert','verkauft')),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  search_vec tsvector generated always as (
    to_tsvector('german', coalesce(title,'') || ' ' || coalesce(manufacturer,'') || ' ' || coalesce(series,'') || ' ' || coalesce(color,'') || ' ' || coalesce(dimensions,'') || ' ' || coalesce(description,'') || ' ' || category)
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index listings_search_idx on public.listings using gin (search_vec);
create index listings_plz_idx on public.listings (plz);
create index listings_user_idx on public.listings (user_id);
create index listings_created_idx on public.listings (created_at desc);

-- Suchaufträge
create table public.searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  query text not null check (char_length(query) between 2 and 200),
  category text,
  plz text not null check (plz ~ '^[0-9]{4,5}$'),
  scope text not null default 'region' check (scope in ('ort','region','bereich','alle')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index searches_user_idx on public.searches (user_id);

-- Benachrichtigungen (Treffer)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  search_id uuid not null references public.searches(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (search_id, listing_id)
);
create index notifications_user_idx on public.notifications (user_id, read);

-- Chats
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (listing_id, buyer_id),
  check (buyer_id <> seller_id)
);
create index conversations_buyer_idx on public.conversations (buyer_id);
create index conversations_seller_idx on public.conversations (seller_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_conv_idx on public.messages (conversation_id, created_at);

-- Meldungen (DSA-Meldeweg)
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('rechtswidrig','gefaehrlich','betrug','falsche_angaben','sonstiges')),
  details text check (char_length(details) <= 1000),
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id)
);
