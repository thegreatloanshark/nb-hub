"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { MAX_ATTACHMENTS, checkAttachment, mergeFormats } from "@convex/createve/lib/createChat";
import type { PromptPack } from "@convex/createve/lib/imagePrompt";
import { errorMessage } from "@/lib/cvformat";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";

// The Create Engine as a chat, for the Brand team (the "Prompts" tab): ask anything, and ask for an
// image to get an image prompt in the brand charter. CreateVE doesn't make images; the prompt runs
// in ChatGPT, Gemini or any image tool. Each prompt comes as "New thread" (brand set-up and brief
// together), "Same thread" (the brief alone, for a thread that already has the set-up) and the
// set-up on its own, plus one-line follow-ups. Cloudflare Workers AI answers (Llama 3.3 70B).
// People can attach, paste or drop images and documents (every format Cloudflare's Markdown
// conversion reads, plus plain text); Cloudflare reads them for the AI. Old studio links
// (?graphic=, ?template=, ?format=) are sent on to the studio.

const SUGGESTIONS = [
  "Write an image prompt for a square post announcing a new partner bank live in Pune, for Loan Partners",
  "Write 3 LinkedIn captions on balance transfer for borrowers",
  "Image prompt: a story visual of a family getting the keys to their new home",
  "Give me 5 campaign ideas for home loan season",
];

type Pending = {
  key: string;
  name: string;
  kind: "image" | "document";
  mimeType: string;
  size: number;
  preview: string | null;
  storageId: Id<"_storage"> | null;
  state: "uploading" | "ready" | "failed";
};

type MsgFile = { name: string; kind: "image" | "document"; mimeType: string; size: number; url: string | null; unreadable: string | null };

