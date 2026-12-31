// 서버에서만 쓴다. DATABASE_URL이 있으면 전용 Neon DB를, 개발 중에는 메모리를 쓴다.
import { neon } from "@neondatabase/serverless";
import type { FeedData, FeedSnapshot } from "./feed";
import type { GroupData, GroupSnapshot } from "./group";
import { DAILY, HOURLY, TOTAL, warnNearFull, type Kind } from "./rate-limit";
import type { SharedData, Snapshot } from "./shared";

export type ShareStore = {
  /** 만들어도 되면 기록하고 지난 하루에 만든 수를, 한도를 넘으면 null을 준다. */
  allow(visitor: string, kind: Kind): Promise<number | null>;
  /** group을 주면 그 그룹의 모임으로 만든다. */
  create(token: string, data: SharedData, group?: string): Promise<void>;
  get(token: string): Promise<Snapshot | null>;
  /** 버전이 같을 때만 저장하고 새 버전을 돌려준다. 다르면 null. */
  save(token: string, version: number, data: SharedData): Promise<number | null>;
  createGroup(token: string, data: GroupData): Promise<void>;
  getGroup(token: string): Promise<GroupSnapshot | null>;
  saveGroup(token: string, version: number, data: GroupData): Promise<number | null>;
  /** 그룹이 없는 모임만 넣는다. 이미 그 그룹에 있으면 그대로 true. */
  attach(token: string, group: string): Promise<boolean>;
  /** 지금 그 그룹에 있는 모임만 뺀다. */
  detach(token: string, group: string): Promise<boolean>;
  createFeed(token: string, data: FeedData): Promise<void>;
  /** 목록과 함께 그 안의 모임과 그룹 내용을 준다. 모임이 든 그룹은 알리지 않는다. */
  getFeed(token: string): Promise<FeedSnapshot | null>;
  saveFeed(token: string, version: number, data: FeedData): Promise<number | null>;
  /** 링크를 바꾼다. 예전 토큰으로는 더 열 수 없다. */
  moveFeed(from: string, to: string): Promise<boolean>;
};

type Row = Snapshot & { group?: string };
type GroupRow = { version: number; data: GroupData };
type FeedRow = { version: number; data: FeedData };
type Made = { who: string; kind: Kind; at: number };

export function memoryStore(rows = new Map<string, Row>(), groups = new Map<string, GroupRow>(), feeds = new Map<string, FeedRow>(), made: Made[] = []): ShareStore {
  const inside = (group: string) => [...rows].filter(([, r]) => r.group === group);
  return {
    async allow(who, kind) {
      const now = Date.now(), within = (ms: number) => made.filter((m) => now - m.at < ms);
      const day = within(86_400_000), count = day.filter((m) => m.kind === kind).length;
      const mine = (list: Made[]) => list.filter((m) => m.who === who).length;
      if (mine(day) >= DAILY || mine(within(3_600_000)) >= HOURLY || count >= TOTAL[kind]) return null;
      made.splice(0, made.length, ...day, { who, kind, at: now });
      return count + 1;
    },
    async create(token, data, group) {
      if (group && (!groups.has(group) || inside(group).length >= MAX_IN_GROUP)) throw new Error("그룹에 넣을 수 없습니다.");
      rows.set(token, { version: 1, data, group });
    },
    async get(token) {
      const row = rows.get(token);
      return row ? { version: row.version, data: row.data } : null;
    },
    async save(token, version, data) {
      const row = rows.get(token);
      if (row?.version !== version) return null;
      rows.set(token, { ...row, version: version + 1, data });
      return version + 1;
    },
    async createGroup(token, data) { groups.set(token, { version: 1, data }); },
    async getGroup(token) {
      const g = groups.get(token);
      return g ? { ...g, gatherings: inside(token).map(([t, r]) => ({ token: t, data: r.data })).sort((a, b) => b.data.date.localeCompare(a.data.date)) } : null;
    },
    async saveGroup(token, version, data) {
      if (groups.get(token)?.version !== version) return null;
      groups.set(token, { version: version + 1, data });
      return version + 1;
    },
    async attach(token, group) {
      const row = rows.get(token);
      if (row?.group === group) return true;
      if (!row || row.group || !groups.has(group) || inside(group).length >= MAX_IN_GROUP) return false;
      row.group = group;
      return true;
    },
    async detach(token, group) {
      const row = rows.get(token);
      if (row?.group !== group) return false;
      row.group = undefined;
      return true;
    },
    async createFeed(token, data) { feeds.set(token, { version: 1, data }); },
    async getFeed(token) {
      const feed = feeds.get(token);
      if (!feed) return null;
      const newest = (group: string) => inside(group).sort(([, a], [, b]) => b.data.date.localeCompare(a.data.date)).map(([t]) => t);
      return {
        ...feed,
        gatherings: feed.data.gatherings.flatMap(({ token: t }) => { const r = rows.get(t); return r ? [{ token: t, data: r.data }] : []; }),
        groups: feed.data.groups.flatMap(({ token: t }) => { const g = groups.get(t); return g ? [{ token: t, data: g.data, gatherings: newest(t) }] : []; }),
      };
    },
    async saveFeed(token, version, data) {
      if (feeds.get(token)?.version !== version) return null;
      feeds.set(token, { version: version + 1, data });
      return version + 1;
    },
    async moveFeed(from, to) {
      const feed = feeds.get(from);
      if (!feed) return false;
      feeds.delete(from);
      feeds.set(to, feed);
      return true;
    },
  };
}

