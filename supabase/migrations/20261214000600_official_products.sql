-- Produtos reais das lojas oficiais dos clubes, trazidos por "npm run import:produtos".
alter table public.products
  add column origin       text not null default 'admin' check (origin in ('admin', 'seed', 'official')),
  add column external_ref text unique check (external_ref ~ '^[a-z0-9-]+:\S{1,60}$'),
  add column image_url    text check (image_url ~ '^https://' and length(image_url) <= 1000),
  add column source_url   text check (source_url ~ '^https://' and length(source_url) <= 1000),
  add constraint products_official_ref check ((origin = 'official') = (external_ref is not null));

-- Catálogo de demonstração (camisas desenhadas em SVG): sai da vitrine quando chegam os produtos oficiais do clube.
update public.products set origin = 'seed'
where slug ~ '^(camisa|treino)-[a-z0-9-]+-2026$'
   or slug in ('moletom-arquibancada', 'camiseta-38-rodadas', 'cachecol-arquibancada', 'bone-arquibancada', 'bola-replica-2026');
