import { parseGroup } from "@/lib/group";
import { status, withToken, type Context } from "@/lib/share-api";

export const GET = (_: Request, context: Context) => withToken(context, async (store, token) => {
  const group = await store.getGroup(token);
  return group ? Response.json(group, { headers: { "cache-control": "no-store" } }) : status(404);
});

export const PUT = (request: Request, context: Context) => withToken(context, async (store, token) => {
  const body = await request.json().catch(() => null);
  const data = parseGroup(body?.data);
  if (!data || !Number.isSafeInteger(body?.version)) return status(400);
  const version = await store.saveGroup(token, body.version, data);
  if (version !== null) return Response.json({ version });
  const latest = await store.getGroup(token);
  return latest ? Response.json(latest, { status: 409 }) : status(404);
});
