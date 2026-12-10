// The Create Engine chat (ChatGPT-like) for the Brand team, on Cloudflare Workers AI (Llama 3.3 70B).
// It doesn't make images: when one is wanted it writes an image prompt, wrapped in the brand
// charter by lib/imagePrompt.ts, for the person to run in ChatGPT, Gemini or another image tool.
// Chats are private to the person who started them. Daily caps are shared with the studio.
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type ActionCtx, type MutationCtx, type QueryCtx } from "../_generated/server";
import { requireStaff } from "./lib/access";
import { chatJson, cloudflareOn, friendly, supportedFormats, toMarkdown, type ChatTurn } from "./lib/cloudflare";
import {
  CHAT_SCHEMA,
  MAX_ATTACHMENTS,
  acceptOf,
  attachmentContext,
  chatSystemPrompt,
  chatTitle,
  checkAttachment,
  cleanChat,
  mergeFormats,
  readsAsText,
  type Attachment,
} from "./lib/createChat";
import { describePrompt, promptPack, type PromptSpec } from "./lib/imagePrompt";
import { staffMutation, staffQuery } from "./lib/functions";
import { canCreate } from "./lib/graphics";
import { takeUsage } from "./create";

const HISTORY = 16;
// Attachments in this many of the latest messages that have them are shown in full; older ones by name.
const RECENT_ATTACHMENTS = 3;

const vAttachmentIn = v.object({ storageId: v.id("_storage"), name: v.string(), mimeType: v.string(), size: v.number() });

async function member(ctx: QueryCtx | MutationCtx) {
  const viewer = await requireStaff(ctx);
  if (!canCreate(viewer.role)) throw new ConvexError("The Create Engine is for the Brand team. Ask the Brand lead to add you.");
  return viewer;
}

async function ownChat(ctx: QueryCtx | MutationCtx, chatId: Id<"createChats">) {
  const me = await member(ctx);
  const chat = await ctx.db.get(chatId);
  if (!chat || chat.ownerId !== me._id) throw new ConvexError("Chat not found.");
  return { me, chat };
}

export const chats = staffQuery({
  args: {},
  handler: async (ctx) => {
    const me = await member(ctx);
    const list = await ctx.db
      .query("createChats")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(60);
    return { enabled: cloudflareOn(), chats: list.map((c) => ({ _id: c._id, title: c.title, updatedAt: c.updatedAt })) };
  },
});

export const messages = staffQuery({
  args: { chatId: v.id("createChats") },
  handler: async (ctx, { chatId }) => {
    const { chat } = await ownChat(ctx, chatId);
    const rows = await ctx.db
      .query("createMessages")
      .withIndex("by_chat", (q) => q.eq("chatId", chatId))
      .collect();
    return {
      title: chat.title,
      messages: await Promise.all(
        rows.map(async (m) => ({
          _id: m._id,
          role: m.role,
          text: m.text,
          status: m.status,
          prompt: m.prompt ? promptPack(m.prompt as PromptSpec) : null,
          // From before CreateVE stopped making images: the photo, shown as it was.
          pictureUrl: m.pictureId ? await ctx.storage.getUrl(m.pictureId) : null,
          attachments: await Promise.all(
            (m.attachments ?? []).map(async (a) => ({
              name: a.name,
              kind: a.kind,
              mimeType: a.mimeType,
              size: a.size,
              url: await ctx.storage.getUrl(a.storageId),
              unreadable: a.error ?? null,
            })),
          ),
          at: m._creationTime,
        })),
      ),
    };
  },
});

async function formatsOf(ctx: QueryCtx | MutationCtx) {
  const row = await ctx.db.query("cloudflareFormats").first();
  return mergeFormats(row?.formats);
}

/** The files the chat takes: Cloudflare's formats (built in, plus its live list) and plain text. */
export const formats = staffQuery({
  args: {},
  handler: async (ctx) => {
    await member(ctx);
    const list = await formatsOf(ctx);
    return { formats: list, accept: acceptOf(list) };
  },
});

/** Daily (crons.ts): fetch the formats Cloudflare's Markdown conversion reads today. */
export const refreshFormats = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!cloudflareOn()) return;
    try {
      const formats = await supportedFormats();
      if (formats.length) await ctx.runMutation(internal.createve.chat.saveFormats, { formats });
    } catch {
      // Keep the last list (and the built-in one) until the next try.
    }
  },
});

export const saveFormats = internalMutation({
  args: { formats: v.array(v.object({ extension: v.string(), mimeType: v.string() })) },
  handler: async (ctx, { formats }) => {
    const row = await ctx.db.query("cloudflareFormats").first();
    if (row) await ctx.db.patch(row._id, { formats, fetchedAt: Date.now() });
    else await ctx.db.insert("cloudflareFormats", { formats, fetchedAt: Date.now() });
  },
});

