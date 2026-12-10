"use client";

import type { ReactNode } from "react";
import { TEAM_LABEL, type Team } from "@convex/lib/roles";
import { WALL_KIND_LABEL, isBankingKind, type WallKind } from "@convex/lib/wallkit";
import { fmtDate, timeAgo } from "@/lib/format";

export type WallItem = {
  _id: string;
  _creationTime?: number;
  kind: WallKind;
  team: Team;
  title: string;
  body: string;
  bank?: string;
  oldValue?: string;
  newValue?: string;
  effectiveFrom?: number;
  expiresAt?: number;
  pinned: boolean;
  link?: string;
  personName?: string;
  metric?: string;
  value?: number;
  rank?: number;
  period?: string;
  liveAt?: number;
};

/** One update on the Bank Wall. */
export function WallCard({ u, compact, actions }: { u: WallItem; compact?: boolean; actions?: ReactNode }) {
  const banking = isBankingKind(u.kind);
  return (
    <article className={`wall-card kind-${u.kind}${u.pinned ? " pinned" : ""}${compact ? " compact" : ""}`}>
      <div className="wall-meta">
        {u.pinned && <span className="chip red">Pinned</span>}
        <span className={`chip ${banking ? "ink" : "gold"}`}>{WALL_KIND_LABEL[u.kind]}</span>
        <span className="chip">{TEAM_LABEL[u.team]}</span>
        {u.bank && <span className="wall-bank">{u.bank}</span>}
        <span className="wall-time">{timeAgo(u.liveAt ?? u._creationTime ?? Date.now())}</span>
      </div>
      <h3 className="wall-title">{u.title}</h3>
      {(u.oldValue || u.newValue) && (
        <p className="wall-change">
          {u.oldValue && <span className="old">{u.oldValue}</span>}
          {u.oldValue && u.newValue && <span aria-label="changed to"> → </span>}
          {u.newValue && <strong className="new">{u.newValue}</strong>}
        </p>
      )}
      {(u.rank !== undefined || u.personName || u.metric) && (
        <p className="wall-win">
          {u.rank !== undefined && <strong className="wall-rank">#{u.rank}</strong>} {u.personName}
          {u.metric && (
            <span className="muted">
              {" "}
              · {u.metric}
              {u.value !== undefined ? `: ${u.value.toLocaleString("en-IN")}` : ""}
            </span>
          )}
          {u.period && <span className="muted"> · {u.period}</span>}
        </p>
      )}
      {!compact && u.body && <p className="wall-body">{u.body}</p>}
      <div className="wall-foot">
        {u.effectiveFrom && <span>From {fmtDate(u.effectiveFrom)}</span>}
        {u.expiresAt && <span>Until {fmtDate(u.expiresAt)}</span>}
        {u.link && (
          <a href={u.link} target="_blank" rel="noreferrer">
            Open link
          </a>
        )}
        {actions}
      </div>
    </article>
  );
}
