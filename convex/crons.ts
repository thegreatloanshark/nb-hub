import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// Retry queued emails (held while Gmail was not configured, or after a Gmail error).
crons.interval("flush email outbox", { minutes: 10 }, internal.emails.flushQueued, {});
// CreateVE: mirror Asana task columns into request stages (does nothing until Asana is set up).
crons.interval("asana sync", { minutes: 5 }, internal.createve.asana.sync, {});
// CreateVE: the file formats the Create Engine chat can read, from Cloudflare.
crons.daily("refresh Cloudflare formats", { hourUTC: 1, minuteUTC: 17 }, internal.createve.chat.refreshFormats, {});
export default crons;
