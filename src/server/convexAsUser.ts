import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";

/** A Convex client acting as the signed-in hub user (from the Clerk session cookie), or null. */
export async function convexAsUser(): Promise<ConvexHttpClient | null> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return null;
  const { userId, getToken } = await auth();
  if (!userId) return null;
  const token = await getToken({ template: "convex" });
  if (!token) return null;
  const client = new ConvexHttpClient(url);
  client.setAuth(token);
  return client;
}

export function json(status: number, body: unknown, cache = "no-store") {
  return NextResponse.json(body, { status, headers: { "Cache-Control": cache, "X-Content-Type-Options": "nosniff" } });
}

/** The readable part of a Convex error ("You don't have access…"). */
export function convexMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const m = /ConvexError: ([^\n]+)/.exec(raw) ?? /Uncaught Error: ([^\n]+)/.exec(raw);
  return (m ? m[1] : raw).slice(0, 300);
}
export const isAccessError = (msg: string) => /access|sign in|people list|cannot open/i.test(msg);
