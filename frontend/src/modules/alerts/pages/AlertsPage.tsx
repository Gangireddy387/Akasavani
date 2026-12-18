"use client";

import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { canPublishFeed } from "@/shared/utils/roles";
import { shareAkasavaniItem } from "@/shared/utils/whatsappShare";
import {
  Banner,
  Button,
  PageHeader,
  Panel,
  Select,
  ServiceBoardBody,
  TextArea,
  TextField,
  Toast,
} from "@/shared/components/ui";

type AlertItem = {
  id: string;
  title: string;
  body: string;
  kind: string;
  severity: string;
  location: { district: string; mandal?: string; village?: string };
  authorName?: string | null;
  createdAt: string;
};

export default function AlertsPage() {
  const { token, user } = useAuth();
  const canPost = canPublishFeed(user);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [compose, setCompose] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("general");
  const [severity, setSeverity] = useState("info");
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!user) return;
    setLoading(true);
    try {
      const data = await api.alerts(token, {
        district: user.location.district,
        mandal: user.location.mandal,
      });
      setAlerts(data.alerts as AlertItem[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load alerts");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.location.district]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      const { alert } = await api.createAlert(token, { title, body, kind, severity });
      setAlerts((prev) => [alert as AlertItem, ...prev]);
      setTitle("");
      setBody("");
      setCompose(false);
      setStatus("Alert published to your district");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post alert");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack service-board">
      <PageHeader
        title="Local alerts"
        subtitle="Water cuts, exams, strikes, and urgent local notices"
        actions={
          canPost ? (
            <Button type="button" size="sm" onClick={() => setCompose(true)}>
              + Post alert
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="service-board-toolbar">
            <p className="meta service-board-count">
              {loading
                ? "Loading…"
                : `${alerts.length} alert${alerts.length === 1 ? "" : "s"}`}
              {user?.location.district ? ` · ${user.location.district}` : ""}
            </p>
          </div>
        }
      />

      {error && <Banner tone="danger" size="sm" title={error} />}
      {status && <Toast tone="success" onClose={() => setStatus("")}>{status}</Toast>}

      {compose && (
        <Panel as="form" className="easy-form service-board-compose" onSubmit={onCreate}>
          <div className="panel-head">
            <div>
              <h2 className="section-label">Post alert</h2>
              <p className="meta !mt-0">Goes to your district feed instantly.</p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => setCompose(false)}>
              Close
            </Button>
          </div>
          <div className="form-section">
            <p className="form-section-title">Notice</p>
            <div className="field-grid cols-2">
              <TextField
                className="span-2"
                size="sm"
                label="Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Water supply tomorrow 6–10am"
              />
              <Select
                size="sm"
                label="Kind"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                options={[
                  { value: "water", label: "Water" },
                  { value: "power", label: "Power" },
                  { value: "exam", label: "Exam" },
                  { value: "strike", label: "Strike" },
                  { value: "weather", label: "Weather" },
                  { value: "traffic", label: "Traffic" },
                  { value: "health", label: "Health" },
                  { value: "general", label: "General" },
                ]}
              />
              <Select
                size="sm"
                label="Severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                options={[
                  { value: "info", label: "Info" },
                  { value: "warning", label: "Warning" },
                  { value: "urgent", label: "Urgent" },
                ]}
              />
              <TextArea
                className="span-2"
                size="sm"
                label="Details"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                rows={3}
              />
            </div>
          </div>
          <div className="compose-actions">
            <Button type="button" size="sm" variant="ghost" onClick={() => setCompose(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Posting…" : "Publish alert"}
            </Button>
          </div>
        </Panel>
      )}

      <ServiceBoardBody
        loading={loading}
        isEmpty={alerts.length === 0}
        variant="list"
        emptyTitle="No alerts yet"
        emptyDescription="Verified reporters and politicians can post district notices here."
      >
        <div className="service-board-list is-dense">
          {alerts.map((a) => (
            <article key={a.id} className={`alert-card severity-${a.severity}`}>
              <div className="alert-card-top">
                <span className="alert-kind">{a.kind}</span>
                <span className="alert-time">
                  {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
              <h3>{a.title}</h3>
              <p>{a.body}</p>
              <p className="meta">
                {[a.location.village, a.location.mandal, a.location.district]
                  .filter(Boolean)
                  .join(" · ")}
                {a.authorName ? ` · ${a.authorName}` : ""}
              </p>
              <div className="classified-card-actions">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void shareAkasavaniItem({
                      module: "alert",
                      id: a.id,
                      title: a.title,
                      detail: a.body,
                      district: a.location.district,
                      mandal: a.location.mandal,
                      place: a.location.district,
                    })
                  }
                >
                  Share on WhatsApp
                </Button>
              </div>
            </article>
          ))}
        </div>
      </ServiceBoardBody>
    </div>
  );
}
