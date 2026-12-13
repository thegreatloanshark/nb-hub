import { currentUser } from "@clerk/nextjs/server";
import { api } from "@convex/_generated/api";
import { convexAsUser, json } from "@/server/convexAsUser";

// The signed-in VH's referral profile, for the catalog's Refer & Earn page (replaces the old OTP demo).
export async function GET() {
  const client = await convexAsUser();
  if (!client) return json(401, { error: "Sign in first." });
  const me = await client.query(api.referrals.portal.me, {}).catch(() => null);
  if (!me?.access || !me.profile) return json(403, { error: "Your profile is not in the referral directory." });
  const email = (await currentUser())?.primaryEmailAddress?.emailAddress ?? "";
  return json(200, { name: me.profile.name, dsaCode: me.profile.dsaCode, email, phone: me.profile.mobile, designation: me.profile.designation });
}
