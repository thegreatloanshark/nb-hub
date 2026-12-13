"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@convex/_generated/api";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";
import type { Id } from "@convex/_generated/dataModel";
import { CAPTION_LIMIT, PLATFORMS, PLATFORM_LABEL, type Platform } from "@convex/createve/lib/socials";
import { TYPE_LABEL } from "@convex/createve/lib/workflow";
import { errorMessage, formatDate, fromDateInput, toDateInput } from "@/lib/cvformat";

type Overview = NonNullable<NonNullable<ReturnType<typeof useOverview>>>;
type Ready = Overview["ready"][number];
type Post = Overview["drafts"][number];

function useOverview() {
  return useStaffQuery(api.createve.socials.overview);
}

export default function SocialsPage() {
  return (
    <Suspense fallback={<main className="page muted">Loading…</main>}>
      <Socials />
    </Suspense>
  );
}

function Socials() {
  const data = useOverview();
  const preselect = useSearchParams().get("request");
  const [openFor, setOpenFor] = useState<string | null>(preselect);
  const [logging, setLogging] = useState(false);

  if (data === undefined) return <main className="page muted">Loading…</main>;
  if (data === null) {
    return (
      <main className="page narrow">
        <div className="card">
          <h1>Socials</h1>
          <p>Socials is open to the Brand team only (the Brand lead, Video and Graphics).</p>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Socials</h1>
        <span className="muted small">
          Post on the platform yourself, then record the live link here.
          {!data.canPublish && " The Brand lead publishes your drafts."}
        </span>
      </div>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Log a post</h2>
          {!logging && (
            <button className="secondary" onClick={() => setLogging(true)}>
              New post…
            </button>
          )}
        </div>
        <p className="small muted">
          For a post that didn&apos;t start from the list below: draft it, or record one that is already live.
        </p>
        {logging && <NewPostForm data={data} onDone={() => setLogging(false)} />}
      </section>

      <section className="card">
        <h2>Ready to post</h2>
        <p className="small muted">Requests the Brand lead has shared widely.</p>
        {data.ready.length === 0 ? (
          <p className="muted">Nothing shared widely yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Request</th>
                <th>File</th>
                <th>Already on</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.ready.map((r) => (
                <ReadyRow key={r._id} r={r} open={openFor === r._id} onToggle={(o) => setOpenFor(o ? r._id : null)} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Drafts</h2>
        {data.drafts.length === 0 ? (
          <p className="muted">No drafts.</p>
        ) : (
          data.drafts.map((p) => <DraftCard key={p._id} post={p} canPublish={data.canPublish} />)
        )}
      </section>

      <section className="card">
        <h2>Published</h2>
        {data.published.length === 0 ? (
          <p className="muted">Nothing published yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Platform</th>
                <th>Post</th>
                <th>From request</th>
                <th>Posted by</th>
              </tr>
            </thead>
            <tbody>
              {data.published.map((p) => (
                <tr key={p._id}>
                  <td>{formatDate(p.publishedAt)}</td>
                  <td>{PLATFORM_LABEL[p.platform]}</td>
                  <td>
                    <a href={p.postUrl} target="_blank" rel="noreferrer">
                      {p.title}
                    </a>
                  </td>
                  <td>
                    {p.requestId ? (
                      <Link href={`/createve/requests/${p.requestId}`}>{p.requestTitle}</Link>
                    ) : p.creativeLink ? (
                      <a href={p.creativeLink} target="_blank" rel="noreferrer">
                        Creative
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{p.postedByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function ReadyRow({ r, open, onToggle }: { r: Ready; open: boolean; onToggle: (open: boolean) => void }) {
  return (
    <>
      <tr>
        <td>
          <Link href={`/createve/requests/${r._id}`}>{r.title}</Link>
          <div>
            <span className="chip red">{TYPE_LABEL[r.type]}</span>
          </div>
        </td>
        <td>
          {r.latestAsset ? (
            <a href={r.latestAsset.driveLink} target="_blank" rel="noreferrer">
              v{r.latestAsset.version} in Drive
            </a>
          ) : (
            "—"
          )}
        </td>
        <td>
          {r.platformsUsed.length === 0
            ? "—"
            : r.platformsUsed.map((p) => (
                <span key={p} className="chip">
                  {PLATFORM_LABEL[p]}
                </span>
              ))}
        </td>
        <td>
          {!open && (
            <button className="secondary" onClick={() => onToggle(true)}>
              Share on socials
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4}>
            <ShareForm r={r} onDone={() => onToggle(false)} />
          </td>
        </tr>
      )}
    </>
  );
}

function ShareForm({ r, onDone }: { r: Ready; onDone: () => void }) {
  const createDrafts = useStaffMutation(api.createve.socials.createDrafts);
  const [platforms, setPlatforms] = useState<Platform[]>(
    (r.suggested as Platform[]).filter((p) => !r.platformsUsed.includes(p)),
  );
  const [caption, setCaption] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const limit = Math.min(...(platforms.length ? platforms : PLATFORMS).map((p) => CAPTION_LIMIT[p]));

  return (
    <form
      className="card"
      style={{ background: "#fafafa", margin: "4px 0 8px" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await createDrafts({
            requestId: r._id,
            platforms,
            caption,
            scheduledFor: date ? fromDateInput(date) : undefined,
          });
          onDone();
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Share “{r.title}” on socials</h3>
      <label>Platforms (one draft each)</label>
      <div className="choices" role="group">
        {PLATFORMS.map((p) => (
          <button
            type="button"
            key={p}
            className="choice"
            aria-pressed={platforms.includes(p)}
            onClick={() => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))}
          >
            {PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>
      <p className="hint">Pre-ticked from the request type. Each draft uses the latest file version.</p>
      <label htmlFor={`caption-${r._id}`}>Caption</label>
      <textarea
        id={`caption-${r._id}`}
        value={caption}
        maxLength={limit}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Post text. You can adjust it per platform after drafting."
      />
      <p className="hint">
        {caption.length} / {limit} characters
      </p>
      <label htmlFor={`date-${r._id}`}>Planned date (optional)</label>
      <input
        id={`date-${r._id}`}
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        style={{ width: "auto" }}
      />
      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" disabled={busy || platforms.length === 0}>
          Create {platforms.length === 1 ? "draft" : `${platforms.length} drafts`}
        </button>
        <button type="button" className="secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DraftCard({ post, canPublish }: { post: Post; canPublish: boolean }) {
  const updateDraft = useStaffMutation(api.createve.socials.updateDraft);
  const deleteDraft = useStaffMutation(api.createve.socials.deleteDraft);
  const publish = useStaffMutation(api.createve.socials.publish);
  const [caption, setCaption] = useState(post.caption);
  const [date, setDate] = useState(toDateInput(post.scheduledFor));
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = caption !== post.caption || date !== toDateInput(post.scheduledFor);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ background: "#fafafa" }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <span className="chip red">{PLATFORM_LABEL[post.platform]}</span>
          {post.requestId ? (
            <Link href={`/createve/requests/${post.requestId}`}>{post.requestTitle}</Link>
          ) : post.graphicId ? (
            <Link href={`/createve/create/studio?graphic=${post.graphicId}`}>{post.title ?? "Create Engine graphic"}</Link>
          ) : (
            <span className="muted">Not from a request</span>
          )}
        </div>
        <span className="small muted">
          Drafted by {post.createdByName}
          {post.creativeLink && (
            <>
              {" · "}
              <a href={post.creativeLink} target="_blank" rel="noreferrer">
                creative
              </a>
            </>
          )}
          {post.asset && (
            <>
              {" · "}
              <a href={post.asset.driveLink} target="_blank" rel="noreferrer">
                file v{post.asset.version}
              </a>
            </>
          )}
        </span>
      </div>

      {post.canEdit ? (
        <>
          <label htmlFor={`c-${post._id}`}>Caption</label>
          <textarea
            id={`c-${post._id}`}
            value={caption}
            maxLength={CAPTION_LIMIT[post.platform]}
            onChange={(e) => setCaption(e.target.value)}
          />
          <p className="hint">
            {caption.length} / {CAPTION_LIMIT[post.platform]} characters
          </p>
          <div className="row">
            <label htmlFor={`d-${post._id}`} style={{ margin: 0 }}>
              Planned date
            </label>
            <input
              id={`d-${post._id}`}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{ width: "auto" }}
            />
            <button
              className="secondary"
              disabled={busy || !dirty}
              onClick={() =>
                run(() => updateDraft({ id: post._id, caption, scheduledFor: date ? fromDateInput(date) : undefined }))
              }
            >
              Save
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (confirm("Delete this draft?")) void run(() => deleteDraft({ id: post._id }));
              }}
            >
              Delete
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={{ whiteSpace: "pre-wrap" }}>{post.caption || <span className="muted">No caption</span>}</p>
          <p className="small muted">Planned: {post.scheduledFor ? formatDate(post.scheduledFor) : "no date"}</p>
        </>
      )}

      {canPublish &&
        (publishing ? (
          <form
            style={{ marginTop: 12 }}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const when = String(f.get("publishedAt") ?? "");
              await run(async () => {
                if (dirty) {
                  await updateDraft({ id: post._id, caption, scheduledFor: date ? fromDateInput(date) : undefined });
                }
                await publish({
                  id: post._id,
                  postUrl: String(f.get("postUrl") ?? ""),
                  title: String(f.get("title") ?? "") || undefined,
                  thumbnailUrl: String(f.get("thumbnailUrl") ?? "") || undefined,
                  publishedAt: when ? new Date(`${when}T12:00:00+05:30`).getTime() : undefined,
                });
              });
            }}
          >
            <label htmlFor={`u-${post._id}`}>Link to the live {PLATFORM_LABEL[post.platform]} post</label>
            <input id={`u-${post._id}`} name="postUrl" required placeholder="https://…" />
            <label htmlFor={`t-${post._id}`}>Title shown in NB 360 (optional)</label>
            <input id={`t-${post._id}`} name="title" maxLength={200} placeholder={post.requestTitle ?? ""} />
            <label htmlFor={`th-${post._id}`}>Preview image link (optional)</label>
            <input id={`th-${post._id}`} name="thumbnailUrl" placeholder="https://…" />
            <label htmlFor={`p-${post._id}`}>Published on (defaults to now)</label>
            <input id={`p-${post._id}`} name="publishedAt" type="date" style={{ width: "auto" }} />
            <div className="row" style={{ marginTop: 12 }}>
              <button type="submit" disabled={busy}>
                Record as published
              </button>
              <button type="button" className="secondary" onClick={() => setPublishing(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div style={{ marginTop: 12 }}>
            <button onClick={() => setPublishing(true)}>Mark published…</button>
          </div>
        ))}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function NewPostForm({ data, onDone }: { data: Overview; onDone: () => void }) {
  const createDrafts = useStaffMutation(api.createve.socials.createDrafts);
  const logPublished = useStaffMutation(api.createve.socials.logPublished);
  const [live, setLive] = useState(data.canPublish);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [requestId, setRequestId] = useState("");
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Drafts come from requests shared widely; a live post can also come from one delivered to its requester.
  const linkable = data.linkable.filter((r) => live || r.stage === "shared");
  const limit = Math.min(...(platforms.length ? platforms : PLATFORMS).map((p) => CAPTION_LIMIT[p]));

  function toggle(p: Platform) {
    setPlatforms((cur) => (live ? [p] : cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  }

  return (
    <form
      className="card"
      style={{ background: "#fafafa", marginTop: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const creativeLink = String(f.get("creativeLink") ?? "").trim() || undefined;
        const rid = (requestId || undefined) as Id<"creativeRequests"> | undefined;
        setBusy(true);
        setError(null);
        try {
          if (live) {
            const when = String(f.get("publishedAt") ?? "");
            await logPublished({
              platform: platforms[0],
              requestId: rid,
              creativeLink,
              caption,
              postUrl: String(f.get("postUrl") ?? ""),
              title: String(f.get("title") ?? "") || undefined,
              publishedAt: when ? new Date(`${when}T12:00:00+05:30`).getTime() : undefined,
            });
          } else {
            const date = String(f.get("scheduledFor") ?? "");
            await createDrafts({
              requestId: rid,
              creativeLink: rid ? undefined : creativeLink,
              platforms,
              caption,
              scheduledFor: date ? fromDateInput(date) : undefined,
            });
          }
          onDone();
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {data.canPublish && (
        <div className="choices" role="group" aria-label="Kind of post">
          <button
            type="button"
            className="choice"
            aria-pressed={live}
            onClick={() => {
              setLive(true);
              setPlatforms((cur) => cur.slice(0, 1));
            }}
          >
            Already live
          </button>
          <button type="button" className="choice" aria-pressed={!live} onClick={() => setLive(false)}>
            Draft
          </button>
        </div>
      )}

      <label>{live ? "Platform" : "Platforms (one draft each)"}</label>
      <div className="choices" role="group">
        {PLATFORMS.map((p) => (
          <button type="button" key={p} className="choice" aria-pressed={platforms.includes(p)} onClick={() => toggle(p)}>
            {PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>

      <label htmlFor="np-request">From request (optional)</label>
      <select id="np-request" value={requestId} onChange={(e) => setRequestId(e.target.value)}>
        <option value="">Not from a request</option>
        {linkable.map((r) => (
          <option key={r._id} value={r._id}>
            {r.title} ({TYPE_LABEL[r.type]})
          </option>
        ))}
      </select>

      {!requestId && (
        <>
          <label htmlFor="np-creative">Link to the creative (optional)</label>
          <input id="np-creative" name="creativeLink" placeholder="https://drive.google.com/…" />
          <p className="hint">The image, video or PDF, usually its Google Drive link.</p>
        </>
      )}

      <label htmlFor="np-caption">Caption</label>
      <textarea id="np-caption" value={caption} maxLength={limit} onChange={(e) => setCaption(e.target.value)} />
      <p className="hint">
        {caption.length} / {limit} characters
      </p>

      {live ? (
        <>
          <label htmlFor="np-url">Link to the live post</label>
          <input id="np-url" name="postUrl" required placeholder="https://…" />
          <label htmlFor="np-title">Title shown in NB 360 (optional)</label>
          <input id="np-title" name="title" maxLength={200} />
          <label htmlFor="np-when">Published on (defaults to now)</label>
          <input id="np-when" name="publishedAt" type="date" style={{ width: "auto" }} />
        </>
      ) : (
        <>
          <label htmlFor="np-date">Planned date (optional)</label>
          <input id="np-date" name="scheduledFor" type="date" style={{ width: "auto" }} />
        </>
      )}

      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" disabled={busy || platforms.length === 0}>
          {live ? "Log as published" : platforms.length > 1 ? `Create ${platforms.length} drafts` : "Create draft"}
        </button>
        <button type="button" className="secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
