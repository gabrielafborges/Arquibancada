-- Catálogo inicial: os 20 clubes da Série A 2026 e uma loja de demonstração.
-- As camisas são desenhadas pelo site em SVG com as cores de cada clube (arte própria, sem fotos oficiais).

insert into public.clubs (slug, name, short_name, abbreviation, espn_id, logo_url, primary_color, secondary_color, kit_pattern, city, state, stadium, founded) values
  ('flamengo',      'Flamengo',              'Flamengo',      'FLA', 819,  'https://a.espncdn.com/i/teamlogos/soccer/500/819.png',  '#C8102E', '#111111', 'hoops',   'Rio de Janeiro',     'RJ', 'Maracanã',                 1895),
  ('palmeiras',     'Palmeiras',             'Palmeiras',     'PAL', 2029, 'https://a.espncdn.com/i/teamlogos/soccer/500/2029.png', '#006437', '#FFFFFF', 'solid',   'São Paulo',          'SP', 'Allianz Parque',           1914),
  ('cruzeiro',      'Cruzeiro',              'Cruzeiro',      'CRU', 2022, 'https://a.espncdn.com/i/teamlogos/soccer/500/2022.png', '#0038A8', '#FFFFFF', 'solid',   'Belo Horizonte',     'MG', 'Mineirão',                 1921),
  ('fluminense',    'Fluminense',            'Fluminense',    'FLU', 3445, 'https://a.espncdn.com/i/teamlogos/soccer/500/3445.png', '#7A0026', '#00663E', 'stripes', 'Rio de Janeiro',     'RJ', 'Maracanã',                 1902),
  ('bahia',         'Bahia',                 'Bahia',         'BAH', 9967, 'https://a.espncdn.com/i/teamlogos/soccer/500/9967.png', '#FFFFFF', '#0B3B8C', 'band',    'Salvador',           'BA', 'Arena Fonte Nova',         1931),
  ('athletico-pr',  'Athletico Paranaense',  'Athletico-PR',  'CAP', 3458, 'https://a.espncdn.com/i/teamlogos/soccer/500/3458.png', '#C8102E', '#111111', 'stripes', 'Curitiba',           'PR', 'Ligga Arena',              1924),
  ('santos',        'Santos',                'Santos',        'SAN', 2674, 'https://a.espncdn.com/i/teamlogos/soccer/500/2674.png', '#FFFFFF', '#111111', 'solid',   'Santos',             'SP', 'Vila Belmiro',             1912),
  ('bragantino',    'Red Bull Bragantino',   'Bragantino',    'RBB', 6079, 'https://a.espncdn.com/i/teamlogos/soccer/500/6079.png', '#FFFFFF', '#D6001C', 'band',    'Bragança Paulista',  'SP', 'Nabi Abi Chedid',          1928),
  ('vasco',         'Vasco da Gama',         'Vasco',         'VAS', 3454, 'https://a.espncdn.com/i/teamlogos/soccer/500/3454.png', '#111111', '#FFFFFF', 'sash',    'Rio de Janeiro',     'RJ', 'São Januário',             1898),
  ('atletico-mg',   'Atlético Mineiro',      'Atlético-MG',   'CAM', 7632, 'https://a.espncdn.com/i/teamlogos/soccer/500/7632.png', '#111111', '#FFFFFF', 'stripes', 'Belo Horizonte',     'MG', 'Arena MRV',                1908),
  ('sao-paulo',     'São Paulo',             'São Paulo',     'SAO', 2026, 'https://a.espncdn.com/i/teamlogos/soccer/500/2026.png', '#FFFFFF', '#E4002B', 'band',    'São Paulo',          'SP', 'Morumbi',                  1930),
  ('corinthians',   'Corinthians',           'Corinthians',   'COR', 874,  'https://a.espncdn.com/i/teamlogos/soccer/500/874.png',  '#FFFFFF', '#111111', 'solid',   'São Paulo',          'SP', 'Neo Química Arena',        1910),
  ('coritiba',      'Coritiba',              'Coritiba',      'CFC', 3456, 'https://a.espncdn.com/i/teamlogos/soccer/500/3456.png', '#FFFFFF', '#00543C', 'band',    'Curitiba',           'PR', 'Couto Pereira',            1909),
  ('vitoria',       'Vitória',               'Vitória',       'VIT', 3457, 'https://a.espncdn.com/i/teamlogos/soccer/500/3457.png', '#D6001C', '#111111', 'hoops',   'Salvador',           'BA', 'Barradão',                 1899),
  ('mirassol',      'Mirassol',              'Mirassol',      'MIR', 9169, 'https://a.espncdn.com/i/teamlogos/soccer/500/9169.png', '#FFD100', '#00843D', 'solid',   'Mirassol',           'SP', 'Maião',                    1925),
  ('gremio',        'Grêmio',                'Grêmio',        'GRE', 6273, 'https://a.espncdn.com/i/teamlogos/soccer/500/6273.png', '#0D80BF', '#111111', 'stripes', 'Porto Alegre',       'RS', 'Arena do Grêmio',          1903),
  ('botafogo',      'Botafogo',              'Botafogo',      'BOT', 6086, 'https://a.espncdn.com/i/teamlogos/soccer/500/6086.png', '#111111', '#FFFFFF', 'stripes', 'Rio de Janeiro',     'RJ', 'Nilton Santos',            1904),
  ('internacional', 'Internacional',         'Internacional', 'INT', 1936, 'https://a.espncdn.com/i/teamlogos/soccer/500/1936.png', '#E30613', '#FFFFFF', 'solid',   'Porto Alegre',       'RS', 'Beira-Rio',                1909),
  ('remo',          'Remo',                  'Remo',          'REM', 4936, 'https://a.espncdn.com/i/teamlogos/soccer/500/4936.png', '#00205B', '#FFFFFF', 'solid',   'Belém',              'PA', 'Baenão',                   1905),
  ('chapecoense',   'Chapecoense',           'Chapecoense',   'CHA', 9318, 'https://a.espncdn.com/i/teamlogos/soccer/500/9318.png', '#00843D', '#FFFFFF', 'solid',   'Chapecó',            'SC', 'Arena Condá',              1973);

