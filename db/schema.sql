-- 누가먹었어 전용 Neon DB에 한 번 실행한다. 링크로 여는 그룹과 모임, 내 피드를 담는다.
create table groups (
  token text primary key check (token ~ '^[A-Za-z0-9_-]{22}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 10000),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create table gatherings (
  token text primary key check (token ~ '^[A-Za-z0-9_-]{22}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 100000),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  -- 모임 링크만 가진 사람에게 절대 보여 주지 않는다. 그룹 전체를 열 수 있는 값이다.
  group_token text references groups (token)
);
create index gatherings_group_token on gatherings (group_token) where group_token is not null;
-- 내 피드: 한 사람의 모임과 그룹 목록. 토큰을 가진 사람은 그 안의 모든 모임을 열 수 있다.
create table feeds (
  token text primary key check (token ~ '^[A-Za-z0-9_-]{22}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 300000),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
