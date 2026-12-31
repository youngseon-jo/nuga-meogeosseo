import { allowed, newToken, status, withToken, type Context } from "@/lib/share-api";
import { parseShared, TOKEN } from "@/lib/shared";

/** 그룹에서 새 모임 만들기 */
export const POST = (request: Request, context: Context) => withToken(context, async (store, group) => {
  const data = parseShared(await request.json().catch(() => null));
  if (!data) return status(400);
  if (!(await allowed(request, store, "gathering"))) return status(429);
  const token = newToken();
  await store.create(token, data, group);
  return Response.json({ token }, { status: 201 });
});

/** 이미 있는 모임을 그룹에 넣거나(PUT) 뺀다(DELETE). 그룹과 모임의 토큰을 모두 알아야 한다. */
const move = (how: "attach" | "detach") => (request: Request, context: Context) => withToken(context, async (store, group) => {
  const token = (await request.json().catch(() => null))?.token;
  if (typeof token !== "string" || !TOKEN.test(token)) return status(400);
  return status(await store[how](token, group) ? 204 : 409);
});
export const PUT = move("attach");
export const DELETE = move("detach");