type Query = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

const MAX_ROWS = 2000, MAX_GROUPS = 500, MAX_FEEDS = 500, MAX_IN_GROUP = 100;

/** 표는 db/schema.sql에 있다. */
export function postgresStore(query: Query): ShareStore {
  return {
    async allow(who, kind) {
      const [row] = await query("select allow_creation($1, $2, $3, $4, $5) as made", [who, kind, HOURLY, DAILY, TOTAL[kind]]);
      return row.made as number | null;
    },
    async create(token, data, group) {
      // 모임은 저절로 지우지 않는다. 누군가 마구 만들어 무료 용량을 채우지 않게 개수만 막는다.
      // shortcut: 2,000개가 차면 새 링크를 만들 수 없다(그때는 기기에만 저장). 가까워지면 늘리거나 빈 모임을 정리한다.
      const rows = await query(
        `insert into gatherings (token, data, group_token) select $1::text, $2::text::jsonb, $3::text
         where (select count(*) from gatherings) < ${MAX_ROWS}
           and ($3::text is null or (exists (select 1 from groups where token = $3::text)
             and (select count(*) from gatherings where group_token = $3::text) < ${MAX_IN_GROUP})) returning (select count(*)::int from gatherings) as before`,
        [token, JSON.stringify(data), group ?? null],
      );
      if (!rows.length) throw new Error("모임이 너무 많거나 그룹이 없습니다.");
      warnNearFull("전체 gathering", (rows[0].before as number) + 1, MAX_ROWS);
    },
    async get(token) {
      const rows = await query("select version, data from gatherings where token = $1", [token]);
      return (rows[0] as Snapshot | undefined) ?? null;
    },
    async save(token, version, data) {
      const rows = await query(
        `update gatherings set data = $3::text::jsonb, version = version + 1, updated_at = now()
         where token = $1 and version = $2 returning version`,
        [token, version, JSON.stringify(data)],
      );
      return (rows[0]?.version as number | undefined) ?? null;
    },
    async createGroup(token, data) {
      const rows = await query(
        `insert into groups (token, data) select $1::text, $2::text::jsonb
         where (select count(*) from groups) < ${MAX_GROUPS} returning (select count(*)::int from groups) as before`,
        [token, JSON.stringify(data)],
      );
      if (!rows.length) throw new Error("그룹이 너무 많습니다.");
      warnNearFull("전체 group", (rows[0].before as number) + 1, MAX_GROUPS);
    },
    async getGroup(token) {
      const [group] = await query("select version, data from groups where token = $1", [token]);
      if (!group) return null;
      const gatherings = await query(
        "select token, data from gatherings where group_token = $1 order by data->>'date' desc, updated_at desc", [token]);
      return { ...group, gatherings } as GroupSnapshot;
    },
    async saveGroup(token, version, data) {
      const rows = await query(
        `update groups set data = $3::text::jsonb, version = version + 1, updated_at = now()
         where token = $1 and version = $2 returning version`,
        [token, version, JSON.stringify(data)],
      );
      return (rows[0]?.version as number | undefined) ?? null;
    },
    async attach(token, group) {
      const rows = await query(
        `update gatherings set group_token = $2::text where token = $1 and exists (select 1 from groups where token = $2::text)
           and (group_token = $2::text or (group_token is null
             and (select count(*) from gatherings where group_token = $2::text) < ${MAX_IN_GROUP})) returning token`,
        [token, group],
      );
      return rows.length > 0;
    },
    async detach(token, group) {
      const rows = await query("update gatherings set group_token = null where token = $1 and group_token = $2 returning token", [token, group]);
      return rows.length > 0;
    },
    async createFeed(token, data) {
      const rows = await query(
        `insert into feeds (token, data) select $1::text, $2::text::jsonb
         where (select count(*) from feeds) < ${MAX_FEEDS} returning (select count(*)::int from feeds) as before`,
        [token, JSON.stringify(data)],
      );
      if (!rows.length) throw new Error("피드가 너무 많습니다.");
      warnNearFull("전체 feed", (rows[0].before as number) + 1, MAX_FEEDS);
    },
    async getFeed(token) {
      const [feed] = await query("select version, data from feeds where token = $1", [token]);
      if (!feed) return null;
      const { gatherings, groups } = feed.data as FeedData;
      // shortcut: 내용을 한 번에 모두 준다. 답이 4.5MB를 넘으면 Vercel이 막는다. 큰 모임이 수십 개 쌓이면 나눠 받는다.
      const [inside, around] = await Promise.all([
        query("select token, data from gatherings where token = any($1::text[])", [gatherings.map((g) => g.token)]),
        query(`select token, data, array(select m.token from gatherings m where m.group_token = groups.token
                 order by m.data->>'date' desc, m.updated_at desc) as gatherings
               from groups where token = any($1::text[])`, [groups.map((g) => g.token)]),
      ]);
      return { ...feed, gatherings: inside, groups: around } as FeedSnapshot;
    },
    async saveFeed(token, version, data) {
      const rows = await query(
        `update feeds set data = $3::text::jsonb, version = version + 1, updated_at = now()
         where token = $1 and version = $2 returning version`,
        [token, version, JSON.stringify(data)],
      );
      return (rows[0]?.version as number | undefined) ?? null;
    },
    async moveFeed(from, to) {
      return (await query("update feeds set token = $2, updated_at = now() where token = $1 returning token", [from, to])).length > 0;
    },
  };
}

function neonStore(url: string): ShareStore {
  const sql = neon(url);
  return postgresStore((text, params) => sql.query(text, params, { fetchOptions: { cache: "no-store", signal: AbortSignal.timeout(10_000) } }));
}

const memory = globalThis as { nugaRows?: Map<string, Row>; nugaGroups?: Map<string, GroupRow>; nugaFeeds?: Map<string, FeedRow>; nugaMade?: Made[] };

/** 저장할 곳이 없으면 null. 배포 환경에서는 메모리를 쓰지 않는다(서버가 바뀌면 내용이 사라진다). */
export function shareStore(): ShareStore | null {
  const { DATABASE_URL: url, NODE_ENV, NUGA_SHARE_MEMORY } = process.env;
  if (url) return neonStore(url);
  if (NODE_ENV === "production" && NUGA_SHARE_MEMORY !== "1") return null;
  return memoryStore((memory.nugaRows ??= new Map()), (memory.nugaGroups ??= new Map()), (memory.nugaFeeds ??= new Map()), (memory.nugaMade ??= []));
}
