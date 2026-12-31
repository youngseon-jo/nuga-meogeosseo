import { allowed, newToken, status, withStore } from "@/lib/share-api";
import { parseShared } from "@/lib/shared";

export const POST = (request: Request) => withStore(async (store) => {
  const data = parseShared(await request.json().catch(() => null));
  if (!data) return status(400);
  if (!(await allowed(request, store, "gathering"))) return status(429);
  const token = newToken();
  await store.create(token, data);
  return Response.json({ token }, { status: 201 });
});
