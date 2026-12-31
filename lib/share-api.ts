// 링크 주소로 부르는 API가 함께 쓰는 것
import { randomBytes } from "node:crypto";
import { TOTAL, visitor, warnNearFull, type Kind } from "./rate-limit";
import { shareStore, type ShareStore } from "./share-server";
import { TOKEN } from "./shared";

export type Context = { params: Promise<{ token: string }> };
export const status = (code: number) => new Response(null, { status: code });
export const newToken = () => randomBytes(16).toString("base64url");
// Vercel은 x-forwarded-for를 접속한 쪽 주소로 덮어쓴다.
export async function allowed(request: Request, store: ShareStore, kind: Kind): Promise<boolean> {
  const made = await store.allow(visitor(request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local"), kind);
  if (made !== null) warnNearFull(`하루 ${kind}`, made, TOTAL[kind]);
  return made !== null;
}

export async function withStore(run: (store: ShareStore) => Promise<Response>) {
  const store = shareStore();
  if (!store) return status(503);
  try {
    return await run(store);
  } catch (e) {
    console.error(e);
    return status(502);
  }
}

export async function withToken(context: Context, run: (store: ShareStore, token: string) => Promise<Response>) {
  const { token } = await context.params;
  return TOKEN.test(token) ? withStore((store) => run(store, token)) : status(404);
}
