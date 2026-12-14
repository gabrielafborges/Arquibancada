-- =====================================================================
-- Loja: clubes, produtos com estoque por tamanho, cupons, pedidos e
-- eventos de pagamento. Regras de dinheiro ficam também no banco
-- (CHECKs), como segunda barreira caso algum bug passe pela API.
-- =====================================================================

create table public.clubs (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name            text not null check (length(name) between 2 and 60),
  short_name      text not null check (length(short_name) between 2 and 30),
  abbreviation    text not null check (abbreviation ~ '^[A-Z]{2,5}$'),
  espn_id         int unique,
  logo_url        text check (logo_url is null or logo_url ~ '^https://'),
  primary_color   text not null check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  kit_pattern     text not null default 'solid' check (kit_pattern in ('solid', 'stripes', 'hoops', 'sash', 'band')),
  city            text not null,
  state           char(2) not null,
  stadium         text not null,
  founded         int check (founded between 1850 and 2100),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.products (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  name             text not null check (length(name) between 3 and 90),
  description      text not null default '' check (length(description) <= 2000),
  category         text not null check (category in ('camisa', 'treino', 'casual', 'acessorio')),
  club_id          uuid references public.clubs (id) on delete set null,
  -- Dinheiro sempre em centavos (inteiro): nada de 0.1 + 0.2.
  price_cents      int not null check (price_cents between 100 and 10000000),
  compare_at_cents int check (compare_at_cents is null or compare_at_cents > price_cents),
  active           boolean not null default true,
  featured         boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index products_club_idx on public.products (club_id);

create table public.product_variants (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  size       text not null check (size in ('P', 'M', 'G', 'GG', 'XG', 'U')),
  -- Estoque nunca fica negativo, nem com duas compras ao mesmo tempo.
  stock      int not null default 0 check (stock >= 0),
  unique (product_id, size)
);

create table public.coupons (
  id              uuid primary key default gen_random_uuid(),
  code            citext not null unique check (code ~ '^[A-Za-z0-9]{3,20}$'),
  description     text not null default '',
  kind            text not null check (kind in ('percent', 'fixed', 'free_shipping')),
  value           int not null default 0 check (value >= 0),
  min_order_cents int not null default 0 check (min_order_cents >= 0),
  max_uses        int check (max_uses is null or max_uses > 0),
  uses            int not null default 0 check (uses >= 0),
  starts_at       timestamptz,
  expires_at      timestamptz,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  check (kind <> 'percent' or value between 1 and 90),
  check (max_uses is null or uses <= max_uses)
);

create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  number          bigint generated always as identity (start with 1001) unique,
  user_id         uuid not null references public.users (id) on delete restrict,
  status          text not null default 'pending_payment'
                  check (status in ('pending_payment', 'paid', 'preparing', 'shipped', 'delivered', 'cancelled', 'expired')),
  payment_method  text not null check (payment_method in ('pix', 'card')),
  subtotal_cents  int not null check (subtotal_cents > 0),
  discount_cents  int not null default 0 check (discount_cents >= 0),
  shipping_cents  int not null default 0 check (shipping_cents >= 0),
  total_cents     int not null check (total_cents > 0),
  coupon_id       uuid references public.coupons (id) on delete set null,
  ship_name       text not null,
  ship_cep        char(8) not null check (ship_cep ~ '^\d{8}$'),
  ship_street     text not null,
  ship_number     text not null,
  ship_complement text not null default '',
  ship_district   text not null,
  ship_city       text not null,
  ship_state      char(2) not null,
  -- Pix: identificador da cobrança. Cartão: id da sessão de checkout da Stripe.
  payment_ref     text unique,
  pix_code        text,
  tracking_code   text,
  paid_at         timestamptz,
  expires_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (total_cents = subtotal_cents - discount_cents + shipping_cents)
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_pending_idx on public.orders (expires_at) where status = 'pending_payment';

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  product_id       uuid references public.products (id) on delete set null,
  variant_id       uuid references public.product_variants (id) on delete set null,
  -- Cópia do nome e do preço no momento da compra: mudar o produto depois não altera pedidos antigos.
  product_name     text not null,
  size             text not null,
  unit_price_cents int not null check (unit_price_cents > 0),
  quantity         int not null check (quantity between 1 and 10)
);
create index order_items_order_idx on public.order_items (order_id);

-- Um cupom vale UMA vez por pessoa: a restrição única impede o segundo uso,
-- mesmo com dois checkouts disparados no mesmo milissegundo.
create table public.coupon_redemptions (
  id         uuid primary key default gen_random_uuid(),
  coupon_id  uuid not null references public.coupons (id) on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  order_id   uuid not null unique references public.orders (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (coupon_id, user_id)
);

-- Webhooks já processados: o mesmo evento chegando duas vezes não paga duas vezes.
create table public.payment_events (
  id          bigint generated always as identity primary key,
  provider    text not null check (provider in ('stripe', 'pix')),
  event_id    text not null,
  order_id    uuid references public.orders (id) on delete set null,
  type        text not null,
  payload     jsonb not null,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);

select public.lock_down_table(t)
from unnest(array['public.clubs', 'public.products', 'public.product_variants', 'public.coupons', 'public.orders',
                  'public.order_items', 'public.coupon_redemptions', 'public.payment_events']::regclass[]) t;
revoke all on all sequences in schema public from anon, authenticated;
