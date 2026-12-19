"use client";

import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canManageReporters, canPostAlerts } from "@/shared/utils/roles";
import { useServiceBoardShareDeepLink } from "@/shared/hooks/useServiceBoard";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import { shareAkasavaniItem } from "@/shared/utils/whatsappShare";
import {
  Banner,
  Button,
  Chip,
  LoadMoreBar,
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
  authorId?: string | null;
  authorName?: string | null;
  createdAt: string;
  isSample?: boolean;
};

export default function AlertsPage() {
  const { token, user, locale } = useAuth();
  const canPost = canPostAlerts(user);
  const isAdmin = canManageReporters(user);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [compose, setCompose] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("general");
  const [severity, setSeverity] = useState("info");
  const [busy, setBusy] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");

  function canManageAlert(alert: AlertItem) {
    if (!user) return false;
    if (isAdmin) return true;
    return Boolean(alert.authorId && alert.authorId === user.id);
  }

  function resetForm() {
    setTitle("");
    setBody("");
    setKind("general");
    setSeverity("info");
    setEditingId(null);
    setCompose(false);
  }

  function startEdit(alert: AlertItem) {
    setEditingId(alert.id);
    setCompose(true);
    setTitle(alert.title);
    setBody(alert.body);
    setKind(alert.kind || "general");
    setSeverity(alert.severity || "info");
    setReportId(null);
  }

  async function load() {
    if (!user) return;
    if (!user.location.district) {
      setAlerts([]);
      nextCursorRef.current = null;
      setHasMore(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.alerts(token, {
        district: user.location.district,
        mandal: user.location.mandal,
      });
      setAlerts(data.alerts as AlertItem[]);
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadAlerts"));
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreAlerts() {
    const cursor = nextCursorRef.current;
    if (!user || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await api.alerts(token, {
        district: user.location.district,
        mandal: user.location.mandal,
        cursor,
      });
      setAlerts((prev) => {
        const next = data.alerts as AlertItem[];
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...next.filter((a) => !seen.has(a.id))];
      });
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadMoreAlerts"));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.location.district]);

  useServiceBoardShareDeepLink(alerts, loading, {
    onOpenId: () => undefined,
    setStatus,
    openedMessage: t(locale, "openedSharedAlert"),
  });

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      if (editingId) {
        const { alert } = await api.updateAlert(token, editingId, { title, body, kind, severity });
        setAlerts((prev) => prev.map((row) => (row.id === editingId ? (alert as AlertItem) : row)));
        resetForm();
        setStatus(t(locale, "alertUpdated"));
      } else {
        const { alert } = await api.createAlert(token, { title, body, kind, severity });
        setAlerts((prev) => [alert as AlertItem, ...prev]);
        resetForm();
        setStatus(t(locale, "alertPublished"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotPostAlert"));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(alert: AlertItem) {
    if (!token) return;
    if (!window.confirm(t(locale, "deleteAlertConfirm"))) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteAlertItem(token, alert.id);
      setAlerts((prev) => prev.filter((row) => row.id !== alert.id));
      if (editingId === alert.id) resetForm();
      setStatus(t(locale, "alertDeleted"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteAlert"));
    } finally {
      setBusy(false);
    }
  }

  async function onReport() {
    if (!token || !reportId || reportReason.trim().length < 3) return;
    setBusy(true);
    setError("");
    try {
      await api.reportAlert(token, reportId, reportReason.trim());
      setReportId(null);
      setReportReason("");
      setStatus(t(locale, "alertReported"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReportAlert"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack service-board">
      <PageHeader
        title={t(locale, "alerts")}
        subtitle={t(locale, "alertsSubtitle")}
        actions={
          canPost ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                resetForm();
                setCompose(true);
              }}
            >
              {t(locale, "postAlert")}
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="service-board-toolbar">
            <p className="meta service-board-count">
              {loading
                ? t(locale, "loading")
                : `${alerts.length} ${alerts.length === 1 ? t(locale, "alertSingular") : t(locale, "alertsCount")}`}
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
              <h2 className="section-label">
                {editingId ? t(locale, "editAlert") : t(locale, "postAlert")}
              </h2>
              <p className="meta !mt-0">{t(locale, "alertComposeHint")}</p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => resetForm()}>
              {t(locale, "close")}
            </Button>
          </div>
          <div className="form-section">
            <p className="form-section-title">{t(locale, "notice")}</p>
            <div className="field-grid cols-2">
              <TextField
                className="span-2"
                size="sm"
                label={t(locale, "title")}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder={t(locale, "alertTitlePlaceholder")}
              />
              <Select
                size="sm"
                label={t(locale, "kind")}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                options={[
                  { value: "water", label: t(locale, "water") },
                  { value: "power", label: t(locale, "power") },
                  { value: "exam", label: t(locale, "exam") },
                  { value: "strike", label: t(locale, "strike") },
                  { value: "weather", label: t(locale, "weather") },
                  { value: "traffic", label: t(locale, "traffic") },
                  { value: "health", label: t(locale, "health") },
                  { value: "general", label: t(locale, "general") },
                ]}
              />
              <Select
                size="sm"
                label={t(locale, "severity")}
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                options={[
                  { value: "info", label: t(locale, "info") },
                  { value: "warning", label: t(locale, "warning") },
                  { value: "urgent", label: t(locale, "urgent") },
                ]}
              />
              <TextArea
                className="span-2"
                size="sm"
                label={t(locale, "details")}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                rows={3}
              />
            </div>
          </div>
          <div className="compose-actions">
            <Button type="button" size="sm" variant="ghost" onClick={() => resetForm()}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy
                ? t(locale, "working")
                : editingId
                  ? t(locale, "saveAlert")
                  : t(locale, "publishAlert")}
            </Button>
          </div>
        </Panel>
      )}

      {user && !user.location.district ? (
        <MissingDistrictPrompt locale={locale} />
      ) : (
      <>
      <ServiceBoardBody
        loading={loading}
        isEmpty={alerts.length === 0}
        variant="list"
        emptyTitle={t(locale, "noAlertsYet")}
        emptyDescription={t(locale, "noAlertsHint")}
      >
        <div className="service-board-list is-dense">
          {alerts.map((a) => (
            <article
              key={a.id}
              className={`alert-card severity-${a.severity}`}
              data-item-id={a.id}
            >
              <div className="alert-card-top">
                <span className="alert-kind">
                  {a.kind === "water" ||
                  a.kind === "power" ||
                  a.kind === "exam" ||
                  a.kind === "strike" ||
                  a.kind === "weather" ||
                  a.kind === "traffic" ||
                  a.kind === "health" ||
                  a.kind === "general"
                    ? t(locale, a.kind)
                    : a.kind}
                </span>
                <span className="alert-time">
                  {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
              <h3>
                {a.isSample ? (
                  <Chip tone="neutral" className="mr-2">
                    {t(locale, "sample")}
                  </Chip>
                ) : null}
                {a.title}
              </h3>
              <p>{a.body}</p>
              <p className="meta">
                {[a.location.village, a.location.mandal, a.location.district]
                  .filter(Boolean)
                  .join(" · ")}
                {a.authorName ? ` · ${a.authorName}` : ""}
              </p>
              <div className="classified-card-actions">
                {canManageAlert(a) && (
                  <Button type="button" size="sm" variant="tonal" onClick={() => startEdit(a)}>
                    {t(locale, "editAlert")}
                  </Button>
                )}
                {canManageAlert(a) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void onDelete(a)}
                  >
                    {t(locale, "delete")}
                  </Button>
                )}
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
                  {t(locale, "shareOnWhatsApp")}
                </Button>
                {token && !canManageAlert(a) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setReportId(a.id);
                      setReportReason("");
                    }}
                  >
                    {t(locale, "reportAlert")}
                  </Button>
                )}
              </div>
              {reportId === a.id && (
                <div className="mt-3 grid gap-2">
                  <TextField
                    size="sm"
                    label={t(locale, "reportAlertReason")}
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || reportReason.trim().length < 3}
                      onClick={() => void onReport()}
                    >
                      {t(locale, "sendReport")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setReportId(null)}
                    >
                      {t(locale, "cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      </ServiceBoardBody>
      {!loading && (
        <LoadMoreBar
          hasMore={hasMore}
          loading={loadingMore}
          onLoadMore={() => void loadMoreAlerts()}
          locale={locale}
        />
      )}
      </>
      )}
    </div>
  );
}
