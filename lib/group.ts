// 그룹: 자주 만나는 멤버와 그 안에 쌓인 모임들. 정산은 모임마다 따로 한다.
import { parseShared, TOKEN, type SharedData } from "./shared";

export type GroupData = Pick<SharedData, "name" | "members">;
export type GroupSnapshot = { version: number; data: GroupData; gatherings: { token: string; data: SharedData }[] };
/** 이 기기에 두는 그룹 사본. gatherings는 마지막으로 확인한 그 그룹의 모임 토큰이다. */
export type SavedGroup = GroupData & { token: string; me?: string; gatherings: string[] };

/** 그룹을 지출 없는 모임처럼 다뤄서 이름 검사와 고치기를 함께 쓴다. */
export const asShared = ({ name, members }: GroupData): SharedData => ({ name, members, date: "2000-01-01", expenses: [] });

/** 밖에서 받은 내용을 검사해 아는 값만 남긴다. 이상하면 null. */
export function parseGroup(value: unknown): GroupData | null {
  const v = value as GroupData | null;
  const data = v && parseShared(asShared(v));
  return data && { name: data.name, members: data.members };
}

/** 저장된 글자를 그룹 목록으로 되돌린다. 하나라도 이상하면 null. */
export function parseGroups(raw: string | null): SavedGroup[] | null {
  if (raw === null) return [];
  try {
    const list = JSON.parse(raw);
    const token = (t: unknown) => typeof t === "string" && TOKEN.test(t);
    const ok = Array.isArray(list) && list.every((g) => token(g.token) && parseGroup(g)
      && Array.isArray(g.gatherings) && g.gatherings.every(token) && (g.me === undefined || g.members.includes(g.me)));
    return ok ? list : null;
  } catch {
    return null;
  }
}

/** 서버에서 받은 내용으로 사본을 고친다. 빠진 이름은 다시 고르게 한다. */
export const refresh = (saved: SavedGroup, { data, gatherings }: GroupSnapshot): SavedGroup => ({
  token: saved.token, ...data, gatherings: gatherings.map((g) => g.token),
  ...(saved.me && data.members.includes(saved.me) ? { me: saved.me } : {}),
});
