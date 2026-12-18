"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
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

type AdminTab = "jobs" | "broadcasts" | "reports" | "members" | "team";

const ADMIN_TABS: {
  id: AdminTab;
  label: string;
  title: string;
  subtitle: string;
  countKey?: "jobs" | "broadcasts" | "reports";
}[] = [
  {
    id: "jobs",
    label: "Jobs",
    title: "Job approvals",
    subtitle: "Review citizen job posts before they go live",
    countKey: "jobs",
  },
  {
    id: "broadcasts",
    label: "Live / Press",
    title: "Live & press meets",
    subtitle: "Approve scheduled broadcasts from politicians",
    countKey: "broadcasts",
  },
  {
    id: "reports",
    label: "Reports",
    title: "Reported posts",
    subtitle: "Hide or delete posts flagged by the community",
    countKey: "reports",
  },
  {
    id: "members",
    label: "Add member",
    title: "Add posting member",
    subtitle: "Create an account for someone who has not registered yet",
  },
  {
    id: "team",
    label: "Team",
    title: "Team",
    subtitle: "Search people and approve reporter or politician requests",
  },
];

function readAdminTab(): AdminTab {
  if (typeof window === "undefined") return "jobs";
  const h = window.location.hash.replace(/^#/, "");
  if (h === "broadcasts" || h === "reports" || h === "members" || h === "team" || h === "jobs") {
    return h;
  }
  return "jobs";
}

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
  const [tab, setTab] = useState<AdminTab>("jobs");
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<ReportedPost[]>([]);
  const [pendingJobs, setPendingJobs] = useState<PendingJob[]>([]);
  const [pendingBroadcasts, setPendingBroadcasts] = useState<LiveSession[]>([]);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [districtFilter, setDistrictFilter] = useState("");
  const [mandalFilter, setMandalFilter] = useState("");
  const [villageFilter, setVillageFilter] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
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
    email: "",
    phone: "",
    password: "",
    district: user?.location.district || "",
    mandal: user?.location.mandal || "",
    village: user?.location.village || "",
    state: user?.location.state || "Andhra Pradesh",
    role: "reporter",
  });

  useEffect(() => {
    function syncTab() {
      setTab(readAdminTab());
    }
    syncTab();
    window.addEventListener("hashchange", syncTab);
    return () => window.removeEventListener("hashchange", syncTab);
  }, []);

  function goTab(next: AdminTab) {
    setTab(next);
    if (typeof window !== "undefined") {
      const url = `/app/admin#${next}`;
      window.history.replaceState(null, "", url);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else {
      router.replace(`/app/admin#${next}`);
    }
  }

  const activeMeta = useMemo(
    () => ADMIN_TABS.find((item) => item.id === tab) || ADMIN_TABS[0],
    [tab],
  );

  const tabCounts = {
    jobs: pendingJobs.length,
    broadcasts: pendingBroadcasts.length,
    reports: reports.length,
  };

  function buildUserQuery(search = q) {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (roleFilter) params.set("role", roleFilter);
    if (districtFilter.trim()) params.set("district", districtFilter.trim());
    if (mandalFilter.trim()) params.set("mandal", mandalFilter.trim());
    if (villageFilter.trim()) params.set("village", villageFilter.trim());
    if (pendingOnly) params.set("pendingRole", "1");
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }

  async function loadUsers(search = q) {
    if (!token) return;
    const data = await api.adminUsers(token, buildUserQuery(search));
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
        email: "",
        phone: "",
        password: "",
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

  async function reviewRoleRequest(id: string, action: "approve" | "reject") {
    if (!token || roleBusyId) return;
    setRoleBusyId(id);
    setError("");
    try {
      const { user: updated } = await api.reviewRoleRequest(token, id, action);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setStatus(
        action === "approve"
          ? `Approved ${updated.name} as ${roleLabel(updated.role)}`
          : `Rejected role request for ${updated.name}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not review role request");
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
      <PageHeader title={activeMeta.title} subtitle={activeMeta.subtitle} />

      {error && (
        <Banner tone="danger" size="sm" title="Admin">
          {error}
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      <div className="admin-tab-strip" role="tablist" aria-label="Admin sections">
        {ADMIN_TABS.map((item) => {
          const count =
            item.countKey != null ? tabCounts[item.countKey] : item.id === "members" ? "+" : null;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`admin-tab ${active ? "is-active" : ""}`}
              onClick={() => goTab(item.id)}
            >
              {count != null && <strong>{loading && item.countKey ? "…" : count}</strong>}
              <span>{item.label}</span>
            </button>
          );
        })}
        <span className="admin-queue-total meta">
          {loading ? t(locale, "loading") : `${queueTotal} ${t(locale, "queueAttention")}`}
        </span>
      </div>

      {loading ? (
        <Panel className="admin-section" aria-busy>
          <Skeleton className="h-5 w-40" />
          <Skeleton lines={3} className="mt-3" />
        </Panel>
      ) : (
        <>
      {tab === "jobs" && (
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
      )}

      {tab === "broadcasts" && (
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
      )}

      {tab === "reports" && (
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
      )}

      {tab === "members" && (
      <Panel as="form" id="members" className="admin-section easy-form" onSubmit={onCreate}>
        <div className="panel-head">
          <div>
            <h2 className="section-label">Add posting member</h2>
            <p className="meta !mt-0">Create an account for someone who has not registered yet.</p>
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">1 · Account</p>
          <div className="field-grid cols-2">
            <TextField
              size="sm"
              label="Full name"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              required
            />
            <TextField
              size="sm"
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              required
              inputMode="email"
              hint="Login ID"
            />
            <TextField
              size="sm"
              label="Phone (optional)"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              inputMode="tel"
            />
            <TextField
              size="sm"
              label="Temp password"
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              required
              minLength={6}
              hint="Share once, ask them to change later"
            />
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">2 · Role &amp; place</p>
          <div className="field-grid cols-2">
            <Select
              size="sm"
              label="Role"
              value={form.role}
              onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
              options={[
                { value: "reporter", label: "Reporter" },
                { value: "politician", label: "Politician" },
                ...(user?.role === "super_admin"
                  ? [{ value: "admin", label: "Admin" }]
                  : []),
                { value: "citizen", label: "Citizen" },
              ]}
              hint="Reporter = post · Politician = live · Citizen = read"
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
        </div>

        <div className="compose-actions">
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? (
              <>
                <Spinner size="sm" label="Saving" /> Saving…
              </>
            ) : (
              "Add member"
            )}
          </Button>
        </div>
      </Panel>
      )}

      {tab === "team" && (
      <Panel id="team" className="admin-section">
        <div className="panel-head">
          <div>
            <h2 className="section-label">People</h2>
            <p className="meta !mt-0">
              Filter by place & role. Approve reporter/politician requests from registration.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={pendingOnly ? "primary" : "ghost"}
            onClick={() => {
              const next = !pendingOnly;
              setPendingOnly(next);
              if (!token) return;
              const params = new URLSearchParams();
              if (q.trim()) params.set("q", q.trim());
              if (roleFilter) params.set("role", roleFilter);
              if (districtFilter.trim()) params.set("district", districtFilter.trim());
              if (mandalFilter.trim()) params.set("mandal", mandalFilter.trim());
              if (villageFilter.trim()) params.set("village", villageFilter.trim());
              if (next) params.set("pendingRole", "1");
              const qs = params.toString();
              void api
                .adminUsers(token, qs ? `?${qs}` : "")
                .then((data) => setUsers(data.users))
                .catch((err) =>
                  setError(err instanceof Error ? err.message : "Could not load people"),
                );
            }}
          >
            {pendingOnly ? "Showing pending" : "Pending roles"}
          </Button>
        </div>

        <div className="form-section">
          <p className="form-section-title">Find people</p>
          <SearchField
            value={q}
            onChange={setQ}
            onSearch={() => void loadUsers(q)}
            placeholder="Search name, email, or phone"
            buttonLabel="Search"
          />
          <div className="field-grid cols-2 admin-people-filters">
          <Select
            size="sm"
            label="Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { value: "", label: "All roles" },
              { value: "citizen", label: "Citizen" },
              { value: "reporter", label: "Reporter" },
              { value: "politician", label: "Politician" },
              { value: "admin", label: "Admin" },
              { value: "super_admin", label: "Super admin" },
            ]}
          />
          <TextField
            size="sm"
            label="District"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            placeholder="e.g. Guntur"
          />
          <TextField
            size="sm"
            label="Mandal"
            value={mandalFilter}
            onChange={(e) => setMandalFilter(e.target.value)}
            placeholder="e.g. Tenali"
          />
          <TextField
            size="sm"
            label="Village"
            value={villageFilter}
            onChange={(e) => setVillageFilter(e.target.value)}
            placeholder="e.g. Angalakuduru"
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => void loadUsers(q)}>
            Apply filters
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setQ("");
              setRoleFilter("");
              setDistrictFilter("");
              setMandalFilter("");
              setVillageFilter("");
              setPendingOnly(false);
              void (async () => {
                if (!token) return;
                const data = await api.adminUsers(token, "");
                setUsers(data.users);
              })();
            }}
          >
            Clear
          </Button>
        </div>
        </div>

        {users.length === 0 ? (
          <EmptyState
            className="mt-3"
            title="No people found"
            description="Try another place/role filter, or clear filters."
          />
        ) : (
          <div className="admin-user-list mt-3">
            {users.map((u) => (
              <div key={u.id} className="admin-user-row">
                <div className="min-w-0">
                  <p className="admin-user-name">{u.name}</p>
                  <p className="meta !mt-0">
                    {u.email || u.phone}
                    {" · "}
                    {[u.location.village, u.location.mandal, u.location.district]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {u.roleStatus === "pending" && u.requestedRole && (
                    <p className="admin-role-request">
                      Requested <strong>{roleLabel(u.requestedRole)}</strong> — awaiting approval
                    </p>
                  )}
                </div>
                <div className="admin-user-role">
                  <span className={`role-pill role-${u.role}`}>{roleLabel(u.role)}</span>
                  {u.roleStatus === "pending" && u.requestedRole && (
                    <div className="admin-role-actions">
                      <Button
                        type="button"
                        size="sm"
                        disabled={roleBusyId === u.id}
                        onClick={() => void reviewRoleRequest(u.id, "approve")}
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={roleBusyId === u.id}
                        onClick={() => void reviewRoleRequest(u.id, "reject")}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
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
      )}
        </>
      )}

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
