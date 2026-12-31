import { parseFeed } from "@/lib/feed";
import { allowed, newToken, status, withStore } from "@/lib/share-api";
import type { ShareStore } from "@/lib/share-server";
import { TOKEN } from "@/lib/shared";

// 피드 토큰은 내 모임을 모두 여는 값이라 접속 기록에 남는 주소 대신 헤더로 받는다.
function withFeed(request: Request, run: (store: ShareStore, token: string) => Promise<Response>) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  return TOKEN.test(token) ? withStore((store) => run(store, token)) : Promise.resolve(status(404));
}
const snapshot = (value: object, code = 200) => Response.json(value, { status: code, headers: { "cache-control": "no-store" } });

export const POST = (request: Request) => withStore(async (store) => {
  const data = parseFeed(await request.json().catch(() => null));
  if (!data) return status(400);
  if (!(await allowed(request, store, "feed"))) return status(429);
  const token = newToken();
  await store.createFeed(token, data);
  return snapshot({ token }, 201);
});

export const GET = (request: Request) => withFeed(request, async (store, token) => {
  const feed = await store.getFeed(token);
  return feed ? snapshot(feed) : status(404);
});

/** 버전이 다르면 409. 받은 쪽이 새로 읽어 다시 합친다. */
export const PUT = (request: Request) => withFeed(request, async (store, token) => {
  const body = await request.json().catch(() => null);
  const data = parseFeed(body?.data);
  if (!data || !Number.isSafeInteger(body?.version)) return status(400);
  const version = await store.saveFeed(token, body.version, data);
  return version === null ? status(409) : Response.json({ version });
});

/** 링크를 바꾼다. 예전 링크와 그 링크로 이어 둔 브라우저는 모두 끊긴다. */
export const PATCH = (request: Request) => withFeed(request, async (store, token) => {
  const next = newToken();
  return (await store.moveFeed(token, next)) ? snapshot({ token: next }) : status(404);
});
