// Direct Create Engine, AI side. Cloudflare Workers AI on its free plan (no billing): Llama 3.3 70B
// improves the brief and writes the copy. CreateVE doesn't make pictures: the frame uses drawn art
// in the charter's colours or an uploaded photo, and the studio offers an image prompt to run in
// another tool (lib/imagePrompt.ts). Off until
// CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are set in the Convex environment; without them,
// people type the words themselves and use the drawn art. For the Brand team only.
// Daily caps (CREATE_DAILY_LIMIT, default 240 writes; CREATE_PICTURE_LIMIT, default 60 pictures)
// keep within the free allowance.
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, internalQuery, type ActionCtx, type MutationCtx } from "../_generated/server";
import { type Staff, getViewer } from "./lib/access";
import { BRAND_VERSION } from "./lib/brand";
import { cloudflareOn, friendly, textJson } from "./lib/cloudflare";
import {
  cleanCopy,
  cleanPolish,
  copySystemPrompt,
  copyUserPrompt,
  COPY_SCHEMA,
  polishSystemPrompt,
  polishUserPrompt,
  POLISH_SCHEMA,
  type Copy,
} from "./lib/createAi";
import { staffAction, staffQuery } from "./lib/functions";
import { canCreate } from "./lib/graphics";

const vAudience = v.union(v.literal("partners"), v.literal("borrowers"));
const vKind = v.union(v.literal("write"), v.literal("paint"));
const DAY = 24 * 60 * 60 * 1000;

export const status = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    return {
      enabled: cloudflareOn(),
      brandVersion: BRAND_VERSION,
      allowed: viewer ? canCreate(viewer.role) : false,
      me: viewer ? { _id: viewer._id, name: viewer.name, role: viewer.role } : null,
    };
  },
});

export const member = internalQuery({
  args: {},
  handler: async (ctx): Promise<Staff | null> => {
    const viewer = await getViewer(ctx);
    return viewer && canCreate(viewer.role) ? viewer : null;
  },
});

export const reserve = internalMutation({
  args: { kind: vKind },
  handler: async (ctx, { kind }): Promise<Id<"createUsage">> => takeUsage(ctx, kind),
});

/** Counts one AI run against today's cap (CREATE_DAILY_LIMIT / CREATE_PICTURE_LIMIT), or refuses. */
export async function takeUsage(ctx: MutationCtx, kind: "write" | "paint"): Promise<Id<"createUsage">> {
  {
    const cap = kind === "paint" ? Number(process.env.CREATE_PICTURE_LIMIT) || 60 : Number(process.env.CREATE_DAILY_LIMIT) || 240;
    const today = await ctx.db
      .query("createUsage")
      .withIndex("by_kind", (q) => q.eq("kind", kind).gt("_creationTime", Date.now() - DAY))
      .take(cap + 1);
    if (today.length >= cap) {
      throw new ConvexError(
        kind === "paint"
          ? `Today's limit of ${cap} pictures is used up. Use the drawn art, or try again tomorrow.`
          : `Today's limit of ${cap} AI runs is used up. Type the words yourself, or try again tomorrow.`,
      );
    }
    return await ctx.db.insert("createUsage", { kind });
  }
}

export const finish = internalMutation({
  args: { id: v.id("createUsage"), error: v.optional(v.string()) },
  handler: async (ctx, { id, error }) => {
    await ctx.db.patch(id, { ok: !error, error: error?.slice(0, 300) });
  },
});

async function guard(ctx: ActionCtx) {
  // runQuery carries the caller's sign-in, so member sees who is asking.
  const me = await ctx.runQuery(internal.createve.create.member, {});
  if (!me) throw new ConvexError("The Create Engine is for the Brand team. Ask the Brand lead to add you.");
  if (!cloudflareOn()) throw new ConvexError("The AI isn't connected yet. Type the words yourself; everything else works.");
  return me;
}

/** Runs one AI call inside the daily cap, recording how it went. */
async function metered<T>(ctx: ActionCtx, kind: "write" | "paint", fn: () => Promise<T>): Promise<T> {
  const id = await ctx.runMutation(internal.createve.create.reserve, { kind });
  try {
    const out = await fn();
    await ctx.runMutation(internal.createve.create.finish, { id });
    return out;
  } catch (e) {
    const error = e instanceof ConvexError ? String(e.data) : friendly(e);
    await ctx.runMutation(internal.createve.create.finish, { id, error });
    throw new ConvexError(error);
  }
}

/** The prompt improver: a rough brief in, a clear on-brand brief and what changed out. */
export const polish = staffAction({
  args: { brief: v.string(), purpose: v.string(), audience: vAudience, output: v.optional(v.string()) },
  handler: async (ctx, { brief, purpose, audience, output }): Promise<{ brief: string; notes: string[] }> => {
    await guard(ctx);
    if (brief.trim().length < 3) throw new ConvexError("Write a few words first.");
    if (brief.length > 1200) throw new ConvexError("Keep the brief under 1,200 characters.");
    return metered(ctx, "write", async () => {
      const out = cleanPolish(
        await textJson(
          polishSystemPrompt((output ?? "graphic").slice(0, 30)),
          polishUserPrompt({ brief, purpose: purpose.slice(0, 60), audience }),
          POLISH_SCHEMA,
        ),
      );
      if (!out.brief) throw new ConvexError("The AI returned no brief. Try again.");
      return out;
    });
  },
});

/** Three on-brand options for each line of the graphic, the drawn art, and a scene for a picture. */
export const write = staffAction({
  args: { brief: v.string(), purpose: v.string(), audience: vAudience },
  handler: async (ctx, { brief, purpose, audience }): Promise<Copy> => {
    await guard(ctx);
    if (brief.trim().length < 3) throw new ConvexError("Say in a few words what the graphic is about.");
    if (brief.length > 600) throw new ConvexError("Keep the brief under 600 characters.");
    return metered(ctx, "write", async () => {
      const copy = cleanCopy(await textJson(copySystemPrompt(), copyUserPrompt({ brief, purpose: purpose.slice(0, 60), audience }), COPY_SCHEMA));
      if (!copy.headline.length && !copy.highlight.length) throw new ConvexError("The AI's lines didn't pass the brand rules. Try again or reword the brief.");
      return copy;
    });
  },
});

