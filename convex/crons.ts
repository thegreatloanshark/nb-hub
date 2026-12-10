import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// Retry queued emails (held while Gmail was not configured, or after a Gmail error).
crons.interval("flush email outbox", { minutes: 10 }, internal.emails.flushQueued, {});
export default crons;
