import { asShared, parseGroup, type GroupData, type GroupSnapshot } from "./group";
import { parseShared, type Put, type SharedData, type Snapshot } from "./shared";

export class ShareError extends Error {
  constructor(public status: number) { super(`share ${status}`); }
}

function snapshot(value: unknown): Snapshot {
  const v = value as Snapshot;
  const data = parseShared(v?.data);
  if (!data) throw new ShareError(500);
  return { version: v.version, data };
}

/** 링크를 만들지 못한 이유 */
export const shareProblem = (e: unknown) => !(e instanceof ShareError) ? "링크를 만들지 못했어요. 연결을 확인하고 다시 눌러 주세요."
  : e.status === 503 ? "링크 만들기는 아직 준비 중이에요."
  : e.status === 429 ? "링크를 너무 많이 만들었어요. 한 시간 뒤에 다시 눌러 주세요." : "링크를 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.";

const body = (value: unknown) => ({ headers: { "content-type": "application/json" }, body: JSON.stringify(value) });

/** group을 주면 그 그룹의 모임으로 만든다. */
export async function createShare(data: SharedData, group?: string): Promise<string> {
  const res = await fetch(group ? `/api/group/${group}/gatherings` : "/api/share", { method: "POST", ...body(data), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new ShareError(res.status);
  return (await res.json()).token;
}

export async function fetchShare(token: string): Promise<Snapshot> {
  const res = await fetch(`/api/share/${token}`, { cache: "no-store" });
  if (!res.ok) throw new ShareError(res.status);
  return snapshot(await res.json());
}

export const putShare = (token: string): Put => async (version, data) => {
  const res = await fetch(`/api/share/${token}`, { method: "PUT", ...body({ version, data }) });
  if (res.status === 409) return { ok: false, latest: snapshot(await res.json()) };
  if (!res.ok) throw new ShareError(res.status);
  return { ok: true, version: (await res.json()).version };
};

export async function createGroup(data: GroupData): Promise<string> {
  const res = await fetch("/api/group", { method: "POST", ...body(data), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new ShareError(res.status);
  return (await res.json()).token;
}

function groupSnapshot(value: unknown): GroupSnapshot {
  const v = value as GroupSnapshot;
  const data = parseGroup(v?.data);
  if (!data) throw new ShareError(500);
  const gatherings = v.gatherings.flatMap(({ token, data }) => { const d = parseShared(data); return d ? [{ token, data: d }] : []; });
  return { version: v.version, data, gatherings };
}

export async function fetchGroup(token: string): Promise<GroupSnapshot> {
  const res = await fetch(`/api/group/${token}`, { cache: "no-store" });
  if (!res.ok) throw new ShareError(res.status);
  return groupSnapshot(await res.json());
}

/** 모임과 같은 방식(push)으로 고친다. */
export const putGroup = (token: string): Put => async (version, { name, members }) => {
  const res = await fetch(`/api/group/${token}`, { method: "PUT", ...body({ version, data: { name, members } }) });
  if (res.status === 409) {
    const latest = groupSnapshot(await res.json());
    return { ok: false, latest: { version: latest.version, data: asShared(latest.data) } };
  }
  if (!res.ok) throw new ShareError(res.status);
  return { ok: true, version: (await res.json()).version };
};

/** 모임을 그룹에 넣거나 뺀다. 할 수 없으면 409. */
export async function moveToGroup(how: "PUT" | "DELETE", group: string, token: string): Promise<void> {
  const res = await fetch(`/api/group/${group}/gatherings`, { method: how, ...body({ token }) });
  if (!res.ok) throw new ShareError(res.status);
}
