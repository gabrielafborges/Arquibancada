-- Tabelas do Brasileirão de 2000 em diante e o clube do coração de cada usuário.

-- Clubes que já passaram pela Série A podem não ter cidade/estádio cadastrados.
alter table public.clubs
  alter column city drop not null,
  alter column state drop not null,
  alter column stadium drop not null;

-- Clubes que jogaram a Série A desde 2000 e não estão na edição de 2026.
-- Escudos da ESPN onde ela tem; sem escudo, o site desenha um distintivo com a sigla nas cores do clube.
insert into public.clubs (slug, name, short_name, abbreviation, espn_id, logo_url, primary_color, secondary_color, kit_pattern, city, state, stadium) values
  ('parana',         'Paraná Clube',        'Paraná',         'PAR', 3453,  'https://a.espncdn.com/i/teamlogos/soccer/500/3453.png',  '#1D3F8F', '#D7262E', 'band',    'Curitiba',             'PR', 'Vila Capanema'),
  ('figueirense',    'Figueirense',         'Figueirense',    'FIG', 3461,  'https://a.espncdn.com/i/teamlogos/soccer/500/3461.png',  '#111111', '#FFFFFF', 'stripes', 'Florianópolis',        'SC', 'Orlando Scarpelli'),
  ('goias',          'Goiás',               'Goiás',          'GOI', 3395,  'https://a.espncdn.com/i/teamlogos/soccer/500/3395.png',  '#006B3F', '#FFFFFF', 'solid',   'Goiânia',              'GO', 'Serrinha'),
  ('juventude',      'Juventude',           'Juventude',      'JUV', 6270,  'https://a.espncdn.com/i/teamlogos/soccer/500/6270.png',  '#00843D', '#FFFFFF', 'solid',   'Caxias do Sul',        'RS', 'Alfredo Jaconi'),
  ('ponte-preta',    'Ponte Preta',         'Ponte Preta',    'PON', 3459,  'https://a.espncdn.com/i/teamlogos/soccer/500/3459.png',  '#111111', '#FFFFFF', 'band',    'Campinas',             'SP', 'Moisés Lucarelli'),
  ('fortaleza',      'Fortaleza',           'Fortaleza',      'FOR', 6272,  'https://a.espncdn.com/i/teamlogos/soccer/500/6272.png',  '#1A3E8C', '#D7262E', 'hoops',   'Fortaleza',            'CE', 'Castelão'),
  ('sao-caetano',    'São Caetano',         'São Caetano',    'SCA', 6084,  'https://a.espncdn.com/i/teamlogos/soccer/500/6084.png',  '#1E4FA0', '#FFFFFF', 'solid',   'São Caetano do Sul',   'SP', 'Anacleto Campanella'),
  ('santa-cruz',     'Santa Cruz',          'Santa Cruz',     'STC', 6274,  'https://a.espncdn.com/i/teamlogos/soccer/500/4929.png',  '#111111', '#D7262E', 'hoops',   'Recife',               'PE', 'Arruda'),
  ('sport',          'Sport',               'Sport',          'SPT', 7635,  'https://a.espncdn.com/i/teamlogos/soccer/500/7635.png',  '#D7262E', '#111111', 'hoops',   'Recife',               'PE', 'Ilha do Retiro'),
  ('nautico',        'Náutico',             'Náutico',        'NAU', 7633,  'https://a.espncdn.com/i/teamlogos/soccer/500/7633.png',  '#D7262E', '#FFFFFF', 'stripes', 'Recife',               'PE', 'Aflitos'),
  ('america-rn',     'América-RN',          'América-RN',     'ARN', 7634,  'https://a.espncdn.com/i/teamlogos/soccer/500/7634.png',  '#C8102E', '#FFFFFF', 'solid',   'Natal',                'RN', null),
  ('portuguesa',     'Portuguesa',          'Portuguesa',     'POR', 4773,  'https://a.espncdn.com/i/teamlogos/soccer/500/4773.png',  '#C8102E', '#00843D', 'band',    'São Paulo',            'SP', 'Canindé'),
  ('ipatinga',       'Ipatinga',            'Ipatinga',       'IPA', 4905,  null,                                                     '#5B6B82', '#E2E8F0', 'solid',   'Ipatinga',             'MG', 'Ipatingão'),
  ('avai',           'Avaí',                'Avaí',           'AVA', 9966,  'https://a.espncdn.com/i/teamlogos/soccer/500/9966.png',  '#0B4EA2', '#FFFFFF', 'stripes', 'Florianópolis',        'SC', 'Ressacada'),
  ('gremio-barueri', 'Grêmio Barueri',      'Barueri',        'GBA', 7375,  null,                                                     '#5B6B82', '#E2E8F0', 'solid',   'Barueri',              'SP', 'Arena Barueri'),
  ('santo-andre',    'Santo André',         'Santo André',    'STA', 4813,  null,                                                     '#1E4FA0', '#FFFFFF', 'solid',   'Santo André',          'SP', 'Bruno José Daniel'),
  ('ceara',          'Ceará',               'Ceará',          'CEA', 9969,  'https://a.espncdn.com/i/teamlogos/soccer/500/9969.png',  '#111111', '#FFFFFF', 'stripes', 'Fortaleza',            'CE', 'Castelão'),
  ('atletico-go',    'Atlético Goianiense', 'Atlético-GO',    'ACG', 10357, 'https://a.espncdn.com/i/teamlogos/soccer/500/10357.png', '#C8102E', '#111111', 'stripes', 'Goiânia',              'GO', 'Antônio Accioly'),
  ('guarani',        'Guarani',             'Guarani',        'GUA', 6080,  null,                                                     '#00843D', '#FFFFFF', 'solid',   'Campinas',             'SP', 'Brinco de Ouro'),
  ('criciuma',       'Criciúma',            'Criciúma',       'CRI', 9971,  'https://a.espncdn.com/i/teamlogos/soccer/500/9971.png',  '#F2C200', '#111111', 'stripes', 'Criciúma',             'SC', 'Heriberto Hülse'),
  ('joinville',      'Joinville',           'Joinville',      'JEC', 13143, 'https://a.espncdn.com/i/teamlogos/soccer/500/13143.png', '#C8102E', '#111111', 'stripes', 'Joinville',            'SC', 'Arena Joinville'),
  ('america-mg',     'América Mineiro',     'América-MG',     'AME', 6154,  'https://a.espncdn.com/i/teamlogos/soccer/500/6154.png',  '#00843D', '#111111', 'band',    'Belo Horizonte',       'MG', 'Independência'),
  ('csa',            'CSA',                 'CSA',            'CSA', 7531,  'https://a.espncdn.com/i/teamlogos/soccer/500/7531.png',  '#1E4FA0', '#FFFFFF', 'stripes', 'Maceió',               'AL', 'Rei Pelé'),
  ('cuiaba',         'Cuiabá',              'Cuiabá',         'CUI', 17313, 'https://a.espncdn.com/i/teamlogos/soccer/500/17313.png', '#006B3F', '#F2C200', 'solid',   'Cuiabá',               'MT', 'Arena Pantanal'),
  ('gama',           'Gama',                'Gama',           'GAM', null,  null,                                                     '#00843D', '#FFFFFF', 'solid',   'Gama',                 'DF', 'Bezerrão'),
  ('botafogo-sp',    'Botafogo-SP',         'Botafogo-SP',    'BFC', null,  null,                                                     '#C8102E', '#111111', 'stripes', 'Ribeirão Preto',       'SP', null),
  ('paysandu',       'Paysandu',            'Paysandu',       'PAY', null,  null,                                                     '#4A9FE0', '#FFFFFF', 'stripes', 'Belém',                'PA', 'Curuzu'),
  ('brasiliense',    'Brasiliense',         'Brasiliense',    'BRA', null,  null,                                                     '#F2C200', '#00843D', 'solid',   'Taguatinga',           'DF', 'Boca do Jacaré')
