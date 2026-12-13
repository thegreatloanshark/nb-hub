"use client";

import Link from "next/link";
import { api } from "@convex/_generated/api";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";
import { STAGE_LABEL, TYPE_LABEL, isClosed } from "@convex/createve/lib/workflow";
import { formatDate, formatDateTime, isOverdue } from "@/lib/cvformat";
import { AsanaSheet } from "@/components/createve/AsanaSheet";

export default function TasksPage() {
  const data = useStaffQuery(api.createve.requests.myTasks);
  const markRead = useStaffMutation(api.createve.requests.markRead);

  if (data === undefined) return <main className="page muted">Loading…</main>;

  return (
    <main className="page">
      <AsanaSheet />
      <div className="grid2">
        <section className="card">
          <h2>My CreateVE requests</h2>
          {data.tasks.length === 0 ? (
            <p className="muted">Nothing routed to you right now.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Type</th>
                  <th>Stage</th>
                  <th>Deadline</th>
                </tr>
              </thead>
              <tbody>
                {data.tasks.map((t) => (
                  <tr key={t._id}>
                    <td>
                      <Link href={`/createve/requests/${t._id}`}>{t.title}</Link>
                    </td>
                    <td>{TYPE_LABEL[t.type]}</td>
                    <td>{STAGE_LABEL[t.stage]}</td>
                    <td>
                      {t.deadline ? (
                        <span className={isOverdue(t.deadline, isClosed(t.stage)) ? "chip warn" : ""}>
                          {formatDate(t.deadline)}
                        </span>
                      ) : (
                        <span className="chip warn">Set deadline</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside>
          <section className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>Notifications</h2>
              {data.unread > 0 && (
                <button className="secondary small" onClick={() => markRead({})}>
                  Mark all read
                </button>
              )}
            </div>
            {data.notifications.length === 0 ? (
              <p className="muted">No notifications yet.</p>
            ) : (
              <ul className="timeline" style={{ marginTop: 12 }}>
                {data.notifications.map((n) => (
                  <li key={n._id} className={n.readAt === undefined ? "unread" : ""}>
                    <Link href={n.link} onClick={() => markRead({ id: n._id })}>
                      {n.title}
                    </Link>
                    <div className="small muted">{formatDateTime(n._creationTime)}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
