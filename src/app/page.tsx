"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { HubShell } from "@/components/HubShell";
import { TileGrid } from "@/components/TileGrid";
import { WallCard } from "@/components/wallkit/WallCard";
import { modulesFor, useMe } from "@/lib/me";

export default function Home() {
  return (
    <HubShell>
      <HomeBody />
    </HubShell>
  );
}

function HomeBody() {
  const me = useMe();
  const [q, setQ] = useState("");
  const wall = useQuery(api.wallkit.wall, {});
  const term = q.trim().toLowerCase();
  const mods = modulesFor(me).filter((m) => !term || `${m.name} ${m.tagline}`.toLowerCase().includes(term));
  const first = me?.person?.name?.split(" ")[0];
  return (
    <main className="wrap">
      <section className="intro">
        <h1>{first ? `Hi ${first}` : "NoBroker Loans apps"}</h1>
        <p>Everything for the NB Loans team, in one place.</p>
        <label className="search">
          <span className="sr-only">Search apps</span>
          <input type="search" placeholder="Search apps" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        </label>
      </section>
      <TileGrid modules={mods} />
      {mods.length === 0 && <p className="muted">No apps match that search.</p>}

      {wall && wall.length > 0 && (
        <section className="home-wall">
          <div className="section-head">
            <h2>Latest on the Bank Wall</h2>
            <Link href="/wallkit">See all</Link>
          </div>
          <div className="wall-list">
            {wall.slice(0, 3).map((u) => (
              <WallCard key={u._id} u={u} compact />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
