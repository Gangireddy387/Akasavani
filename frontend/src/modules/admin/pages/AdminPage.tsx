"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type LiveSession, type User } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canManageReporters, roleLabel } from "@/shared/utils/roles";
import {
  Badge,
  Banner,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  MediaGallery,
  PageHeader,
  Panel,
  SearchField,
  Select,
  Skeleton,
  Spinner,
  TextField,
  Toast,
} from "@/shared/components/ui";

type ReportedPost = {
  postId: string;
  title: string;
  body: string;
  mediaUrl?: string | null;
  district: string;
  reportCount: number;
  hidden: boolean;
  createdAt: string;
  authorName: string;
  authorPhone: string;
  latestReason?: string | null;
};

type PendingJob = {
  id: string;
  title: string;
  company: string;
  salary?: string;
  description: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  posterName?: string;
  posterPhone?: string;
  location: { district: string; mandal?: string };
};

export default function AdminPage() {
  const { token, user, locale } = useAuth();
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<ReportedPost[]>([]);
  const [pendingJobs, setPendingJobs] = useState<PendingJob[]>([]);
  const [pendingBroadcasts, setPendingBroadcasts] = useState<LiveSession[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ postId: string; title: string } | null>(
    null,
  );
  const [form, setForm] = useState({
    name: "",
    phone: "",
    password: "password123",
    district: user?.location.district || "",
    mandal: user?.location.mandal || "",
    village: user?.location.village || "",
    state: user?.location.state || "Andhra Pradesh",
    role: "reporter",
  });

  async function loadUsers(search = q) {
    if (!token) return;
    const query = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : "";
    const data = await api.adminUsers(token, query);
    setUsers(data.users);
  }

  async function loadReports() {
    if (!token) return;
    const data = await api.adminReports(token);
    setReports(data.reports);
  }

  async function loadPendingJobs() {
    if (!token) return;
    const data = await api.adminJobs(token, "?status=pending");
    setPendingJobs(data.jobs as PendingJob[]);
  }

  async function loadPendingBroadcasts() {
    if (!token) return;
    const data = await api.adminLiveSessions(token, "?status=pending");
    setPendingBroadcasts(data.sessions);
  }

  useEffect(() => {
    if (!canManageReporters(user)) {
      router.replace("/app/profile");
      return;
    }
    setLoading(true);
    Promise.all([loadUsers(), loadReports(), loadPendingJobs(), loadPendingBroadcasts()])
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load admin"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.role]);

  useEffect(() => {
    function onPending(e: Event) {
      const job = (e as CustomEvent<PendingJob>).detail;
      if (!job?.id) return;
      setPendingJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      setStatus(`New job request: ${job.title}`);
    }
    function onReviewed(e: Event) {
      const job = (e as CustomEvent<{ id: string }>).detail;
      if (!job?.id) return;
      setPendingJobs((prev) => prev.filter((j) => j.id !== job.id));
    }
    function onLivePending(e: Event) {
      const session = (e as CustomEvent<LiveSession>).detail;
      if (!session?.id) return;
      setPendingBroadcasts((prev) => [session, ...prev.filter((s) => s.id !== session.id)]);
      setStatus(
        `New ${session.kind === "press_meet" ? "press meet" : "live"} request: ${session.title}`,
      );
    }
    function onLiveReviewed(e: Event) {
      const session = (e as CustomEvent<LiveSession>).detail;
      if (!session?.id) return;
      if (session.status !== "pending") {
        setPendingBroadcasts((prev) => prev.filter((s) => s.id !== session.id));
      }
    }
    window.addEventListener("akasavani-job-pending", onPending);
    window.addEventListener("akasavani-job-reviewed", onReviewed);
    window.addEventListener("akasavani-live-pending", onLivePending);
    window.addEventListener("akasavani-live-reviewed", onLiveReviewed);
    return () => {
      window.removeEventListener("akasavani-job-pending", onPending);
      window.removeEventListener("akasavani-job-reviewed", onReviewed);
      window.removeEventListener("akasavani-live-pending", onLivePending);
      window.removeEventListener("akasavani-live-reviewed", onLiveReviewed);
    };
  }, []);

  async function reviewBroadcast(id: string, next: "approved" | "rejected") {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const { session } = await api.setLiveSessionStatus(token, id, next);
      setPendingBroadcasts((prev) => prev.filter((s) => s.id !== session.id));
      setStatus(
        next === "approved"
          ? `Approved ${session.kind === "press_meet" ? "press meet" : "live"}: ${session.title}`
          : `Rejected: ${session.title}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update broadcast");
    } finally {
      setBusyId(null);
    }
  }

  async function reviewJob(id: string, next: "approved" | "rejected") {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const { job } = await api.setJobStatus(token, id, next);
      setPendingJobs((prev) => prev.filter((j) => j.id !== job.id));
      setStatus(
        next === "approved"
          ? `Approved job: ${job.title}`
          : `Rejected job: ${job.title}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update job");
    } finally {
      setBusyId(null);
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { user: created } = await api.createReporter(token, form);
      setUsers((prev) => [created, ...prev.filter((u) => u.id !== created.id)]);
      setForm((prev) => ({
        ...prev,
        name: "",
        phone: "",
        password: "password123",
      }));
      setStatus(`Added ${roleLabel(created.role)}: ${created.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add member");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(id: string, role: string) {
    if (!token || roleBusyId) return;
    setRoleBusyId(id);
    setError("");
    try {
      const { user: updated } = await api.setUserRole(token, id, role);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setStatus(`${updated.name} is now ${roleLabel(updated.role)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update role");
    } finally {
      setRoleBusyId(null);
    }
  }

  async function hideReported(postId: string, hidden: boolean) {
    if (!token) return;
    setError("");
    try {
      const res = await api.hidePost(token, postId, hidden);
      setReports((prev) =>
        prev.map((r) => (r.postId === postId ? { ...r, hidden: res.hidden } : r)),
      );
      setStatus(res.hidden ? `Hidden: ${res.title}` : `Restored: ${res.title}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update post");
    }
  }

  function askDeleteReported(postId: string, title: string) {
    setDeleteTarget({ postId, title });
  }

  async function confirmDeleteReported() {
    if (!token || !deleteTarget) return;
    setError("");
    setBusy(true);
    try {
      await api.deletePost(token, deleteTarget.postId);
      setReports((prev) => prev.filter((r) => r.postId !== deleteTarget.postId));
      setStatus(`Deleted: ${deleteTarget.title}`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete post");
    } finally {
      setBusy(false);
    }
  }

  if (!canManageReporters(user)) return null;

  const queueTotal =
    pendingJobs.length + pendingBroadcasts.length + reports.filter((r) => !r.hidden).length;

  return (
    <div className="page-stack admin-desk">
      <PageHeader
        title="Members & moderation"
        subtitle="Approve jobs and live/press meets, manage members, review reported posts"
      />

      {error && (
        <Banner tone="danger" size="sm" title="Admin">
          {error}
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      <div className="admin-queue-strip" aria-label="Moderation queue">
        <a href="#jobs" className="admin-queue-pill">
          <strong>{loading ? "…" : pendingJobs.length}</strong>
          <span>Jobs</span>
        </a>
        <a href="#broadcasts" className="admin-queue-pill">
          <strong>{loading ? "…" : pendingBroadcasts.length}</strong>
          <span>Live / Press</span>
        </a>
        <a href="#reports" className="admin-queue-pill">
          <strong>{loading ? "…" : reports.length}</strong>
          <span>Reports</span>
        </a>
        <span className="admin-queue-total meta">
          {loading
            ? t(locale, "loading")
            : `${queueTotal} ${t(locale, "queueAttention")}`}
        </span>
      </div>

      {loading && (
        <Panel className="admin-section" aria-busy>
          <Skeleton className="h-5 w-40" />
          <Skeleton lines={3} className="mt-3" />
        </Panel>
      )}

      <Panel id="jobs" className="admin-section">
        <div className="panel-head">
          <h2 className="section-label">Jobs awaiting approval</h2>
          <Button type="button" size="sm" variant="ghost" onClick={() => void loadPendingJobs()}>
            Refresh
          </Button>
        </div>
        <p className="meta !mt-0">
          Live via Socket.IO — new requests appear instantly. Approved jobs show in Jobs and Feed.
        </p>
        {pendingJobs.length === 0 ? (
          <EmptyState className="mt-3" title="No pending jobs" description="New citizen job posts will land here." />
        ) : (
          <div className="card-grid cols-3 mt-3">
            {pendingJobs.map((job) => {
              const media =
                job.mediaUrls?.length
                  ? job.mediaUrls
                  : job.mediaUrl
                    ? [job.mediaUrl]
                    : [];
              return (
                <Card key={job.id} className="admin-job-card">
                  <MediaGallery urls={media} className="story-media-bleed" />
                  <div className="story-body flex flex-1 flex-col">
                    <div className="action-row min-w-0">
                      <h3 className="card-title !mb-0 min-w-0 flex-1">{job.title}</h3>
                      <Chip tone="tertiary">Pending</Chip>
                    </div>
                    <p className="meta">
                      {job.company}
                      {job.salary ? ` · ${job.salary}` : ""} · {job.location.district}
                    </p>
                    <p className="meta !mt-0">
                      {job.posterName || "User"}
                      {job.posterPhone ? ` · ${job.posterPhone}` : ""}
                    </p>
                    <p className="body-text line-clamp-3">{job.description}</p>
                    <div className="admin-report-actions mt-auto pt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={busyId === job.id}
                        onClick={() => void reviewJob(job.id, "approved")}
                      >
                        {busyId === job.id ? "…" : "Approve"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busyId === job.id}
                        onClick={() => void reviewJob(job.id, "rejected")}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel id="broadcasts" className="admin-section">
        <div className="panel-head">
          <h2 className="section-label">Live &amp; press meet requests</h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void loadPendingBroadcasts()}
          >
            Refresh
          </Button>
        </div>
        <p className="meta !mt-0">
          Politicians must schedule at least 5 minutes ahead. Approve before they can go live.
        </p>
        {pendingBroadcasts.length === 0 ? (
          <EmptyState
            className="mt-3"
            title="No pending broadcasts"
            description="New live / press meet requests will land here."
          />
        ) : (
          <div className="admin-report-list mt-3">
            {pendingBroadcasts.map((s) => (
              <div key={s.id} className="admin-report-row">
                <div className="action-row min-w-0">
                  <p className="admin-report-title">{s.title}</p>
                  <Chip tone={s.kind === "press_meet" ? "primary" : "tertiary"}>
                    {s.kind === "press_meet" ? "Press meet" : "Live"}
                  </Chip>
                  <Chip tone="tertiary">Pending</Chip>
                </div>
                <p className="meta !mt-0">
                  {s.hostName || "Host"}
                  {s.hostPhone ? ` · ${s.hostPhone}` : ""} · {s.location.district} ·{" "}
                  {new Date(s.scheduledAt).toLocaleString(undefined, {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
                {s.description && <p className="body-text !mt-1 line-clamp-2">{s.description}</p>}
                <div className="admin-report-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={busyId === s.id}
                    onClick={() => void reviewBroadcast(s.id, "approved")}
                  >
                    {busyId === s.id ? "…" : "Approve"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === s.id}
                    onClick={() => void reviewBroadcast(s.id, "rejected")}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel id="reports" className="admin-section">
        <div className="panel-head">
          <h2 className="section-label">Reported posts</h2>
          <Button type="button" size="sm" variant="ghost" onClick={() => void loadReports()}>
            Refresh
          </Button>
        </div>
        <p className="meta !mt-0">Hide removes a post from the public feed. Delete removes it for good.</p>

        {reports.length === 0 ? (
          <EmptyState
            className="mt-3"
            title="No reports yet"
            description="When citizens report a post, it will show up here for review."
          />
        ) : (
          <div className="admin-report-list mt-3">
            {reports.map((r) => (
              <div key={r.postId} className="admin-report-row">
                {r.mediaUrl ? (
                  <MediaGallery urls={[r.mediaUrl]} className="story-media-bleed mb-2" />
                ) : null}
                <div className="action-row min-w-0">
                  <p className="admin-report-title">{r.title}</p>
                  <Badge tone={r.hidden ? "neutral" : "tertiary"}>
                    {r.reportCount} reports
                  </Badge>
                  {r.hidden && <Chip tone="neutral">Hidden</Chip>}
                </div>
                <p className="meta !mt-0">
                  {r.authorName} · {r.authorPhone} · {r.district} ·{" "}
                  {new Date(r.createdAt).toLocaleString(undefined, {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
                <p className="body-text !mt-1 line-clamp-2">{r.body}</p>
                {r.latestReason && (
                  <p className="meta !mt-1">Latest reason: {r.latestReason}</p>
                )}
                <div className="admin-report-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void hideReported(r.postId, !r.hidden)}
                  >
                    {r.hidden ? "Unhide" : "Hide from feed"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => askDeleteReported(r.postId, r.title)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel as="form" id="members" className="admin-section" onSubmit={onCreate}>
        <h2 className="section-label">Add posting member</h2>
        <p className="meta !mt-0">Create a reporter account for district news posting.</p>
        <div className="field-grid cols-2 mt-3">
          <TextField
            size="sm"
            label="Full name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            required
          />
          <TextField
            size="sm"
            label="Phone"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            required
            inputMode="tel"
          />
          <TextField
            size="sm"
            label="Temp password"
            value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            required
            minLength={6}
          />
          <Select
            size="sm"
            label="Role"
            value={form.role}
            onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
            options={[
              { value: "reporter", label: "Reporter (can post)" },
              { value: "politician", label: "Politician (live / press meet)" },
              ...(user?.role === "super_admin"
                ? [{ value: "admin", label: "Admin" }]
                : []),
              { value: "citizen", label: "Citizen (read only feed post)" },
            ]}
          />
          <TextField
            size="sm"
            label="District"
            value={form.district}
            onChange={(e) => setForm((p) => ({ ...p, district: e.target.value }))}
            required
          />
          <TextField
            size="sm"
            label="Mandal"
            value={form.mandal}
            onChange={(e) => setForm((p) => ({ ...p, mandal: e.target.value }))}
          />
        </div>
        <Button type="submit" size="sm" className="mt-3" disabled={busy}>
          {busy ? (
            <>
              <Spinner size="sm" label="Saving" /> Saving…
            </>
          ) : (
            "Add member"
          )}
        </Button>
      </Panel>

      <Panel id="team" className="admin-section">
        <div className="panel-head">
          <h2 className="section-label">Team</h2>
        </div>
        <div className="mt-2">
          <SearchField
            value={q}
            onChange={setQ}
            onSearch={() => void loadUsers(q)}
            placeholder="Search name or phone"
            buttonLabel="Search"
          />
        </div>

        {users.length === 0 ? (
          <EmptyState
            className="mt-3"
            title="No members found"
            description="Try another search, or add a posting member above."
          />
        ) : (
          <div className="admin-user-list mt-3">
            {users.map((u) => (
              <div key={u.id} className="admin-user-row">
                <div className="min-w-0">
                  <p className="admin-user-name">{u.name}</p>
                  <p className="meta !mt-0">
                    {u.phone} · {u.location.district}
                    {u.location.mandal ? ` · ${u.location.mandal}` : ""}
                  </p>
                </div>
                <div className="admin-user-role">
                  <span className={`role-pill role-${u.role}`}>{roleLabel(u.role)}</span>
                  {u.role !== "super_admin" && u.id !== user?.id && (
                    <Select
                      size="sm"
                      disabled={roleBusyId === u.id}
                      value={
                        u.role === "admin" ||
                        u.role === "reporter" ||
                        u.role === "politician" ||
                        u.role === "citizen"
                          ? u.role
                          : "citizen"
                      }
                      onChange={(e) => void changeRole(u.id, e.target.value)}
                      options={[
                        { value: "citizen", label: "Citizen" },
                        { value: "reporter", label: "Reporter" },
                        { value: "politician", label: "Politician" },
                        ...(user?.role === "super_admin"
                          ? [{ value: "admin", label: "Admin" }]
                          : []),
                      ]}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete post?"
        message={
          deleteTarget
            ? `Remove “${deleteTarget.title}” permanently from the feed?`
            : ""
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteReported()}
      />
    </div>
  );
}
