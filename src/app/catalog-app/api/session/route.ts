import { api } from "@convex/_generated/api";
import { convexAsUser, convexMessage, json } from "@/server/convexAsUser";

// Who is signed in, for the catalog pages' sign-in shim (public/catalog-app/clerk-signin.js).
export async function GET() {
  const client = await convexAsUser();
  if (!client) return json(401, { error: "Sign in first." });
  try {
    return json(200, await client.query(api.catalog.data.access, {}));
  } catch (e) {
    return json(403, { error: convexMessage(e) });
  }
}