on conflict (slug) do nothing;

create table public.seasons (
  year             int primary key check (year between 2000 and 2100),
  name             text not null check (length(name) between 4 and 80),
  format           text not null check (format in ('pontos_corridos', 'mata_mata', 'copa_jh')),
  note             text check (length(note) <= 300),
  champion_club_id uuid references public.clubs(id),
  source           text not null check (source in ('espn', 'wikipedia')),
  finished         boolean not null default true,
  updated_at       timestamptz not null default now()
);

create table public.standings (
  season_year       int not null references public.seasons(year) on delete cascade,
  position          int not null check (position between 1 and 40),
  club_id           uuid not null references public.clubs(id),
  played            int not null check (played >= 0),
  wins              int not null check (wins >= 0),
  draws             int not null check (draws >= 0),
  losses            int not null check (losses >= 0),
  goals_for         int not null check (goals_for >= 0),
  goals_against     int not null check (goals_against >= 0),
  points            int not null,
  points_adjustment int not null default 0,
  zone              text check (zone in ('libertadores', 'pre_libertadores', 'sulamericana', 'rebaixamento')),
  primary key (season_year, position),
  unique (season_year, club_id)
);
create index standings_club_idx on public.standings (club_id);

alter table public.users add column favorite_club_id uuid references public.clubs(id) on delete set null;

select public.lock_down_table('public.seasons');
select public.lock_down_table('public.standings');
