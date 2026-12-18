"use client";

import "@/styles/05-feed.css";
import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type LiveSession, type User } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canManageReporters, roleLabel } from "@/shared/utils/roles";
import {
  Banner,
  Button,
  ConfirmDialog,
  PageHeader,
  Panel,
  Skeleton,
  Toast,
} from "@/shared/components/ui";
import { ADMIN_TABS, isTypingTarget, readAdminTab, TAB_HOTKEYS } from "../adminTabs";
import type { AdminTab, PendingJob, ReportedPost } from "../types";
import { AdminJobsTab } from "../components/AdminJobsTab";
import { AdminBroadcastsTab } from "../components/AdminBroadcastsTab";
import { AdminReportsTab } from "../components/AdminReportsTab";
import { AdminMembersTab } from "../components/AdminMembersTab";
import { AdminTeamTab } from "../components/AdminTeamTab";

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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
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
    setSelectedIds([]);
    if (typeof window !== "undefined") {
      const url = `/app/admin#${next}`;
      window.history.replaceState(null, "", url);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else {
      router.replace(`/app/admin#${next}`);
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function selectAllOnTab() {
    if (tab === "jobs") {
      setSelectedIds(pendingJobs.map((j) => j.id));
      return;
    }
    if (tab === "broadcasts") {
      setSelectedIds(pendingBroadcasts.map((s) => s.id));
      return;
    }
    if (tab === "team") {
      setSelectedIds(
        users
          .filter((u) => u.roleStatus === "pending" && u.requestedRole)
          .map((u) => u.id),
      );
    }
  }

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const canBulkModerate = tab === "jobs" || tab === "broadcasts" || tab === "team";
  const pendingRoleUsers = useMemo(
    () => users.filter((u) => u.roleStatus === "pending" && u.requestedRole),
    [users],
  );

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
    let cancelled = false;
    setLoading(true);
    const safety = window.setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, 8000);
    Promise.all([loadUsers(), loadReports(), loadPendingJobs(), loadPendingBroadcasts()])
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load admin");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
        window.clearTimeout(safety);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
    };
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
    if (!token || busyId || bulkBusy) return;
    setBusyId(id);
    setError("");
    try {
      const { session } = await api.setLiveSessionStatus(token, id, next);
      setPendingBroadcasts((prev) => prev.filter((s) => s.id !== session.id));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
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
    if (!token || busyId || bulkBusy) return;
    setBusyId(id);
    setError("");
    try {
      const { job } = await api.setJobStatus(token, id, next);
      setPendingJobs((prev) => prev.filter((j) => j.id !== job.id));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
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
    if (!token || roleBusyId || bulkBusy) return;
    setRoleBusyId(id);
    setError("");
    try {
      const { user: updated } = await api.reviewRoleRequest(token, id, action);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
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

  async function recomputeTrust(id: string) {
    if (!token || roleBusyId || bulkBusy) return;
    setRoleBusyId(id);
    setError("");
    try {
      const { user: updated, trust } = await api.recomputeTrust(token, id);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setStatus(
        `${updated.name}: trust ${trust.score} · ${trust.badge}${
          updated.verified ? " · verified" : ""
        }`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not recompute trust");
    } finally {
      setRoleBusyId(null);
    }
  }

  async function toggleVerified(target: User) {
    if (!token || roleBusyId || bulkBusy) return;
    setRoleBusyId(target.id);
    setError("");
    try {
      const next = !target.verified;
      const { user: updated } = await api.setUserVerified(token, target.id, next, true);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setStatus(
        next
          ? `Verified ${updated.name} (locked)`
          : `Removed verified badge from ${updated.name}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update verified badge");
    } finally {
      setRoleBusyId(null);
    }
  }

  async function bulkModerate(action: "approve" | "reject") {
    if (!token || bulkBusy || !canBulkModerate) return;
    const ids = selectedIds.length
      ? selectedIds
      : tab === "jobs"
        ? pendingJobs.map((j) => j.id)
        : tab === "broadcasts"
          ? pendingBroadcasts.map((s) => s.id)
          : pendingRoleUsers.map((u) => u.id);
    if (!ids.length) {
      setError("Nothing to moderate on this tab.");
      return;
    }
    setBulkBusy(true);
    setError("");
    let ok = 0;
    const failed: string[] = [];
    for (const id of ids) {
      try {
        if (tab === "jobs") {
          const next = action === "approve" ? "approved" : "rejected";
          const { job } = await api.setJobStatus(token, id, next);
          setPendingJobs((prev) => prev.filter((j) => j.id !== job.id));
          ok += 1;
        } else if (tab === "broadcasts") {
          const next = action === "approve" ? "approved" : "rejected";
          const { session } = await api.setLiveSessionStatus(token, id, next);
          setPendingBroadcasts((prev) => prev.filter((s) => s.id !== session.id));
          ok += 1;
        } else {
          const { user: updated } = await api.reviewRoleRequest(token, id, action);
          setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
          ok += 1;
        }
      } catch {
        failed.push(id);
      }
    }
    setSelectedIds(failed);
    setStatus(
      failed.length
        ? `${action === "approve" ? "Approved" : "Rejected"} ${ok}, ${failed.length} failed`
        : `${action === "approve" ? "Approved" : "Rejected"} ${ok} item${ok === 1 ? "" : "s"}`,
    );
    setBulkBusy(false);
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

  function onTeamPendingToggle() {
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
  }

  function onTeamClearFilters() {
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
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (isTypingTarget(e.target) || deleteTarget || loading) return;
      const key = e.key.toLowerCase();

      if (e.key === "?" || (e.shiftKey && key === "/")) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }
      if (key === "escape") {
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
        if (selectedIds.length) {
          setSelectedIds([]);
          return;
        }
      }

      if (TAB_HOTKEYS[e.key]) {
        e.preventDefault();
        goTab(TAB_HOTKEYS[e.key]);
        return;
      }

      if (!canBulkModerate || bulkBusy) return;

      if ((e.ctrlKey || e.metaKey) && key === "a") {
        e.preventDefault();
        selectAllOnTab();
        return;
      }
      if (key === "a" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        void bulkModerate("approve");
        return;
      }
      if (key === "x" || key === "r") {
        e.preventDefault();
        void bulkModerate("reject");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tab,
    selectedIds,
    pendingJobs,
    pendingBroadcasts,
    pendingRoleUsers,
    bulkBusy,
    loading,
    deleteTarget,
    showShortcuts,
    canBulkModerate,
  ]);

  if (!canManageReporters(user)) return null;

  const queueTotal =
    pendingJobs.length + pendingBroadcasts.length + reports.filter((r) => !r.hidden).length;

  const bulkEligibleCount =
    tab === "jobs"
      ? pendingJobs.length
      : tab === "broadcasts"
        ? pendingBroadcasts.length
        : tab === "team"
          ? pendingRoleUsers.length
          : 0;

  return (
    <div className="page-stack admin-desk">
      <PageHeader
        title={activeMeta.title}
        subtitle={activeMeta.subtitle}
        actions={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setShowShortcuts((v) => !v)}
            aria-expanded={showShortcuts}
          >
            Shortcuts (?)
          </Button>
        }
      />

      {showShortcuts && (
        <Banner tone="info" size="sm" title="Keyboard shortcuts">
          <ul className="admin-shortcuts-list">
            <li>
              <kbd>1</kbd>–<kbd>5</kbd> switch tabs (Jobs → Team)
            </li>
            <li>
              <kbd>Ctrl</kbd>+<kbd>A</kbd> select all pending on this tab
            </li>
            <li>
              <kbd>A</kbd> approve selected (or all pending if none selected)
            </li>
            <li>
              <kbd>X</kbd> / <kbd>R</kbd> reject selected (or all pending)
            </li>
            <li>
              <kbd>Esc</kbd> clear selection / close this help
            </li>
          </ul>
        </Banner>
      )}

      {error && (
        <Banner tone="danger" size="sm" title="Admin">
          {error}
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      {canBulkModerate && bulkEligibleCount > 0 && (
        <div className="admin-bulk-bar" role="toolbar" aria-label="Bulk moderation">
          <span className="meta !mt-0">
            {selectedIds.length
              ? `${selectedIds.length} selected`
              : `${bulkEligibleCount} pending — select or press A to approve all`}
          </span>
          <div className="admin-bulk-actions">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy || !bulkEligibleCount}
              onClick={() => selectAllOnTab()}
            >
              Select all
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy || !selectedIds.length}
              onClick={() => setSelectedIds([])}
            >
              Clear
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={bulkBusy || !bulkEligibleCount}
              onClick={() => void bulkModerate("approve")}
            >
              {bulkBusy ? "Working…" : "Approve"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy || !bulkEligibleCount}
              onClick={() => void bulkModerate("reject")}
            >
              Reject
            </Button>
          </div>
        </div>
      )}

      <div className="admin-tab-strip" role="tablist" aria-label="Admin sections">
        {ADMIN_TABS.map((item) => {
          const count =
            item.countKey != null ? tabCounts[item.countKey] : item.id === "members" ? "+" : null;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              id={`admin-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`admin-panel-${item.id}`}
              tabIndex={active ? 0 : -1}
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
            <div id="admin-panel-jobs" role="tabpanel" aria-labelledby="admin-tab-jobs">
              <AdminJobsTab
                pendingJobs={pendingJobs}
                selectedSet={selectedSet}
                bulkBusy={bulkBusy}
                busyId={busyId}
                onToggleSelected={toggleSelected}
                onReview={(id, next) => void reviewJob(id, next)}
                onRefresh={() => void loadPendingJobs()}
              />
            </div>
          )}

          {tab === "broadcasts" && (
            <div
              id="admin-panel-broadcasts"
              role="tabpanel"
              aria-labelledby="admin-tab-broadcasts"
            >
              <AdminBroadcastsTab
                pendingBroadcasts={pendingBroadcasts}
                selectedSet={selectedSet}
                bulkBusy={bulkBusy}
                busyId={busyId}
                onToggleSelected={toggleSelected}
                onReview={(id, next) => void reviewBroadcast(id, next)}
                onRefresh={() => void loadPendingBroadcasts()}
              />
            </div>
          )}

          {tab === "reports" && (
            <div id="admin-panel-reports" role="tabpanel" aria-labelledby="admin-tab-reports">
              <AdminReportsTab
                reports={reports}
                onRefresh={() => void loadReports()}
                onHide={(postId, hidden) => void hideReported(postId, hidden)}
                onAskDelete={askDeleteReported}
              />
            </div>
          )}

          {tab === "members" && (
            <div id="admin-panel-members" role="tabpanel" aria-labelledby="admin-tab-members">
              <AdminMembersTab
                form={form}
                setForm={setForm}
                user={user}
                busy={busy}
                onSubmit={(e) => void onCreate(e)}
              />
            </div>
          )}

          {tab === "team" && (
            <div id="admin-panel-team" role="tabpanel" aria-labelledby="admin-tab-team">
            <AdminTeamTab
              users={users}
              currentUser={user}
              q={q}
              setQ={setQ}
              roleFilter={roleFilter}
              setRoleFilter={setRoleFilter}
              districtFilter={districtFilter}
              setDistrictFilter={setDistrictFilter}
              mandalFilter={mandalFilter}
              setMandalFilter={setMandalFilter}
              villageFilter={villageFilter}
              setVillageFilter={setVillageFilter}
              pendingOnly={pendingOnly}
              selectedSet={selectedSet}
              bulkBusy={bulkBusy}
              roleBusyId={roleBusyId}
              onLoadUsers={(search) => void loadUsers(search)}
              onPendingToggle={onTeamPendingToggle}
              onClearFilters={onTeamClearFilters}
              onToggleSelected={toggleSelected}
              onReviewRoleRequest={(id, action) => void reviewRoleRequest(id, action)}
              onRecomputeTrust={(id) => void recomputeTrust(id)}
              onToggleVerified={(target) => void toggleVerified(target)}
              onChangeRole={(id, role) => void changeRole(id, role)}
            />
            </div>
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