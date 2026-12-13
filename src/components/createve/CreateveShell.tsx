"use client";

import { useState, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { canUseSocials } from "@convex/createve/lib/socials";
import { isViewOnly } from "@convex/createve/lib/workflow";
import { HubShell, type NavLink } from "@/components/HubShell";
import { errorMessage } from "@/lib/cvformat";
import { moduleById } from "@/lib/modules";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";

const LINKS = [
  { href: "/createve/approvals", label: "Approvals", socialsOnly: false },
  { href: "/createve/board", label: "Board", socialsOnly: false },
  { href: "/createve/tasks", label: "My tasks", socialsOnly: false },
  { href: "/socials", label: "Socials", socialsOnly: true },
  { href: "/createve/create", label: "Prompts", socialsOnly: true },
  { href: "/createve/library", label: "Library", socialsOnly: true },
  { href: "/createve/settings", label: "Settings", socialsOnly: false },
];

/** CreateVE's pages (and Socials, its own hub tile) inside the hub frame, with CreateVE's look. */
export function CreateveShell({ app, children }: { app: "createve" | "socials"; children: ReactNode }) {
  const me = useStaffQuery(api.createve.people.me, {});
  const person = me?.person ?? null;
  const unread = useStaffQuery(api.createve.requests.unreadCount, person ? {} : "skip");
  const approvals = useStaffQuery(api.createve.requests.approvalCount, person ? {} : "skip");

  const nav: NavLink[] = person
    ? LINKS.filter((l) => !l.socialsOnly || canUseSocials(person.role))
        .filter((l) => !isViewOnly(person.role) || l.href === "/createve/approvals" || l.href === "/createve/board")
        .filter((l) => l.href !== "/createve/approvals" || (approvals !== undefined && approvals !== null))
        .map((l) => ({
          href: l.href,
          label: l.label,
          badge: l.href === "/createve/tasks" ? unread : l.href === "/createve/approvals" ? approvals : null,
        }))
    : [];

  let body: ReactNode;
  if (me === undefined) body = <main className="page muted">Loading…</main>;
  else if (me.setupNeeded) body = <FirstLead />;
  else if (!person) {
    body = (
      <main className="page narrow">
        <div className="card">
          <h1>No CreateVE role yet</h1>
          <p>
            {me.email ? <strong>{me.email}</strong> : "You"} {"aren't"} on the CreateVE team list. Ask the Brand lead to add you
            in CreateVE Settings.
          </p>
          <p className="small muted">To ask for a creative, use NB 360 → Request a creative.</p>
        </div>
      </main>
    );
  } else if (app === "socials" && !canUseSocials(person.role)) {
    body = (
      <main className="page narrow">
        <div className="card">Socials is open to the Brand team only.</div>
      </main>
    );
  } else {
    body = (
      <>
        <AwayBar away={person.away} />
        {children}
      </>
    );
  }

  return (
    <HubShell module={moduleById(app)} nav={nav}>
      <div className="cv">{body}</div>
    </HubShell>
  );
}

function AwayBar({ away }: { away: boolean }) {
  const setAway = useStaffMutation(api.createve.people.setAway);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="cv-away">
      {away && <span className="chip warn">You are marked away: new requests for your role go to the backup.</span>}
      <button
        type="button"
        className="secondary small-btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await setAway({ away: !away });
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {away ? "I'm back" : "Mark me away"}
      </button>
      {error && <span className="error">{error}</span>}
    </div>
  );
}

/** First run: no Brand lead yet, so a hub admin becomes the Brand lead. */
function FirstLead() {
  const setUp = useStaffMutation(api.createve.people.setUpFirstLead);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="page narrow">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setError(null);
          try {
            await setUp({ name: String(f.get("name") ?? "") });
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Set up CreateVE</h1>
        <p className="small muted">
          CreateVE has no Brand lead yet. As a hub admin, add yourself as the Brand lead; you can then add Ben, Huma and the
          rest in Settings.
        </p>
        <label htmlFor="lead-name">Your name</label>
        <input id="lead-name" name="name" required />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy} style={{ marginTop: 12 }}>
          Continue as Brand lead
        </button>
      </form>
    </main>
  );
}
