import { parseGroup } from "@/lib/group";
import { allowed, newToken, status, withStore } from "@/lib/share-api";

export const POST = (request: Request) => withStore(async (store) => {
  const data = parseGroup(await request.json().catch(() => null));
  if (!data) return status(400);
  if (!(await allowed(request, store, "group"))) return status(429);
  const token = newToken();
  await store.createGroup(token, data);
  return Response.json({ token }, { status: 201 });
});