function sizeLabel(n: number): string {
  return n < 1_000_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(1)} MB`;
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toUpperCase().slice(0, 5) : "FILE";
}

type Msg = {
  _id: Id<"createMessages">;
  role: "user" | "assistant";
  text: string;
  status: "pending" | "done" | "error";
  prompt: PromptPack | null;
  pictureUrl: string | null;
  attachments: MsgFile[];
};

export default function ChatPage() {
  const router = useRouter();
  const list = useStaffQuery(api.createve.chat.chats);
  const status = useStaffQuery(api.createve.create.status);
  const [chatId, setChatId] = useState<Id<"createChats"> | null>(null);
  const thread = useStaffQuery(api.createve.chat.messages, chatId ? { chatId } : "skip");
  const send = useStaffMutation(api.createve.chat.send);
  const retry = useStaffMutation(api.createve.chat.retry);
  const rename = useStaffMutation(api.createve.chat.rename);
  const remove = useStaffMutation(api.createve.chat.remove);
  const uploadUrl = useStaffMutation(api.createve.chat.uploadUrl);
  const fmt = useStaffQuery(api.createve.chat.formats);
  const [files, setFiles] = useState<Pending[]>([]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const uploading = files.some((f) => f.state === "uploading");

  /** Checks and uploads files as soon as they are added (picked, pasted or dropped). */
  function addFiles(list: FileList | File[]) {
    const formats = fmt?.formats ?? mergeFormats();
    const incoming = Array.from(list);
    const room = MAX_ATTACHMENTS - files.length;
    if (incoming.length > room) setError(`Attach up to ${MAX_ATTACHMENTS} files at a time.`);
    else setError("");
    for (const file of incoming.slice(0, Math.max(0, room))) {
      // Pasted screenshots arrive as "image.png"; give them a clearer name.
      const name = file.name && file.name !== "image.png" ? file.name : `pasted-image-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.png`;
      const checked = checkAttachment({ name, mimeType: file.type, size: file.size }, formats);
      if (!checked.ok) {
        setError(checked.error);
        continue;
      }
      const key = `${name}-${file.size}-${Math.random()}`;
      const preview = checked.kind === "image" ? URL.createObjectURL(file) : null;
      setFiles((xs) => [...xs, { key, name, kind: checked.kind, mimeType: checked.mimeType, size: file.size, preview, storageId: null, state: "uploading" }]);
      void (async () => {
        try {
          const target = await uploadUrl();
          const res = await fetch(target, { method: "POST", headers: { "Content-Type": checked.mimeType }, body: file });
          if (!res.ok) throw new Error();
          const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
          setFiles((xs) => xs.map((x) => (x.key === key ? { ...x, storageId, state: "ready" } : x)));
        } catch {
          setFiles((xs) => xs.map((x) => (x.key === key ? { ...x, state: "failed" } : x)));
        }
      })();
    }
  }

  function dropFile(key: string) {
    setFiles((xs) => {
      const f = xs.find((x) => x.key === key);
      if (f?.preview) URL.revokeObjectURL(f.preview);
      return xs.filter((x) => x.key !== key);
    });
  }

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [showChats, setShowChats] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // ?chat=<id> opens a chat; old studio links go on to the studio.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("graphic") || q.has("template") || q.has("format") || q.has("style") || q.has("audience")) {
      router.replace(`/createve/create/studio?${q.toString()}`);
      return;
    }
    const c = q.get("chat");
    if (c) setChatId(c as Id<"createChats">);
  }, [router]);

  function open(id: Id<"createChats"> | null) {
    setChatId(id);
    setError("");
    setShowChats(false);
    window.history.replaceState(null, "", id ? `/createve/create?chat=${id}` : "/createve/create");
    if (!id) requestAnimationFrame(() => box.current?.focus());
  }

  const messages = (thread?.messages ?? []) as Msg[];
  const waiting = messages.some((m) => m.status === "pending");
  const last = messages[messages.length - 1];
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, last?.status]);

  async function submit(text = draft) {
    const body = text.trim();
    const ready = files.filter((f) => f.state === "ready" && f.storageId);
    if ((!body && !ready.length) || sending || waiting || uploading) return;
    setSending(true);
    setError("");
    try {
      const id = await send({
        chatId: chatId ?? undefined,
        text: body,
        attachments: ready.map((f) => ({ storageId: f.storageId!, name: f.name, mimeType: f.mimeType, size: f.size })),
      });
      setDraft("");
      for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview);
      setFiles([]);
      if (id !== chatId) open(id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
      requestAnimationFrame(() => box.current?.focus());
    }
  }

  // Grow the box with what's typed, up to a limit.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [draft]);

  if (status && !status.allowed) {
    return (
      <main className="page narrow">
        <div className="card">
          <h1>Create Engine</h1>
          <p>The Create Engine is for the Brand team. To ask for a creative, raise a request in NB 360.</p>
        </div>
      </main>
    );
  }

  const enabled = list?.enabled !== false;
  const current = list?.chats.find((c) => c._id === chatId);

  return (
    <div className="chat-app">
      <aside className={`chat-side${showChats ? " open" : ""}`}>
        <button className="chat-new" onClick={() => open(null)}>
          <span aria-hidden="true">＋</span> New chat
        </button>
        <nav className="chat-list" aria-label="Your chats">
          {list?.chats.length === 0 && <p className="small muted">Your chats show here.</p>}
          {list?.chats.map((c) => (
            <button key={c._id} className={c._id === chatId ? "active" : ""} onClick={() => open(c._id)} title={c.title}>
              {c.title}
            </button>
          ))}
        </nav>
        <div className="chat-side-links small">
          <Link href="/createve/create/studio">Studio</Link>
          <Link href="/createve/library">Library</Link>
          <Link href="/createve/create/templates">Templates</Link>
        </div>
      </aside>
      {showChats && <div className="chat-scrim" onClick={() => setShowChats(false)} />}

      <section
        className={`chat-main${dragging ? " dragging" : ""}`}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          if (enabled) addFiles(e.dataTransfer.files);
        }}
      >
        {dragging && <div className="chat-drop">Drop files to attach: images and documents</div>}
        <header className="chat-head">
          <button className="chat-toggle" aria-label="Show chats" onClick={() => setShowChats(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <strong className="chat-title">{current?.title ?? thread?.title ?? "Create Engine"}</strong>
          {chatId && (
            <span className="chat-head-actions">
              <button
                className="link small"
                onClick={async () => {
                  const t = window.prompt("Rename this chat", current?.title ?? "");
                  if (t?.trim()) await rename({ chatId, title: t }).catch((e) => setError(errorMessage(e)));
                }}
              >
                Rename
              </button>
              <button
                className="link small"
                onClick={async () => {
                  if (!window.confirm("Delete this chat? Images saved to the library stay there.")) return;
                  await remove({ chatId }).then(() => open(null), (e) => setError(errorMessage(e)));
                }}
              >
                Delete
              </button>
            </span>
          )}
        </header>

        <div className="chat-scroll">
          {!chatId ? (
            <div className="chat-empty">
              <span className="kicker">NoBroker Loans · Create Engine</span>
              <h1>What shall we make today?</h1>
              <p className="muted">
                Ask anything: captions, campaign ideas, scripts, feedback. Ask for an image and you get a prompt written in
                the brand charter, ready for ChatGPT, Gemini or any image tool.
              </p>
              <div className="chat-suggest">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => submit(s)} disabled={!enabled || sending}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : thread === undefined ? (
            <p className="muted chat-empty">Loading…</p>
          ) : (
            <div className="chat-thread">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m._id} className="msg user">
                    {m.attachments.length > 0 && <SentFiles files={m.attachments} />}
                    {m.text && <div className="bubble">{m.text}</div>}
                  </div>
                ) : (
                  <div key={m._id} className="msg ai">
                    <span className="ai-mark" aria-hidden="true">
                      VE
                    </span>
                    <div className="ai-body">
                      {m.status === "pending" ? (
                        <div className="typing" aria-label="Thinking">
                          <span />
                          <span />
                          <span />
                        </div>
                      ) : m.status === "error" ? (
                        <div>
                          <p className="error">{m.text}</p>
                          <button className="secondary small" onClick={() => retry({ messageId: m._id }).catch((e) => setError(errorMessage(e)))}>
                            Try again
                          </button>
                        </div>
                      ) : (
                        <>
                          <Rich text={m.text} />
                          {m.prompt && <PromptCard pack={m.prompt} />}
                          {m.pictureUrl && <img className="chat-old-picture" src={m.pictureUrl} alt="An image from before CreateVE stopped making images" />}
                        </>
                      )}
                    </div>
                  </div>
                ),
              )}
            </div>
          )}
          <div ref={end} />
        </div>

        <form
          className="chat-compose"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {error && <p className="error small">{error}</p>}
          {!enabled && <p className="small muted">The AI isn&apos;t connected yet. Ask the Brand lead to set up Cloudflare.</p>}
          {files.length > 0 && (
            <div className="compose-files">
              {files.map((f) => (
                <div key={f.key} className={`compose-file ${f.state}`} title={f.name}>
                  {f.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.preview} alt="" />
                  ) : (
                    <span className="file-ext">{extOf(f.name)}</span>
                  )}
                  <span className="file-meta">
                    <span className="file-name">{f.name}</span>
                    <span className="small muted">
                      {f.state === "uploading" ? "Uploading…" : f.state === "failed" ? "Upload failed" : sizeLabel(f.size)}
                    </span>
                  </span>
                  <button type="button" className="file-x" aria-label={`Remove ${f.name}`} onClick={() => dropFile(f.key)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="compose-box">
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              accept={fmt?.accept}
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="attach"
              aria-label="Attach images or documents"
              title="Attach images or documents"
              disabled={!enabled || files.length >= MAX_ATTACHMENTS}
              onClick={() => picker.current?.click()}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l9.2-9.2a3.7 3.7 0 015.2 5.2l-9.2 9.2a1.8 1.8 0 01-2.6-2.6l8.5-8.5"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <textarea
              ref={box}
              rows={1}
              value={draft}
              placeholder={waiting ? "Waiting for the answer…" : "Message the Create Engine, ask for an image prompt, or paste a file"}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                const pasted = Array.from(e.clipboardData.files);
                if (!pasted.length) return;
                e.preventDefault();
                if (enabled) addFiles(pasted);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
              disabled={!enabled}
              maxLength={4000}
              aria-label="Message"
            />
            <button
              type="submit"
              className="send"
              aria-label="Send"
              disabled={(!draft.trim() && !files.some((f) => f.state === "ready")) || sending || waiting || uploading || !enabled}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <p className="small muted compose-hint">
            Attach, paste or drop images and documents (PDF, Word, Excel, CSV and more). Image prompts carry the brand charter;
            send what you make to the Brand lead before use. AI can make mistakes; check facts and numbers.
          </p>
        </form>
      </section>
    </div>
  );
}

/** Files attached to a sent message: image thumbnails and document cards, each opening the file. */
function SentFiles({ files }: { files: MsgFile[] }) {
  return (
    <div className="sent-files">
      {files.map((f, i) =>
        f.kind === "image" && f.url ? (
          <a key={i} href={f.url} target="_blank" rel="noreferrer" className="sent-image" title={f.name}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt={f.name} />
          </a>
        ) : (
          <a key={i} href={f.url ?? undefined} target="_blank" rel="noreferrer" className="compose-file ready" title={f.name}>
            <span className="file-ext">{extOf(f.name)}</span>
            <span className="file-meta">
              <span className="file-name">{f.name}</span>
              <span className="small muted">{f.unreadable ? "Couldn't be read" : sizeLabel(f.size)}</span>
            </span>
          </a>
        ),
      )}
    </div>
  );
}

/** Light markdown: paragraphs, - or 1. lists, **bold**. Built as elements, never as HTML. */
function Rich({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push(<p key={blocks.length}>{inline(para.join("\n"))}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((t, i) => <li key={i}>{inline(t)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(l);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(l);
    if (bullet || num) {
      flushPara();
      const ordered = Boolean(num);
      if (list && list.ordered !== ordered) flushList();
      list = list ?? { ordered, items: [] };
      list.items.push((bullet ?? num)![1]);
    } else if (!l.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(l.replace(/^#{1,6}\s+/, ""));
    }
  }
  flushPara();
  flushList();
  return <div className="rich">{blocks}</div>;
}

function inline(t: string): ReactNode {
  return t.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>
        {part.split("\n").map((s, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {s}
          </Fragment>
        ))}
      </Fragment>
    ),
  );
}

type PromptTab = "full" | "brief" | "setup";

const TABS: { id: PromptTab; label: string; hint: string }[] = [
  { id: "full", label: "New thread", hint: "Brand set-up and the image brief in one message. Use it in a new chat or a tool without memory." },
  { id: "brief", label: "Same thread", hint: "The brief alone, for a chat that already has the brand set-up. The tool keeps the look consistent." },
  { id: "setup", label: "Brand set-up", hint: "Send this once at the start of a chat, then send image briefs one after another." },
];

/** An image prompt in the brand charter, with copy buttons, for ChatGPT, Gemini or any image tool. */
function PromptCard({ pack }: { pack: PromptPack }) {
  const [tab, setTab] = useState<PromptTab>("full");
  const [copied, setCopied] = useState<string | null>(null);
  const text = pack[tab];

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section className="prompt-card" aria-label="Image prompt">
      <div className="prompt-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="small muted prompt-hint">{TABS.find((t) => t.id === tab)?.hint}</p>
      <pre className="prompt-text">{text}</pre>
      <div className="row prompt-actions">
        <button type="button" onClick={() => void copy(text, tab)}>
          {copied === tab ? "Copied" : "Copy prompt"}
        </button>
        {copied === "failed" && <span className="small error">Couldn&apos;t copy. Select the text and copy it instead.</span>}
      </div>
      {pack.followUps.length > 0 && (
        <div className="prompt-follow">
          <span className="small muted">Then, in the same thread:</span>
          {pack.followUps.map((f, i) => (
            <button key={i} type="button" className="chip-btn" title="Copy" onClick={() => void copy(f, `f${i}`)}>
              {copied === `f${i}` ? "Copied" : f}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
