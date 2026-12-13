"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { SOURCE_LABEL } from "@convex/lib/nb360";
import { Empty, Pill } from "@/components/nb360/ui";
import { fmtDateTime } from "@/lib/format";

type Source = "wallkit" | "nb360" | "createve" | "socials" | "catalog" | "referrals" | "live";
const FILTERS: Source[] = ["referrals", "wallkit", "catalog", "createve", "socials", "live", "nb360"];

export default function FeedPage() {
  const [source, setSource] = useState<Source | "">("");
  const rows = useQuery(api.feed.feed, { source: source || undefined });
  return (
    <main className="page">
      <h1>Feed</h1>
      <p className="muted">What is happening across the NB Hub apps, newest first.</p>
      <div className="filter-bar">
        <div className="seg" role="group" aria-label="Filter by source">
          <button type="button" className={source === "" ? "on" : ""} onClick={() => setSource("")}>
            All
          </button>
          {FILTERS.map((s) => (
            <button key={s} type="button" className={source === s ? "on" : ""} onClick={() => setSource(s)}>
              {SOURCE_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      {rows === undefined ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <Empty>No updates yet.</Empty>
      ) : (
        <ul className="feed card">
          {rows.map((e) => (
            <li key={e._id}>
              <div className="feed-meta">
                <Pill tone="plain">{SOURCE_LABEL[e.sourceApp] ?? e.sourceApp}</Pill>
                {e.priority === "P0" && <Pill tone="p0">P0</Pill>}
                <span className="muted small">{fmtDateTime(e._creationTime)}</span>
              </div>
              <div>{e.link ? <Link href={e.link}>{e.summary}</Link> : e.summary}</div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
