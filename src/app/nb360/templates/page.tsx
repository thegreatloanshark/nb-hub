"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Empty, Pill } from "@/components/nb360/ui";
import { errorMessage } from "@/lib/format";

type Audience = "vh" | "internal" | "leadership";
type Draft = { id?: Id<"emailTemplates">; key: string; name: string; subject: string; bodyHtml: string; audience: Audience };
const BLANK: Draft = { key: "", name: "", subject: "", bodyHtml: "<p>Hi {{vhName}},</p>\n<p></p>", audience: "vh" };

export default function TemplatesPage() {
  const me = useQuery(api.nb360.me, {});
  const canEdit = Boolean(me?.can.editTemplates);
  const canApprove = Boolean(me?.can.approveTemplates);
  const rows = useQuery(api.emails.listTemplates, me?.can.seeEmails ? {} : "skip");
  const save = useMutation(api.emails.saveTemplate);
  const ask = useMutation(api.emails.requestApproval);
  const decide = useMutation(api.emails.decideTemplate);
  const retire = useMutation(api.emails.retireTemplate);
  const seed = useMutation(api.emails.seedTemplates);
  const [selected, setSelected] = useState<Id<"emailTemplates"> | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [note, setNote] = useState("");
  const [confirmRetire, setConfirmRetire] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");

  const current = rows?.find((t) => t._id === selected);
  useEffect(() => {
    if (selected === "new") setDraft(BLANK);
    else if (current) {
      setDraft({ id: current._id, key: current.key, name: current.name, subject: current.subject, bodyHtml: current.bodyHtml, audience: current.audience });
    }
    setErr("");
    setSaved("");
    setNote("");
    setConfirmRetire(false);
    // Only reset the form when the selection changes, not on every live update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, current?._id]);

  const preview = useQuery(api.emails.preview, selected ? { subject: draft.subject, bodyHtml: draft.bodyHtml } : "skip");
  const dirty =
    selected === "new" ||
    Boolean(
      current &&
        (current.subject !== draft.subject ||
          current.bodyHtml !== draft.bodyHtml ||
          current.name !== draft.name ||
          current.key !== draft.key ||
          current.audience !== draft.audience),
    );

  async function run<T>(fn: () => Promise<T>, ok: string): Promise<T | undefined> {
    setErr("");
    setSaved("");
    try {
      const r = await fn();
      setSaved(ok);
      return r;
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Email templates</h1>
          <p className="muted">
            Branding writes them; leadership approves. Emails only go out from approved templates. Editing an approved template
            sends it back for approval.
          </p>
        </div>
        {canEdit && (
          <div className="row">
            <button className="secondary" onClick={() => run(() => seed({}), "Starter templates added as drafts.")}>
              Add starter templates
            </button>
            <button onClick={() => setSelected("new")}>New template</button>
          </div>
        )}
      </div>
      {!selected && err && <p className="error">{err}</p>}
      {!selected && saved && <p className="success">{saved}</p>}

      <div className="split tpl-split">
        <ul className="tpl-list card">
          {rows === undefined ? (
            <li className="muted">Loading…</li>
          ) : rows.length === 0 ? (
            <li className="muted">No templates yet. Use “Add starter templates”.</li>
          ) : (
            rows.map((t) => (
              <li key={t._id}>
                <button type="button" className={selected === t._id ? "tpl-row on" : "tpl-row"} onClick={() => setSelected(t._id)}>
                  <span>
                    <strong>{t.name}</strong>
                    <span className="muted small mono"> {t.key}</span>
                  </span>
                  <span className="pills">
                    {t.status === "approved" && <Pill tone="ok">Approved</Pill>}
                    {t.status === "retired" && <Pill tone="plain">Retired</Pill>}
                    {t.status === "draft" && t.approval?.status === "pending" && <Pill tone="wait">Awaiting approval</Pill>}
                    {t.status === "draft" && t.approval?.status !== "pending" && <Pill tone="plain">Draft</Pill>}
                    {t.waiting > 0 && <Pill tone="bad">{t.waiting} waiting</Pill>}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>

        {selected ? (
          <div className="card form">
            {err && <p className="error">{err}</p>}
            {saved && <p className="success">{saved}</p>}
            {current?.approval && current.approval.status !== "pending" && current.approval.note && current.status === "draft" && (
              <p className="hint">
                Last decision: {current.approval.status}. “{current.approval.note}”
              </p>
            )}
            <div className="grid2">
              <label className="field">
                <span>Name</span>
                <input value={draft.name} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label className="field">
                <span>Key</span>
                <input value={draft.key} disabled={!canEdit} className="mono" onChange={(e) => setDraft({ ...draft, key: e.target.value })} />
              </label>
              <label className="field">
                <span>Audience</span>
                <select value={draft.audience} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, audience: e.target.value as Audience })}>
                  <option value="vh">VH</option>
                  <option value="internal">Internal</option>
                  <option value="leadership">Leadership</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Subject</span>
              <input value={draft.subject} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
            </label>
            <label className="field">
              <span>Body (HTML, use {"{{field}}"} for values)</span>
              <textarea rows={10} className="mono" value={draft.bodyHtml} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, bodyHtml: e.target.value })} />
            </label>
            {current && current.fields.length > 0 && (
              <p className="muted small">
                Fields:{" "}
                {current.fields.map((f) => (
                  <code key={f}>{`{{${f}}} `}</code>
                ))}
              </p>
            )}

            <div className="row">
              {canEdit && (
                <button
                  disabled={!dirty}
                  onClick={async () => {
                    const id = await run(() => save(draft), "Saved as draft.");
                    if (id) setSelected(id);
                  }}
                >
                  Save draft
                </button>
              )}
              {canEdit && current?.status === "draft" && current.approval?.status !== "pending" && (
                <button className="secondary" disabled={dirty} onClick={() => run(() => ask({ id: current._id }), "Sent for approval.")}>
                  Send for approval
                </button>
              )}
              {canEdit && current && current.status !== "retired" && !confirmRetire && (
                <button className="secondary" onClick={() => setConfirmRetire(true)}>
                  Retire
                </button>
              )}
              {confirmRetire && current && (
                <>
                  <span className="small">Emails using it will stop.</span>
                  <button className="secondary danger" onClick={() => run(() => retire({ id: current._id }), "Retired.")}>
                    Yes, retire
                  </button>
                  <button className="secondary" onClick={() => setConfirmRetire(false)}>
                    Keep
                  </button>
                </>
              )}
            </div>
            {canApprove && current?.approval?.status === "pending" && (
              <div className="card approve-box">
                <strong>Waiting for your approval</strong>
                <input placeholder="Note (needed to ask for changes)" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="row">
                  <button onClick={() => run(() => decide({ id: current._id, decision: "approved", note }), "Approved.")}>Approve</button>
                  <button className="secondary" onClick={() => run(() => decide({ id: current._id, decision: "changes", note }), "Sent back for changes.")}>
                    Ask for changes
                  </button>
                </div>
              </div>
            )}

            <h3>Preview (sample values)</h3>
            {preview && (
              <div className="preview">
                <div className="preview-subject">{preview.subject}</div>
                <iframe title="Email preview" sandbox="" srcDoc={preview.html} />
              </div>
            )}
          </div>
        ) : (
          <Empty>Pick a template to read or edit it.</Empty>
        )}
      </div>
    </main>
  );
}
