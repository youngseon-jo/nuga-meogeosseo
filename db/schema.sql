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
-- 링크를 만든 기록. 하루가 지나면 지운다. who는 접속 주소를 되돌릴 수 없게 바꾼 값이다.
create table creations (
  who text not null,
  kind text not null check (kind in ('gathering', 'group', 'feed')),
  made_at timestamptz not null default clock_timestamp()
);
-- 만들어도 되면 기록하고 지난 하루에 만든 수를, 한도를 넘으면 null을 준다.
create function allow_creation(visitor text, what text, hourly integer, daily integer, total integer) returns integer
language plpgsql as $$
declare
  made integer;
begin
  -- 확인과 기록 사이에 다른 요청이 끼어들지 못하게 한 줄로 세운다.
  lock table creations in exclusive mode;
  delete from creations where made_at <= clock_timestamp() - interval '24 hours';
  if (select count(*) from creations where who = visitor) >= daily
    or (select count(*) from creations where who = visitor and made_at > clock_timestamp() - interval '1 hour') >= hourly then
    return null;
  end if;
  select count(*) into made from creations where kind = what;
  if made >= total then
    return null;
  end if;
  insert into creations (who, kind) values (visitor, what);
  return made + 1;
end
$$;
