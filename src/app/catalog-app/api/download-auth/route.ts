import { api } from "@convex/_generated/api";
import { convexAsUser, convexMessage, json } from "@/server/convexAsUser";

// POST -> { ok, canViewChanges } for the signed-in hub user with NB Catalog (the body's clerkToken is ignored).
export async function POST() {
  const client = await convexAsUser();
  if (!client) return json(401, { error: "Sign in first." });
  try {
    const a = await client.query(api.catalog.data.access, {});
    return json(200, { ok: true, canViewChanges: a.canViewChanges });
  } catch (e) {
    return json(401, { error: convexMessage(e) || "This account has no catalog access." });
  }
}
