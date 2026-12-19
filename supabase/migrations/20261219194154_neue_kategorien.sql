alter table public.listings drop constraint if exists listings_category_check;
alter table public.listings add constraint listings_category_check check (category in (
  'Fliesen & Naturstein','Parkett & Laminat','Vinyl & Teppich','Farben & Lacke','Tapeten',
  'Holz & Platten','Dämmung & Trockenbau','Sanitär','Elektro & Licht','Fenster & Türen','Sonstiges'));
