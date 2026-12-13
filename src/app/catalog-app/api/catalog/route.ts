import { api } from "@convex/_generated/api";
import { convexAsUser, convexMessage, json } from "@/server/convexAsUser";

// GET -> { schemaVersion, syncedAt, source, records } (was the Supabase-backed /api/catalog).
export async function GET() {
  const client = await convexAsUser();
  if (!client) return json(401, { error: "Sign in first." });
  try {
    const data = await client.query(api.catalog.data.products, {});
    if (!data.records.length) return json(502, { error: "Catalog has no products yet." });
    return json(200, data, "private, max-age=0");
  } catch (e) {
    return json(403, { error: convexMessage(e) });
  }
}