/** Where the page uploads an attachment before sending it. */
export const uploadUrl = staffMutation({
  args: {},
  handler: async (ctx) => {
    await member(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Sends a message (starting a chat if there is none) and asks the AI to answer it. */
export const send = staffMutation({
  args: { chatId: v.optional(v.id("createChats")), text: v.string(), attachments: v.optional(v.array(vAttachmentIn)) },
  handler: async (ctx, { chatId, text, attachments = [] }): Promise<Id<"createChats">> => {
    const me = await member(ctx);
    const body = text.trim();
    if (!body && attachments.length === 0) throw new ConvexError("Type a message or attach a file first.");
    if (attachments.length > MAX_ATTACHMENTS) throw new ConvexError(`Attach up to ${MAX_ATTACHMENTS} files at a time.`);
    const files: Doc<"createMessages">["attachments"] = [];
    const allowed = attachments.length ? await formatsOf(ctx) : [];
    for (const a of attachments) {
      // Size and type come from storage itself, not from what the page says.
      const stored = await ctx.db.system.get(a.storageId);
      if (!stored) throw new ConvexError(`${a.name} didn't upload. Try again.`);
      const checked = checkAttachment({ name: a.name, mimeType: a.mimeType || stored.contentType || "", size: stored.size }, allowed);
      if (!checked.ok) {
        await ctx.storage.delete(a.storageId);
        throw new ConvexError(checked.error);
      }
      files.push({ storageId: a.storageId, name: a.name.slice(0, 120), mimeType: checked.mimeType, size: stored.size, kind: checked.kind });
    }
    if (body.length > 4000) throw new ConvexError("Keep a message under 4,000 characters.");
    if (!cloudflareOn()) throw new ConvexError("The AI isn't connected yet. Ask the Brand lead to set up Cloudflare.");
    let id = chatId;
    if (id) {
      await ownChat(ctx, id);
      const last = await ctx.db
        .query("createMessages")
        .withIndex("by_chat", (q) => q.eq("chatId", id!))
        .order("desc")
        .first();
      if (last?.status === "pending") throw new ConvexError("Wait for the answer to the last message first.");
      await ctx.db.patch(id, { updatedAt: Date.now() });
    } else {
      id = await ctx.db.insert("createChats", { ownerId: me._id, title: chatTitle(body || files[0].name), updatedAt: Date.now() });
    }
    const usageId = await takeUsage(ctx, "write");
    await ctx.db.insert("createMessages", { chatId: id, role: "user", text: body, status: "done", attachments: files.length ? files : undefined });
    const answer = await ctx.db.insert("createMessages", { chatId: id, role: "assistant", text: "", status: "pending" });
    await ctx.scheduler.runAfter(0, internal.createve.chat.respond, { messageId: answer, usageId });
    return id;
  },
});

/** Asks again for an answer that failed. */
export const retry = staffMutation({
  args: { messageId: v.id("createMessages") },
  handler: async (ctx, { messageId }) => {
    const m = await ctx.db.get(messageId);
    if (!m || m.role !== "assistant" || m.status !== "error") throw new ConvexError("Nothing to retry.");
    await ownChat(ctx, m.chatId);
    const usageId = await takeUsage(ctx, "write");
    await ctx.db.patch(messageId, { status: "pending", text: "" });
    await ctx.scheduler.runAfter(0, internal.createve.chat.respond, { messageId, usageId });
  },
});

export const rename = staffMutation({
  args: { chatId: v.id("createChats"), title: v.string() },
  handler: async (ctx, { chatId, title }) => {
    await ownChat(ctx, chatId);
    const t = title.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!t) throw new ConvexError("Give the chat a name.");
    await ctx.db.patch(chatId, { title: t });
  },
});

/** Deletes a chat and its files, except any kept in a saved graphic. */
export const remove = staffMutation({
  args: { chatId: v.id("createChats") },
  handler: async (ctx, { chatId }) => {
    await ownChat(ctx, chatId);
    const rows = await ctx.db
      .query("createMessages")
      .withIndex("by_chat", (q) => q.eq("chatId", chatId))
      .collect();
    // A photo in a saved graphic stays, even when it was an attachment.
    const kept = new Set(rows.filter((m) => m.graphicId).map((m) => m.pictureId));
    const gone = new Set<string>();
    for (const m of rows) {
      for (const f of [m.pictureId, ...(m.attachments ?? []).map((a) => a.storageId)]) {
        if (f && !kept.has(f) && !gone.has(f)) {
          gone.add(f);
          await ctx.storage.delete(f).catch(() => undefined);
        }
      }
      await ctx.db.delete(m._id);
    }
    await ctx.db.delete(chatId);
  },
});

// ---------- The AI side ----------

export const context = internalQuery({
  args: { messageId: v.id("createMessages") },
  handler: async (ctx, { messageId }) => {
    const m = await ctx.db.get(messageId);
    if (!m) return null;
    const rows = (await ctx.db
      .query("createMessages")
      .withIndex("by_chat", (q) => q.eq("chatId", m.chatId))
      .collect()) as Doc<"createMessages">[];
    const earlier = rows.filter((r) => r._creationTime < m._creationTime && r.status === "done");
    const withFiles = earlier.filter((r) => r.attachments?.length);
    const recent = new Set(withFiles.slice(-RECENT_ATTACHMENTS).map((r) => r._id));
    // Attachments to read before answering: recent ones not read yet.
    const unread = withFiles
      .filter((r) => recent.has(r._id))
      .flatMap((r) =>
        (r.attachments ?? [])
          .map((a, index) => ({ messageId: r._id, index, storageId: a.storageId, name: a.name, mimeType: a.mimeType, read: a.text !== undefined || a.error !== undefined }))
          .filter((a) => !a.read),
      );
    const history: ChatTurn[] = earlier.slice(-HISTORY).map((r) => {
      if (r.role === "assistant") return { role: r.role, content: r.prompt ? `${r.text}\n${describePrompt(r.prompt as PromptSpec)}` : r.text };
      const files = r.attachments?.length ? attachmentContext(r.attachments as Attachment[], recent.has(r._id)) : "";
      return { role: r.role, content: [r.text || "(no message, only attachments)", files].filter(Boolean).join("\n\n") };
    });
    return { history, unread };
  },
});

/** Stores what was read from attachments, so each file is read once. */
export const saveReadings = internalMutation({
  args: {
    readings: v.array(v.object({ messageId: v.id("createMessages"), index: v.number(), text: v.optional(v.string()), error: v.optional(v.string()) })),
  },
  handler: async (ctx, { readings }) => {
    for (const r of readings) {
      const m = await ctx.db.get(r.messageId);
      if (!m?.attachments?.[r.index]) continue;
      const attachments = [...m.attachments];
      attachments[r.index] = { ...attachments[r.index], text: r.text?.slice(0, 60_000), error: r.error?.slice(0, 200) };
      await ctx.db.patch(m._id, { attachments });
    }
  },
});

export const settle = internalMutation({
  args: {
    messageId: v.id("createMessages"),
    usageId: v.optional(v.id("createUsage")),
    status: v.union(v.literal("done"), v.literal("error")),
    text: v.string(),
    prompt: v.optional(v.any()),
    usageError: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    if (a.usageId) await ctx.db.patch(a.usageId, { ok: !a.usageError, error: a.usageError?.slice(0, 300) });
    if (!(await ctx.db.get(a.messageId))) return; // the chat was deleted meanwhile
    await ctx.db.patch(a.messageId, { status: a.status, text: a.text, prompt: a.prompt });
  },
});

export const respond = internalAction({
  args: { messageId: v.id("createMessages"), usageId: v.id("createUsage") },
  handler: async (ctx, { messageId, usageId }) => {
    let c = await ctx.runQuery(internal.createve.chat.context, { messageId });
    if (!c) return;
    if (c.unread.length) {
      await readAttachments(ctx, c.unread);
      c = await ctx.runQuery(internal.createve.chat.context, { messageId });
      if (!c) return;
    }
    let answer;
    try {
      answer = cleanChat(await chatJson([{ role: "system", content: chatSystemPrompt() }, ...c.history], CHAT_SCHEMA, 1800));
      if (!answer.reply && !answer.prompt) throw new Error("The AI returned an empty answer.");
    } catch (e) {
      const msg = e instanceof ConvexError ? String(e.data) : friendly(e);
      await ctx.runMutation(internal.createve.chat.settle, { messageId, usageId, status: "error", text: msg, usageError: msg });
      return;
    }
    await ctx.runMutation(internal.createve.chat.settle, {
      messageId,
      usageId,
      status: "done",
      text: answer.reply,
      prompt: answer.prompt ?? undefined,
    });
  },
});

type Unread = { messageId: Id<"createMessages">; index: number; storageId: Id<"_storage">; name: string; mimeType: string };

/** Reads attachments: text files directly, the rest (documents and images) with Cloudflare's Markdown conversion. */
async function readAttachments(ctx: ActionCtx, unread: Unread[]) {
  const readings: { messageId: Id<"createMessages">; index: number; text?: string; error?: string }[] = [];
  const convert: { u: Unread; blob: Blob }[] = [];
  for (const u of unread) {
    const blob = await ctx.storage.get(u.storageId);
    if (!blob) {
      readings.push({ messageId: u.messageId, index: u.index, error: "The file is missing." });
    } else if (readsAsText(u.mimeType)) {
      readings.push({ messageId: u.messageId, index: u.index, text: await blob.text() });
    } else {
      convert.push({ u, blob: new Blob([await blob.arrayBuffer()], { type: u.mimeType }) });
    }
  }
  if (convert.length) {
    try {
      const out = await toMarkdown(convert.map((c) => ({ name: c.u.name, blob: c.blob })));
      out.forEach((o, i) => {
        const u = convert[i].u;
        const text = o.data?.trim();
        readings.push(text ? { messageId: u.messageId, index: u.index, text } : { messageId: u.messageId, index: u.index, error: o.error || "Nothing could be read from it." });
      });
    } catch (e) {
      const error = friendly(e);
      for (const c of convert) readings.push({ messageId: c.u.messageId, index: c.u.index, error });
    }
  }
  await ctx.runMutation(internal.createve.chat.saveReadings, { readings });
}