-- Camisa I de todos os clubes.
insert into public.products (slug, name, description, category, club_id, price_cents, compare_at_cents, featured)
select 'camisa-' || c.slug || '-2026',
       'Camisa ' || c.short_name || ' I 2026 Torcedor',
       'Modelo torcedor em tecido leve e respirável, com as cores do ' || c.name || '. Arte exclusiva da Arquibancada, sem vínculo com o clube.',
       'camisa', c.id, 27990, null, c.abbreviation in ('FLA', 'PAL', 'CRU', 'FLU', 'BAH', 'CAP')
from public.clubs c;

-- Camisa de treino dos seis primeiros, com desconto.
insert into public.products (slug, name, description, category, club_id, price_cents, compare_at_cents)
select 'treino-' || c.slug || '-2026', 'Camisa de Treino ' || c.short_name || ' 2026',
       'Camisa de treino com tecido de secagem rápida nas cores do ' || c.name || '.', 'treino', c.id, 17990, 21990
from public.clubs c where c.abbreviation in ('FLA', 'PAL', 'CRU', 'FLU', 'BAH', 'CAP');

-- Linha casual e acessórios sem clube.
insert into public.products (slug, name, description, category, price_cents, compare_at_cents, featured) values
  ('moletom-arquibancada',     'Moletom Arquibancada',       'Moletom flanelado com capuz e bordado da marca no peito.', 'casual',    29990, null,  true),
  ('camiseta-38-rodadas',      'Camiseta 38 Rodadas',        'Camiseta de algodão com a tipografia das 38 rodadas do campeonato.', 'casual',    11990, 13990, false),
  ('cachecol-arquibancada',    'Cachecol Arquibancada',      'Cachecol de tricô dupla face para os jogos de inverno.', 'acessorio', 7990,  null,  false),
  ('bone-arquibancada',        'Boné Arquibancada',          'Boné de aba curva com fecho ajustável.', 'acessorio', 9990,  null,  false),
  ('bola-replica-2026',        'Bola Réplica 2026',          'Bola tamanho 5 para pelada de fim de semana.', 'acessorio', 14990, 17990, true);

-- Tamanhos: roupas de P a XG, acessórios em tamanho único.
insert into public.product_variants (product_id, size, stock)
select p.id, s.size,
       -- Estoque de demonstração variado e repetível (alguns esgotados, alguns acabando).
       case when abs(hashtext(p.slug || s.size)) % 17 = 0 then 0
            when abs(hashtext(p.slug || s.size)) % 7 = 0 then 2
            else 5 + abs(hashtext(p.slug || s.size)) % 30 end
from public.products p
cross join lateral (
  select unnest(case when p.category = 'acessorio' then array['U'] else array['P', 'M', 'G', 'GG', 'XG'] end) as size
) s;

insert into public.coupons (code, description, kind, value, min_order_cents, max_uses, expires_at) values
  ('BEMVINDO10', '10% na primeira compra de cada torcedor', 'percent', 10, 0, null, null),
  ('FRETEZERO', 'Frete grátis em qualquer pedido', 'free_shipping', 0, 0, null, null),
  ('ARQUI50', 'R$ 50 de desconto acima de R$ 300 (só 100 usos)', 'fixed', 5000, 30000, 100, null),
  ('VENCIDO', 'Cupom vencido, para testar a validação', 'percent', 20, 0, null, now() - interval '1 day');
