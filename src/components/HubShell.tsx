"use client";

import { UserButton, SignOutButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { Icon } from "@/components/Icon";
import { ClaimAdmin } from "@/components/ClaimAdmin";
import { timeAgo } from "@/lib/format";
import { canOpenModule, modulesFor, useMe } from "@/lib/me";
import type { HubModule } from "@/lib/modules";

export type NavLink = { href: string; label: string; badge?: number | null; exact?: boolean };

/**
 * The frame of every hub page: the NB bar (logo, current app, app switcher, bell, profile), the
 * app's own tabs, and the access check. `module` is the current app; leave it out on the home page.
 */
export function HubShell({
  module,
  nav,
  adminOnly,
  children,
}: {
  module?: HubModule;
  nav?: NavLink[];
  adminOnly?: boolean;
  children: ReactNode;
}) {
  const me = useMe();
  const pathname = usePathname();

  let body: ReactNode;
  if (me === undefined) body = <main className="page muted">Loading…</main>;
  else if (me.canClaimAdmin) body = <ClaimAdmin email={me.email!} />;
  else if (!me.isStaff) body = <NoAccess email={me.email} text="NB Hub is for the NoBroker Loans team. Sign in with your NoBroker work email." />;
  else if (adminOnly && !me.person?.admin) body = <NoAccess email={me.email} text="Only hub admins can open this page." />;
  else if (module && !canOpenModule(me, module))
    body = <NoAccess email={me.email} text={`You don't have access to ${module.name} yet. Ask a hub admin to add it for you.`} />;
  else body = children;

  return (
    <>
      <header className="nbbar">
        <div className="nbbar-in">
          <Link href="/" className="nbbar-logo" aria-label="NB Hub home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/nbl-logo-trim.png" alt="NoBroker Loans" />
          </Link>
          <span className="nbbar-cur">{module ? module.name : "NB Hub"}</span>
          <span className="nbbar-sp" />
          {me?.isStaff && <AppSwitcher current={module?.id} />}
          {me?.person && <Bell />}
          <UserButton />
        </div>
        {nav && nav.length > 0 && me?.isStaff && (
          <nav className="subnav" aria-label={`${module?.name ?? "Hub"} pages`}>
            <div className="subnav-in">
              {nav.map((l) => {
                const active = l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(`${l.href}/`);
                return (
                  <Link key={l.href} href={l.href} className={active ? "active" : ""}>
                    {l.label}
                    {l.badge ? <span className="badge">{l.badge}</span> : null}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>
      {body}
    </>
  );
}

function NoAccess({ email, text }: { email: string | null; text: string }) {
  return (
    <main className="page narrow">
      <div className="card">
        <h1>No access</h1>
        <p>{text}</p>
        {email && <p className="small muted">Signed in as {email}</p>}
        <div className="row">
          <Link className="button secondary" href="/">
            Back to the hub
          </Link>
          <SignOutButton>
            <button className="secondary">Sign out</button>
          </SignOutButton>
        </div>
      </div>
    </main>
  );
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function AppSwitcher({ current }: { current?: string }) {
  const me = useMe();
  const { open, setOpen, ref } = usePopover();
  const mods = modulesFor(me);
  return (
    <div className="nbbar-wrap" ref={ref}>
      <button type="button" className="nbbar-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <Icon name="app" size={18} />
        <span className="nbbar-lbl">Apps</span>
      </button>
      {open && (
        <div className="nbbar-menu" role="menu">
          {mods.map((m) => (
            <Link
              key={m.id}
              href={m.href}
              className="nbbar-item"
              role="menuitem"
              aria-current={m.id === current ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className="nbbar-ic">
                <Icon name={m.icon} size={20} />
              </span>
              <span>
                <span className="nbbar-t">
                  {m.name}
                  {m.soon && <span className="soon">Soon</span>}
                </span>
                <span className="nbbar-s">{m.tagline}</span>
              </span>
            </Link>
          ))}
          {me?.person?.admin && (
            <Link href="/admin/people" className="nbbar-item" role="menuitem" onClick={() => setOpen(false)}>
              <span className="nbbar-ic">
                <Icon name="people" size={20} />
              </span>
              <span>
                <span className="nbbar-t">People and access</span>
                <span className="nbbar-s">Hub admin</span>
              </span>
            </Link>
          )}
          <Link href="/" className="nbbar-all" onClick={() => setOpen(false)}>
            All apps
          </Link>
        </div>
      )}
    </div>
  );
}

function Bell() {
  const data = useQuery(api.notifications.mine, {});
  const markRead = useMutation(api.notifications.markRead);
  const markAll = useMutation(api.notifications.markAllRead);
  const router = useRouter();
  const { open, setOpen, ref } = usePopover();
  const unread = data?.unread ?? 0;
  return (
    <div className="nbbar-wrap" ref={ref}>
      <button
        type="button"
        className="nbbar-btn"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="badge">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="nbbar-menu bell-menu">
          <div className="bell-head">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button type="button" className="link" onClick={() => void markAll({})}>
                Mark all read
              </button>
            )}
          </div>
          {!data || data.items.length === 0 ? (
            <p className="muted small bell-empty">Nothing yet.</p>
          ) : (
            data.items.map((n) => (
              <button
                key={n._id}
                type="button"
                className={`bell-item${n.readAt ? "" : " unread"}`}
                onClick={() => {
                  if (!n.readAt) void markRead({ id: n._id });
                  setOpen(false);
                  router.push(n.link);
                }}
              >
                <span className="bell-title">{n.title}</span>
                {n.body && <span className="bell-body">{n.body}</span>}
                <span className="bell-time">{timeAgo(n._creationTime)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
