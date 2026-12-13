"use client";

import type { ReactNode } from "react";

export function Pill({ tone, children }: { tone: "ok" | "wait" | "bad" | "plain" | "p0"; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function EmailState({ status, error }: { status: string | null; error?: string | null }) {
  if (status === "sent") return <Pill tone="ok">Emailed</Pill>;
  if (status === "failed") return <Pill tone="bad">Email failed</Pill>;
  if (status === "queued")
    return (
      <span title={error ?? ""}>
        <Pill tone="wait">Email queued</Pill>
      </span>
    );
  return <Pill tone="plain">No email</Pill>;
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="card empty-card">
      <p>{children}</p>
    </div>
  );
}
