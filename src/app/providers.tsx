"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { ReactNode } from "react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = url ? new ConvexReactClient(url) : null;

// Clerk's sign-in card in NB Loans colours.
const CLERK_LOOK = {
  variables: {
    colorPrimary: "#D80000",
    colorForeground: "#191919",
    colorBackground: "#FFFFFF",
    colorInputBackground: "#FFFFFF",
    colorInputForeground: "#191919",
    colorPrimaryForeground: "#FFFFFF",
    borderRadius: "10px",
    fontFamily: "var(--font-inter), Inter, Arial, sans-serif",
  },
  options: { logoImageUrl: "/assets/nbl-logo.png", logoLinkUrl: "/", socialButtonsVariant: "blockButton" as const },
};

export function Providers({ children }: { children: ReactNode }) {
  if (!convex || !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    // Lets a preview build load before Convex and Clerk are connected.
    return (
      <main className="page narrow">
        <div className="card">
          <h1>NB Hub isn&apos;t connected yet</h1>
          <p>
            The app needs its Convex address (NEXT_PUBLIC_CONVEX_URL, set by the build from CONVEX_DEPLOY_KEY) and its Clerk
            keys (NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY). See the README.
          </p>
        </div>
      </main>
    );
  }
  return (
    <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up" afterSignOutUrl="/sign-in" appearance={CLERK_LOOK}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
