"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useStaffAction, useStaffMutation, useStaffQuery } from "@/lib/viewer";
import { errorMessage, formatDateTime } from "@/lib/cvformat";

type ListResult = FunctionReturnType<typeof api.createve.tasksheet.list>;
type Row = Extract<ListResult, { error: null }>["tasks"][number];

const CONNECT_ERRORS: Record<string, string> = {
  refused: "Asana wasn't connected: access was not allowed.",
  expired: "That connect link expired. Try again.",
  not_set_up: "Connecting Asana isn't set up yet. Ask the Brand lead.",
  token: "Asana didn't accept the connection. Try again; if it keeps failing, check the Asana app's permissions.",
  no_user: "Asana didn't say which account connected. Check that the Asana app allows users:read.",
};
type Sections = Record<string, { gid: string; name: string }[]>;
type Edit = { name?: string; completed?: boolean; dueOn?: string | null; sectionGid?: string };

/** Every Asana task assigned to me, editable. Changes are written straight to Asana. */
export function AsanaSheet() {
  const list = useStaffAction(api.createve.tasksheet.list);
  const update = useStaffAction(api.createve.tasksheet.update);
  const connection = useStaffQuery(api.createve.asanaAuth.status, {});
  const startConnect = useStaffMutation(api.createve.asanaAuth.startConnect);
  const disconnect = useStaffAction(api.createve.asanaAuth.disconnect);
  const [notice, setNotice] = useState<string | null>(null);

  // Back from Asana's consent page: /tasks?asana=connected or ?asana=error&reason=…
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const result = q.get("asana");
    if (!result) return;
    setNotice(
      result === "connected"
        ? "Asana connected."
        : (CONNECT_ERRORS[q.get("reason") ?? ""] ?? "Asana couldn't be connected. Try again."),
    );
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, []);

  async function connect() {
    try {
      window.location.assign(await startConnect());
    } catch (e) {
      setNotice(errorMessage(e));
    }
  }

  const [includeDone, setIncludeDone] = useState(false);
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "off" }
    | { kind: "connect" }
    | { kind: "error"; message: string }
    | { kind: "ready"; tasks: Row[]; sections: Sections; at: number }
  >({ kind: "loading" });
  const [saving, setSaving] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ gid: string; message: string } | null>(null);

  const load = useCallback(async () => {
    setState((s) => (s.kind === "ready" ? s : { kind: "loading" }));
    try {
      const res = await list({ includeDone });
      if (!res.enabled) setState({ kind: "off" });
      else if ("needsConnect" in res) setState({ kind: "connect" });
      else if (res.error !== null) setState({ kind: "error", message: res.error });
      else setState({ kind: "ready", tasks: res.tasks, sections: res.sections, at: Date.now() });
    } catch (e) {
      setState({ kind: "error", message: errorMessage(e) });
    }
  }, [list, includeDone]);

  useEffect(() => {
    void load();
  }, [load, connection?.connected]);

  async function save(row: Row, edit: Edit) {
    setSaving(row.gid);
    setRowError(null);
    // Show the change straight away; Asana's answer replaces it, or the row goes back on error.
    const optimistic: Row = {
      ...row,
      ...(edit.name !== undefined ? { name: edit.name } : {}),
      ...(edit.completed !== undefined ? { completed: edit.completed } : {}),
      ...(edit.dueOn !== undefined ? { dueOn: edit.dueOn } : {}),
      ...(edit.sectionGid !== undefined ? { sectionGid: edit.sectionGid } : {}),
    };
    const put = (next: Row) =>
      setState((s) => (s.kind === "ready" ? { ...s, tasks: s.tasks.map((t) => (t.gid === row.gid ? next : t)) } : s));
    put(optimistic);
    try {
      put(await update({ gid: row.gid, ...edit }));
    } catch (e) {
      put(row);
      setRowError({ gid: row.gid, message: errorMessage(e) });
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="card" id="asana">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h1 style={{ margin: 0 }}>My Asana tasks</h1>
        <div className="row" style={{ gap: 12 }}>
          <label className="small row" style={{ gap: 6, margin: 0 }}>
            <input
              type="checkbox"
              checked={includeDone}
              onChange={(e) => setIncludeDone(e.target.checked)}
              style={{ width: "auto" }}
            />
            Show done (last 14 days)
          </label>
          <button className="secondary small" onClick={() => void load()} disabled={state.kind === "loading"}>
            Refresh
          </button>
        </div>
      </div>
      <p className="small muted">
        All your Asana tasks, in every project. Edits here are saved to Asana. Tasks that came from a CreateVE request
        are marked, and the request follows.
      </p>

      {notice && <p className="small chip">{notice}</p>}
      {connection?.oauth && connection.connected && (
        <p className="small muted">
          Connected as {connection.asanaName ?? connection.asanaEmail ?? "your Asana account"}.{" "}
          <button type="button" className="link" onClick={() => void disconnect().then(() => setNotice("Asana disconnected."))}>
            Disconnect
          </button>
        </p>
      )}
      {state.kind === "connect" && (
        <div>
          <p className="muted">Connect your Asana account to see and edit your tasks here. CreateVE works in Asana as you.</p>
          <button onClick={() => void connect()}>Connect Asana</button>
        </div>
      )}
      {state.kind === "loading" && <p className="muted">Loading your Asana tasks…</p>}
      {state.kind === "off" && (
        <p className="muted">
          Connecting Asana isn&apos;t set up yet. Once the Asana app&apos;s details are added in Convex
          (ASANA_CLIENT_ID and ASANA_CLIENT_SECRET), a &ldquo;Connect Asana&rdquo; button shows here.
        </p>
      )}
      {state.kind === "error" && <p className="chip red">{state.message}</p>}
      {state.kind === "ready" &&
        (state.tasks.length === 0 ? (
          <p className="muted">No Asana tasks assigned to you{includeDone ? "" : " that are still open"}.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="sheet">
              <thead>
                <tr>
                  <th style={{ width: 48 }}>Done</th>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Column</th>
                  <th>Due</th>
                </tr>
              </thead>
              <tbody>
                {state.tasks.map((t) => (
                  <SheetRow
                    key={t.gid}
                    row={t}
                    sections={t.projectGid ? state.sections[t.projectGid] : undefined}
                    busy={saving === t.gid}
                    error={rowError?.gid === t.gid ? rowError.message : null}
                    onSave={(edit) => void save(t, edit)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ))}
      {state.kind === "ready" && (
        <p className="small muted" style={{ marginTop: 8 }}>
          {state.tasks.length} task{state.tasks.length === 1 ? "" : "s"} · read from Asana {formatDateTime(state.at)}
        </p>
      )}
    </section>
  );
}

function SheetRow({
  row,
  sections,
  busy,
  error,
  onSave,
}: {
  row: Row;
  sections?: { gid: string; name: string }[];
  busy: boolean;
  error: string | null;
  onSave: (edit: Edit) => void;
}) {
  const [name, setName] = useState(row.name);
  useEffect(() => setName(row.name), [row.name]);
  const [due, setDue] = useState(row.dueOn ?? "");
  useEffect(() => setDue(row.dueOn ?? ""), [row.dueOn]);

  return (
    <>
      <tr className={row.completed ? "done" : ""} aria-busy={busy}>
        <td>
          <input
            type="checkbox"
            aria-label={`Mark "${row.name}" done`}
            checked={row.completed}
            disabled={busy}
            onChange={(e) => onSave({ completed: e.target.checked })}
            style={{ width: "auto" }}
          />
        </td>
        <td style={{ minWidth: 220 }}>
          <input
            aria-label="Task name"
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name.trim() && name.trim() !== row.name) onSave({ name: name.trim() });
              else setName(row.name);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setName(row.name);
                e.currentTarget.blur();
              }
            }}
          />
          <div className="small row" style={{ gap: 10, marginTop: 4 }}>
            {row.url && (
              <a href={row.url} target="_blank" rel="noreferrer">
                Open in Asana
              </a>
            )}
            {row.request && (
              <Link href={`/createve/requests/${row.request.id}`} className="chip ok">
                CreateVE request
              </Link>
            )}
            {busy && <span className="muted">Saving…</span>}
          </div>
        </td>
        <td className="small">
          {row.projectName ?? <span className="muted">My tasks only</span>}
          {row.otherProjects.length > 0 && <div className="muted">also in {row.otherProjects.join(", ")}</div>}
        </td>
        <td style={{ minWidth: 150 }}>
          {sections && sections.length > 0 ? (
            <select
              aria-label="Column"
              value={row.sectionGid ?? ""}
              disabled={busy}
              onChange={(e) => e.target.value && onSave({ sectionGid: e.target.value })}
            >
              {!row.sectionGid && <option value="">—</option>}
              {sections.map((s) => (
                <option key={s.gid} value={s.gid}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="small muted">{row.sectionName ?? "—"}</span>
          )}
        </td>
        <td style={{ minWidth: 150 }}>
          <input
            type="date"
            aria-label="Due date"
            value={due}
            disabled={busy}
            onChange={(e) => setDue(e.target.value)}
            onBlur={() => {
              // Saved on leaving the field, so a half-typed date is never sent.
              if (due === (row.dueOn ?? "")) return;
              if (due === "" || /^\d{4}-\d{2}-\d{2}$/.test(due)) onSave({ dueOn: due || null });
              else setDue(row.dueOn ?? "");
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </td>
      </tr>
      {error && (
        <tr>
          <td />
          <td colSpan={4}>
            <span className="chip red">{error}</span>
          </td>
        </tr>
      )}
    </>
  );
}
