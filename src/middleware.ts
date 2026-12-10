import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

// Every page needs sign-in except sign-in, sign-up and the office screen (which uses a token link).
// Public: the Referrals partner link (/r/<id>) and form (/refer). Live join links come later.
const isPublic = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)", "/wallkit/screen(.*)", "/r/(.*)", "/refer"]);

const withClerk = clerkMiddleware(
  async (auth, req) => {
    if (!isPublic(req)) await auth.protect();
  },
  { signInUrl: "/sign-in", signUpUrl: "/sign-up" },
);

// A preview without Clerk keys shows the "not connected" page. No data is reachable that way:
// Convex refuses calls without a signed-in person.
export default function middleware(req: NextRequest, ev: NextFetchEvent) {
  if (!process.env.CLERK_SECRET_KEY || !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return NextResponse.next();
  return withClerk(req, ev);
}

export const config = {
  matcher: [
    "/((?!_next|assets|apps\\.json|nb-bar\\.js|icons\\.js|.*\\.(?:ico|png|jpg|jpeg|svg|webp|woff2?|css|js|map|txt|json)$).*)",
    "/(api|trpc)(.*)",
  ],
};
