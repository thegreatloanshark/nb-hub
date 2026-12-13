import { staffQuery } from "./lib/functions";
import { requireRole } from "./lib/access";

/** CreateVE's emails in the shared outbox, newest first (Settings). Sent by Gmail once it is set up. */
export const recent = staffQuery({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["branding_lead"]);
    const rows = await ctx.db.query("emailSends").order("desc").take(300);
    return rows
      .filter((r) => r.sourceApp === "createve" || r.sourceApp === "socials")
      .slice(0, 50)
      .map((r) => ({ _id: r._id, _creationTime: r._creationTime, to: r.to, subject: r.subject ?? "", body: r.text ?? "", status: r.status, sentAt: r.sentAt, error: r.error, requestId: r.requestId }));
  },
});
