import { action, mutation, query } from "../../_generated/server";

/**
 * Staff functions. Who is calling comes from the Clerk sign-in (ctx.auth), checked against the
 * people list in access.ts. These names are kept from the interim builds, when the page sent the
 * picked email instead.
 */
export const staffQuery = query;
export const staffMutation = mutation;
export const staffAction = action;
