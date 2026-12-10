"use client";

import { useQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@convex/_generated/api";
import { isBankingKind } from "@convex/lib/wallkit";
import { WallCard } from "@/components/wallkit/WallCard";

// The office screen: a TV shows the wall full-screen with no sign-in. Open
// /wallkit/screen?t=<WALLKIT_SCREEN_TOKEN>. It updates live; long lists scroll on their own.
export default function ScreenPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}

function Screen() {
  const token = useSearchParams().get("t") ?? "";
  const items = useQuery(api.wallkit.screen, { token });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (items === null) {
    return (
      <main className="page narrow">
        <div className="card">This screen link isn&apos;t valid. Ask a hub admin for the office screen link.</div>
      </main>
    );
  }
  const banking = (items ?? []).filter((u) => isBankingKind(u.kind));
  const wins = (items ?? []).filter((u) => !isBankingKind(u.kind));
  return (
    <main className="screen">
      <header className="screen-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/nbl-logo-trim.png" alt="NoBroker Loans" />
        <h1>Bank Wall</h1>
        <span className="screen-clock">
          {now.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
        </span>
      </header>
      <div className="screen-cols">
        <section>
          <h2>Banking updates</h2>
          <div className="screen-scroll">
            {banking.length === 0 ? <p className="muted">No banking updates right now.</p> : banking.map((u) => <WallCard key={u._id} u={u} />)}
          </div>
        </section>
        <section>
          <h2>Team wins</h2>
          <div className="screen-scroll">
            {wins.length === 0 ? <p className="muted">No team wins posted yet.</p> : wins.map((u) => <WallCard key={u._id} u={u} />)}
          </div>
        </section>
      </div>
    </main>
  );
}
