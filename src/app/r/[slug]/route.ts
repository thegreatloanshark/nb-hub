import { ConvexHttpClient } from "convex/browser";
import { NextResponse, type NextRequest } from "next/server";
import { api } from "@convex/_generated/api";

// A VH's referral link or QR: /r/<id>[?f=<flyer>]. Records the click, then opens the partner form.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const f = (req.nextUrl.searchParams.get("f") ?? "").slice(0, 20);
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (url && /^[A-Za-z0-9_-]{14}$/.test(slug)) {
    const mobile = /Mobi|Android|iPhone|iPad/i.test(req.headers.get("user-agent") ?? "");
    try {
      await new ConvexHttpClient(url).mutation(api.referrals.public.track, {
        slug,
        event: "link_click",
        f: f || undefined,
        device: mobile ? "mobile" : "desktop",
      });
    } catch {
      // Reporting must never block the partner.
    }
  }
  const to = new URL(`/refer?s=${encodeURIComponent(slug)}${f ? `&f=${encodeURIComponent(f)}` : ""}`, req.url);
  const res = NextResponse.redirect(to, 302);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
