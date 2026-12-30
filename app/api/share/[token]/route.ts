import { status, withToken, type Context } from "@/lib/share-api";
import { parseShared } from "@/lib/shared";

export const GET = (_: Request, context: Context) => withToken(context, async (store, token) => {
  const row = await store.get(token);
  return row ? Response.json(row, { headers: { "cache-control": "no-store" } }) : status(404);
});

export const PUT = (request: Request, context: Context) => withToken(context, async (store, token) => {
  const body = await request.json().catch(() => null);
  const data = parseShared(body?.data);
  if (!data || !Number.isSafeInteger(body?.version)) return status(400);
  const version = await store.save(token, body.version, data);
  if (version !== null) return Response.json({ version });
  const latest = await store.get(token);
  return latest ? Response.json(latest, { status: 409 }) : status(404);
});
