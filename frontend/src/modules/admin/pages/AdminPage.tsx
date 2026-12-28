"use client";

import "@/styles/05-feed.css";
import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type CivicReport, type LiveSession, type User } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { canManageReporters, roleLabel } from "@/shared/utils/roles";
import {
  Banner,
  Button,
  ConfirmDialog,
  LoadMoreBar,
  PageHeader,
  Panel,
  Skeleton,
  Toast,
} from "@/shared/components/ui";
import { ADMIN_TABS, isTypingTarget, readAdminTab, TAB_HOTKEYS } from "../adminTabs";
import type { AdminTab, PendingJob, ReportedPost } from "../types";
import { openHashOnSamePage } from "@/shared/utils/samePageHash";
import { AdminHub } from "../components/AdminHub";
import { AdminJobsTab } from "../components/AdminJobsTab";
import { AdminBroadcastsTab } from "../components/AdminBroadcastsTab";
import { AdminReportsTab, type PendingAppeal } from "../components/AdminReportsTab";
import { AdminCivicTab } from "../components/AdminCivicTab";
import {
  AdminClassifiedsTab,
  type ClassifiedFlag,
  type PendingClassified,
} from "../components/AdminClassifiedsTab";
import { AdminMembersTab } from "../components/AdminMembersTab";
import { AdminTeamTab } from "../components/AdminTeamTab";
import { detailsFilled } from "../components/AdminUserProfile";
import { AdminAlertsTab, type AdminAlert } from "../components/AdminAlertsTab";
import { AdminEventsTab, type AdminEvent } from "../components/AdminEventsTab";
import { AdminCirclesTab, type AdminCircle } from "../components/AdminCirclesTab";
import { AdminChatTab, type AdminChatReport } from "../components/AdminChatTab";
import { AdminAuditTab, type AdminAuditEvent } from "../components/AdminAuditTab";
import { AdminInsightsTab } from "../components/AdminInsightsTab";
import { AdminPayoutsTab } from "../components/AdminPayoutsTab";
import { AdminAdsTab } from "../components/AdminAdsTab";

type DeskPage = { nextCursor: string | null; hasMore: boolean };

function withCursor(query: string, cursor?: string | null) {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function pageMeta(data: { nextCursor?: string | null; hasMore?: boolean }): DeskPage {
  return {
    nextCursor: data.nextCursor || null,
    hasMore: Boolean(data.hasMore && data.nextCursor),
  };
}

function appendUnique<T extends { id: string }>(prev: T[], next: T[]) {
  const seen = new Set(prev.map((item) => item.id));
  return [...prev, ...next.filter((item) => !seen.has(item.id))];
}

function adminCivicStatus(locale: Locale, status: string) {
  if (status === "in_progress") return t(locale, "inProgress");
  if (status === "open" || status === "resolved" || status === "closed") {
    return t(locale, status);
  }
  return status.replace("_", " ");
}

export default function AdminPage() {
  const { token, user, locale } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("jobs");
  // No #section in the URL: phones show the hub, wider screens show the first tab
  const [hub, setHub] = useState(true);
  const deskRef = useRef<HTMLDivElement>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<ReportedPost[]>([]);
  const [pendingJobs, setPendingJobs] = useState<PendingJob[]>([]);
  const [pendingBroadcasts, setPendingBroadcasts] = useState<LiveSession[]>([]);
  const [civicReports, setCivicReports] = useState<CivicReport[]>([]);
  const [pendingClassifieds, setPendingClassifieds] = useState<PendingClassified[]>([]);
  const [classifiedFlags, setClassifiedFlags] = useState<ClassifiedFlag[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminAlert[]>([]);
  const [adminEvents, setAdminEvents] = useState<AdminEvent[]>([]);
  const [adminCircles, setAdminCircles] = useState<AdminCircle[]>([]);
  const [chatReports, setChatReports] = useState<AdminChatReport[]>([]);
  const [auditEvents, setAuditEvents] = useState<AdminAuditEvent[]>([]);
  const [appeals, setAppeals] = useState<PendingAppeal[]>([]);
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
  const [deskPages, setDeskPages] = useState<Record<string, DeskPage>>({});
  const [loadingMoreKey, setLoadingMoreKey] = useState<string | null>(null);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  // People about to be approved in bulk while some still have missing details
  const [bulkMissing, setBulkMissing] = useState<{ n: number; total: number } | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ postId: string; title: string } | null>(
    null,
  );
  const [deleteAccountTarget, setDeleteAccountTarget] = useState<User | null>(null);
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
      setHub(!window.location.hash);
      setSelectedIds([]);
    }
    syncTab();
    window.addEventListener("hashchange", syncTab);
    return () => window.removeEventListener("hashchange", syncTab);
  }, []);

  useEffect(() => {
    deskRef.current?.scrollTo({ top: 0 });
  }, [hub]);

  // Below desktop width the strip can scroll sideways; keep the open tab in view
  useEffect(() => {
    const button = document.getElementById(`admin-tab-${tab}`);
    const strip = button?.parentElement;
    if (!button || !strip) return;
    const b = button.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    strip.scrollTo({ left: strip.scrollLeft + b.left - s.left - (s.width - b.width) / 2 });
  }, [tab, loading]);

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
          .filter(
            (u) =>
              (user?.role === "super_admin" && u.accountStatus === "pending") ||
              (u.accountStatus !== "pending" && u.roleStatus === "pending" && u.requestedRole),
          )
          .map((u) => u.id),
      );
    }
  }

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const canBulkModerate = tab === "jobs" || tab === "broadcasts" || tab === "team";
  const pendingRoleUsers = useMemo(
    () =>
      users.filter(
        (u) =>
          u.accountStatus === "pending" ||
          (u.roleStatus === "pending" && u.requestedRole),
      ),
    [users],
  );

  const activeMeta = useMemo(
    () => ADMIN_TABS.find((item) => item.id === tab) || ADMIN_TABS[0],
    [tab],
  );

  const tabCounts = {
    jobs: pendingJobs.length,
    broadcasts: pendingBroadcasts.length,
    civic: civicReports.filter((r) => r.status === "open" || r.status === "in_progress").length,
    classifieds: pendingClassifieds.length + classifiedFlags.length,
    alerts: adminAlerts.filter((a) => !a.hidden).length,
    events: adminEvents.filter((e) => !e.hidden).length,
    chat: chatReports.filter((r) => !r.deleted).length,
    reports: reports.length,
  };

  function rememberPage(key: string, data: { nextCursor?: string | null; hasMore?: boolean }) {
    setDeskPages((prev) => ({ ...prev, [key]: pageMeta(data) }));
  }

  function buildUserQuery(search = q, pending = pendingOnly) {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (roleFilter) params.set("role", roleFilter);
    if (districtFilter.trim()) params.set("district", districtFilter.trim());
    if (mandalFilter.trim()) params.set("mandal", mandalFilter.trim());
    if (villageFilter.trim()) params.set("village", villageFilter.trim());
    if (pending) params.set("pendingRole", "1");
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }

  async function loadUsers(search = q, pending = pendingOnly) {
    if (!token) return;
    const data = await api.adminUsers(token, buildUserQuery(search, pending));
    setUsers(data.users);
    rememberPage("users", data);
  }

  async function loadReports() {
    if (!token) return;
    const data = await api.adminReports(token);
    setReports(data.reports);
    rememberPage("reports", data);
    const appealData = await api.adminAppeals(token);
    setAppeals(appealData.appeals);
    rememberPage("appeals", appealData);
  }

  async function loadPendingJobs() {
    if (!token) return;
    const data = await api.adminJobs(token, "?status=pending");
    setPendingJobs(data.jobs as PendingJob[]);
    rememberPage("jobs", data);
  }

  async function loadPendingBroadcasts() {
    if (!token) return;
    const data = await api.adminLiveSessions(token, "?status=pending");
    setPendingBroadcasts(data.sessions);
    rememberPage("broadcasts", data);
  }

  async function loadCivicReports() {
    if (!token) return;
    const data = await api.adminCivic(token, "?status=all");
    setCivicReports(data.reports);
    rememberPage("civic", data);
  }

  async function loadClassifiedsDesk() {
    if (!token) return;
    const [pending, flags] = await Promise.all([
      api.adminClassifieds(token, "?status=pending"),
      api.adminClassifiedReports(token),
    ]);
    setPendingClassifieds(pending.classifieds);
    setClassifiedFlags(flags.reports);
    rememberPage("classifieds", pending);
    rememberPage("classifiedFlags", flags);
  }

  async function loadAlertsDesk() {
    if (!token) return;
    const data = await api.adminAlerts(token);
    setAdminAlerts(data.alerts);
    rememberPage("alerts", data);
  }

  async function loadEventsDesk() {
    if (!token) return;
    const data = await api.adminEvents(token);
    setAdminEvents(data.events);
    rememberPage("events", data);
  }

  async function loadCirclesDesk() {
    if (!token) return;
    const data = await api.adminCircles(token);
    setAdminCircles(data.circles);
    rememberPage("circles", data);
  }

  async function loadChatDesk() {
    if (!token) return;
    const data = await api.adminChatReports(token);
    setChatReports(data.reports);
    rememberPage("chat", data);
  }

  async function loadAuditDesk() {
    if (!token) return;
    const data = await api.adminAudit(token);
    setAuditEvents(data.events);
    rememberPage("audit", data);
  }

  async function loadMoreDesk(key: string) {
    const page = deskPages[key];
    if (!token || !page?.hasMore || !page.nextCursor || loadingMoreKey) return;
    const cursor = page.nextCursor;
    setLoadingMoreKey(key);
    setError("");
    try {
      if (key === "users") {
        const data = await api.adminUsers(token, withCursor(buildUserQuery(), cursor));
        setUsers((prev) => appendUnique(prev, data.users));
        rememberPage("users", data);
        return;
      }
      if (key === "reports") {
        const data = await api.adminReports(token, withCursor("", cursor));
        setReports((prev) => {
          const seen = new Set(prev.map((item) => item.postId));
          return [...prev, ...data.reports.filter((item) => !seen.has(item.postId))];
        });
        rememberPage("reports", data);
        return;
      }
      if (key === "appeals") {
        const data = await api.adminAppeals(token, withCursor("", cursor));
        setAppeals((prev) => appendUnique(prev, data.appeals));
        rememberPage("appeals", data);
        return;
      }
      if (key === "jobs") {
        const data = await api.adminJobs(token, withCursor("?status=pending", cursor));
        setPendingJobs((prev) => appendUnique(prev, data.jobs as PendingJob[]));
        rememberPage("jobs", data);
        return;
      }
      if (key === "broadcasts") {
        const data = await api.adminLiveSessions(token, withCursor("?status=pending", cursor));
        setPendingBroadcasts((prev) => appendUnique(prev, data.sessions));
        rememberPage("broadcasts", data);
        return;
      }
      if (key === "civic") {
        const data = await api.adminCivic(token, withCursor("?status=all", cursor));
        setCivicReports((prev) => appendUnique(prev, data.reports));
        rememberPage("civic", data);
        return;
      }
      if (key === "classifieds") {
        const data = await api.adminClassifieds(token, withCursor("?status=pending", cursor));
        setPendingClassifieds((prev) => appendUnique(prev, data.classifieds));
        rememberPage("classifieds", data);
        return;
      }
      if (key === "classifiedFlags") {
        const data = await api.adminClassifiedReports(token, withCursor("", cursor));
        setClassifiedFlags((prev) => appendUnique(prev, data.reports));
        rememberPage("classifiedFlags", data);
        return;
      }
      if (key === "alerts") {
        const data = await api.adminAlerts(token, withCursor("", cursor));
        setAdminAlerts((prev) => appendUnique(prev, data.alerts));
        rememberPage("alerts", data);
        return;
      }
      if (key === "events") {
        const data = await api.adminEvents(token, withCursor("", cursor));
        setAdminEvents((prev) => appendUnique(prev, data.events));
        rememberPage("events", data);
        return;
      }
      if (key === "circles") {
        const data = await api.adminCircles(token, withCursor("", cursor));
        setAdminCircles((prev) => appendUnique(prev, data.circles));
        rememberPage("circles", data);
        return;
      }
      if (key === "chat") {
        const data = await api.adminChatReports(token, withCursor("", cursor));
        setChatReports((prev) => appendUnique(prev, data.reports));
        rememberPage("chat", data);
        return;
      }
      if (key === "audit") {
        const data = await api.adminAudit(token, withCursor("", cursor));
        setAuditEvents((prev) => appendUnique(prev, data.events));
        rememberPage("audit", data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadAdmin"));
    } finally {
      setLoadingMoreKey(null);
    }
  }

  function deskHasMore(key: string) {
    return Boolean(deskPages[key]?.hasMore);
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
    Promise.all([
      loadUsers(),
      loadReports(),
      loadPendingJobs(),
      loadPendingBroadcasts(),
      loadCivicReports(),
      loadClassifiedsDesk(),
      loadAlertsDesk(),
      loadEventsDesk(),
      loadCirclesDesk(),
      loadChatDesk(),
      loadAuditDesk(),
    ])
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t(locale, "couldNotLoadAdmin"));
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
      setStatus(tf(locale, "newJobRequest", { title: job.title }));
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
        tf(locale, session.kind === "press_meet" ? "newPressMeetRequest" : "newLiveRequest", {
          title: session.title,
        }),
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
  }, [locale]);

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
          ? session.kind === "press_meet"
            ? tf(locale, "approvedPressMeet", { title: session.title })
            : tf(locale, "approvedLiveNamed", { title: session.title })
          : tf(locale, "rejectedNamed", { title: session.title }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateBroadcast"));
    } finally {
      setBusyId(null);
    }
  }

  async function reviewClassified(id: string, next: "approved" | "rejected") {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const { classified } = await api.setClassifiedStatus(token, id, next);
      setPendingClassifieds((prev) => prev.filter((item) => item.id !== classified.id));
      if (next === "rejected") {
        setClassifiedFlags((prev) =>
          prev.map((flag) =>
            flag.listingId === classified.id ? { ...flag, status: "rejected" } : flag,
          ),
        );
      }
      setStatus(
        next === "approved"
          ? tf(locale, "approvedListing", { title: classified.title })
          : tf(locale, "rejectedListing", { title: classified.title }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateListing"));
    } finally {
      setBusyId(null);
    }
  }

  async function reviewCivic(id: string, next: string) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const { report } = await api.updateCivicStatus(token, id, next);
      setCivicReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, ...report } : r)));
      setStatus(tf(locale, "civicStatusTo", { status: adminCivicStatus(locale, report.status) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateCivic"));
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
          ? tf(locale, "approvedJob", { title: job.title })
          : tf(locale, "rejectedJob", { title: job.title }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateJob"));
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
      setStatus(tf(locale, "addedRole", { role: roleLabel(created.role, locale), name: created.name }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotAddMember"));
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
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setStatus(tf(locale, "nowRole", { name: updated.name, role: roleLabel(updated.role, locale) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateRole"));
    } finally {
      setRoleBusyId(null);
    }
  }

  async function reviewAccountApproval(id: string, action: "approve" | "reject") {
    if (!token || roleBusyId || bulkBusy) return;
    setRoleBusyId(id);
    setError("");
    try {
      const { user: updated } = await api.reviewAccountApproval(token, id, action);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setStatus(
        action === "approve"
          ? tf(locale, "accountApprovedNamed", { name: updated.name })
          : tf(locale, "accountRejectedNamed", { name: updated.name }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReviewAccount"));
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
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setStatus(
        action === "approve"
          ? tf(locale, "approvedAs", { name: updated.name, role: roleLabel(updated.role, locale) })
          : tf(locale, "rejectedRoleRequest", { name: updated.name }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReviewRole"));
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
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setStatus(
        tf(locale, updated.verified ? "trustRecomputedVerified" : "trustRecomputed", {
          name: updated.name,
          score: trust.score,
          badge: trust.badge,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotRecomputeTrust"));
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
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setStatus(
        next
          ? tf(locale, "verifiedLockedNamed", { name: updated.name })
          : tf(locale, "unverifiedNamed", { name: updated.name }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateVerified"));
    } finally {
      setRoleBusyId(null);
    }
  }

  async function setAlertHidden(id: string, hidden: boolean) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api.setAlertHidden(token, id, hidden);
      setAdminAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, hidden } : a)));
      setStatus(hidden ? t(locale, "alertHidden") : t(locale, "alertRestored"));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateAlert"));
    } finally {
      setBusyId(null);
    }
  }

  async function removeAlert(id: string) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api.deleteAlert(token, id);
      setAdminAlerts((prev) => prev.filter((a) => a.id !== id));
      setStatus(t(locale, "alertDeleted"));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteAlert"));
    } finally {
      setBusyId(null);
    }
  }

  async function setEventHidden(id: string, hidden: boolean) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api.setEventHidden(token, id, hidden);
      setAdminEvents((prev) => prev.map((event) => (event.id === id ? { ...event, hidden } : event)));
      setStatus(hidden ? t(locale, "eventHidden") : t(locale, "eventRestored"));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateEventAdmin"));
    } finally {
      setBusyId(null);
    }
  }

  async function removeEvent(id: string) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api.deleteAdminEvent(token, id);
      setAdminEvents((prev) => prev.filter((event) => event.id !== id));
      setStatus(t(locale, "eventDeleted"));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteEvent"));
    } finally {
      setBusyId(null);
    }
  }

  async function patchCircle(id: string, next: { verified?: boolean; hidden?: boolean }) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const updated = await api.patchAdminCircle(token, id, next);
      setAdminCircles((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, verified: updated.verified, hidden: updated.hidden } : c,
        ),
      );
      setStatus(t(locale, "circleUpdated"));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateCircle"));
    } finally {
      setBusyId(null);
    }
  }

  async function hideChatReport(id: string) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api.hideChatReport(token, id);
      setChatReports((prev) =>
        prev.map((r) => (r.id === id ? { ...r, deleted: true, body: "" } : r)),
      );
      setStatus(t(locale, "messageHidden"));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotHideMessage"));
    } finally {
      setBusyId(null);
    }
  }

  async function deleteAccount(target: User) {
    if (!token || roleBusyId || bulkBusy || user?.role !== "super_admin") return;
    setRoleBusyId(target.id);
    setError("");
    try {
      await api.adminDeleteUser(token, target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setDeleteAccountTarget(null);
      setStatus(tf(locale, "accountDeletedNamed", { name: target.name }));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteAccount"));
    } finally {
      setRoleBusyId(null);
    }
  }

  async function toggleBan(target: User) {
    if (!token || roleBusyId || bulkBusy) return;
    setRoleBusyId(target.id);
    setError("");
    try {
      const next = !target.banned;
      const { user: updated } = await api.setUserBanned(
        token,
        target.id,
        next,
        next ? "Banned from the admin desk" : undefined,
      );
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setStatus(next ? tf(locale, "bannedNamed", { name: updated.name }) : tf(locale, "unbannedNamed", { name: updated.name }));
      void loadAuditDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateBan"));
    } finally {
      setRoleBusyId(null);
    }
  }

  async function bulkModerate(action: "approve" | "reject", confirmed = false) {
    if (!token || bulkBusy || !canBulkModerate) return;
    const ids = selectedIds.length
      ? selectedIds
      : tab === "jobs"
        ? pendingJobs.map((j) => j.id)
        : tab === "broadcasts"
          ? pendingBroadcasts.map((s) => s.id)
          : pendingRoleUsers.map((u) => u.id);
    if (!ids.length) {
      setError(t(locale, "nothingToModerate"));
      return;
    }
    if (tab === "team" && action === "approve" && !confirmed) {
      const incomplete = users.filter(
        (u) =>
          ids.includes(u.id) &&
          u.accountStatus !== "pending" &&
          detailsFilled(u).missing.length,
      ).length;
      if (incomplete) {
        setBulkMissing({ n: incomplete, total: ids.length });
        return;
      }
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
          const target = users.find((u) => u.id === id);
          if (target?.accountStatus === "pending") {
            if (user?.role !== "super_admin") throw new Error("super admin required");
            const { user: updated } = await api.reviewAccountApproval(token, id, action);
            setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
          } else {
            const { user: updated } = await api.reviewRoleRequest(token, id, action);
            setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
          }
          ok += 1;
        }
      } catch {
        failed.push(id);
      }
    }
    setSelectedIds(failed);
    setStatus(
      failed.length
        ? tf(locale, "bulkResultFailed", {
            action: t(locale, action === "approve" ? "sessionApproved" : "sessionRejected"),
            ok,
            failed: failed.length,
          })
        : tf(locale, "bulkResult", {
            action: t(locale, action === "approve" ? "sessionApproved" : "sessionRejected"),
            n: ok,
          }),
    );
    setBulkBusy(false);
  }

  async function reviewAppeal(id: string, action: "accept" | "reject") {
    if (!token) return;
    setError("");
    try {
      await api.reviewAppeal(token, id, action);
      setAppeals((prev) => prev.filter((a) => a.id !== id));
      setStatus(action === "accept" ? t(locale, "appealAccepted") : t(locale, "appealKeptHidden"));
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReviewAppeal"));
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
      setStatus(res.hidden ? tf(locale, "hiddenNamed", { title: res.title }) : tf(locale, "restoredNamed", { title: res.title }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdatePost"));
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
      setStatus(tf(locale, "deletedNamed", { title: deleteTarget.title }));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeletePostAdmin"));
    } finally {
      setBusy(false);
    }
  }

  function onTeamPendingToggle() {
    const next = !pendingOnly;
    setPendingOnly(next);
    void loadUsers(q, next).catch((err) =>
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadPeople")),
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
      rememberPage("users", data);
    })();
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (isTypingTarget(e.target) || deleteTarget || deleteAccountTarget || bulkMissing || loading) return;
      // Bulk approve / reject keys must not fire behind an open profile
      if (document.querySelector("dialog[open]")) return;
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
    deleteAccountTarget,
    bulkMissing,
    showShortcuts,
    canBulkModerate,
  ]);

  if (!canManageReporters(user)) return null;

  const queueTotal =
    pendingJobs.length +
    pendingBroadcasts.length +
    civicReports.filter((r) => r.status === "open" || r.status === "in_progress").length +
    pendingClassifieds.length +
    classifiedFlags.length +
    chatReports.filter((r) => !r.deleted).length +
    reports.filter((r) => !r.hidden).length;

  const bulkEligibleCount =
    tab === "jobs"
      ? pendingJobs.length
      : tab === "broadcasts"
        ? pendingBroadcasts.length
        : tab === "team"
          ? pendingRoleUsers.length
          : 0;

  return (
    <div ref={deskRef} className={`page-stack admin-desk ${hub ? "is-hub" : ""}`}>
      {hub && (
        <AdminHub
          locale={locale}
          loading={loading}
          counts={{ ...tabCounts, team: pendingRoleUsers.length }}
          onOpen={(id) => openHashOnSamePage(`/app/admin#${id}`)}
          isSuperAdmin={isSuperAdmin}
        />
      )}
      <PageHeader
        title={t(locale, activeMeta.titleKey)}
        subtitle={t(locale, activeMeta.subtitleKey)}
        actions={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setShowShortcuts((v) => !v)}
            aria-expanded={showShortcuts}
          >
            {t(locale, "shortcuts")}
          </Button>
        }
      />

      {user?.role === "admin" && user.location?.district && (
        <Banner tone="info" size="sm" title={t(locale, "adminScopeTitle")}>
          {tf(locale, "adminScopeNote", { district: user.location.district })}
        </Banner>
      )}

      {showShortcuts && (
        <Banner tone="info" size="sm" title={t(locale, "keyboardShortcuts")}>
          <ul className="admin-shortcuts-list">
            <li>
              <kbd>1</kbd>–<kbd>5</kbd> {t(locale, "shortcutTabsRange")}
            </li>
            <li>
              <kbd>Ctrl</kbd>+<kbd>A</kbd> {t(locale, "shortcutSelectAll")}
            </li>
            <li>
              <kbd>A</kbd> {t(locale, "shortcutApprove")}
            </li>
            <li>
              <kbd>X</kbd> / <kbd>R</kbd> {t(locale, "shortcutReject")}
            </li>
            <li>
              <kbd>Esc</kbd> {t(locale, "shortcutEsc")}
            </li>
          </ul>
        </Banner>
      )}

      {error && (
        <Banner tone="danger" size="sm" title={t(locale, "admin")}>
          {error}
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      {canBulkModerate && bulkEligibleCount > 0 && (
        <div className="admin-bulk-bar" role="toolbar" aria-label={t(locale, "bulkModeration")}>
          <span className="meta !mt-0">
            {selectedIds.length ? (
              tf(locale, "selectedCount", { n: selectedIds.length })
            ) : (
              <>
                <span className="admin-key-hint">
                  {tf(locale, "pendingApproveAll", { n: bulkEligibleCount })}
                </span>
                <span className="admin-touch-hint">
                  {bulkEligibleCount} {t(locale, "pending")}
                </span>
              </>
            )}
          </span>
          <div className="admin-bulk-actions">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy || !bulkEligibleCount}
              onClick={() => selectAllOnTab()}
            >
              {t(locale, "selectAll")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy || !selectedIds.length}
              onClick={() => setSelectedIds([])}
            >
              {t(locale, "clear")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={bulkBusy || !bulkEligibleCount}
              onClick={() => void bulkModerate("approve")}
            >
              {bulkBusy ? t(locale, "working") : `${t(locale, "approve")} (${selectedIds.length || bulkEligibleCount})`}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy || !bulkEligibleCount}
              onClick={() => void bulkModerate("reject")}
            >
              {`${t(locale, "reject")} (${selectedIds.length || bulkEligibleCount})`}
            </Button>
          </div>
        </div>
      )}

      <div className="admin-tab-strip" role="tablist" aria-label={t(locale, "adminSections")}>
        {ADMIN_TABS.filter((item) => isSuperAdmin || !item.superAdminOnly).map((item) => {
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
              <span>{t(locale, item.labelKey)}</span>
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
                locale={locale}
                pendingJobs={pendingJobs}
                selectedSet={selectedSet}
                bulkBusy={bulkBusy}
                busyId={busyId}
                onToggleSelected={toggleSelected}
                onReview={(id, next) => void reviewJob(id, next)}
                onRefresh={() => void loadPendingJobs()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("jobs")}
                loading={loadingMoreKey === "jobs"}
                onLoadMore={() => void loadMoreDesk("jobs")}
                locale={locale}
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
                locale={locale}
                pendingBroadcasts={pendingBroadcasts}
                selectedSet={selectedSet}
                bulkBusy={bulkBusy}
                busyId={busyId}
                onToggleSelected={toggleSelected}
                onReview={(id, next) => void reviewBroadcast(id, next)}
                onRefresh={() => void loadPendingBroadcasts()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("broadcasts")}
                loading={loadingMoreKey === "broadcasts"}
                onLoadMore={() => void loadMoreDesk("broadcasts")}
                locale={locale}
              />
            </div>
          )}

          {tab === "civic" && (
            <div id="admin-panel-civic" role="tabpanel" aria-labelledby="admin-tab-civic">
              <AdminCivicTab
                locale={locale}
                reports={civicReports}
                busyId={busyId}
                onStatus={(id, next) => void reviewCivic(id, next)}
                onRefresh={() => void loadCivicReports()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("civic")}
                loading={loadingMoreKey === "civic"}
                onLoadMore={() => void loadMoreDesk("civic")}
                locale={locale}
              />
            </div>
          )}

          {tab === "classifieds" && (
            <div
              id="admin-panel-classifieds"
              role="tabpanel"
              aria-labelledby="admin-tab-classifieds"
            >
              <AdminClassifiedsTab
                locale={locale}
                pending={pendingClassifieds}
                flags={classifiedFlags}
                busyId={busyId}
                onReview={(id, next) => void reviewClassified(id, next)}
                onRefresh={() => void loadClassifiedsDesk()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("classifieds")}
                loading={loadingMoreKey === "classifieds"}
                onLoadMore={() => void loadMoreDesk("classifieds")}
                locale={locale}
              />
              <LoadMoreBar
                hasMore={deskHasMore("classifiedFlags")}
                loading={loadingMoreKey === "classifiedFlags"}
                onLoadMore={() => void loadMoreDesk("classifiedFlags")}
                locale={locale}
              />
            </div>
          )}

          {tab === "alerts" && (
            <div id="admin-panel-alerts" role="tabpanel" aria-labelledby="admin-tab-alerts">
              <AdminAlertsTab
                locale={locale}
                alerts={adminAlerts}
                busyId={busyId}
                onHidden={(id, hidden) => void setAlertHidden(id, hidden)}
                onDelete={(id) => void removeAlert(id)}
                onRefresh={() => void loadAlertsDesk()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("alerts")}
                loading={loadingMoreKey === "alerts"}
                onLoadMore={() => void loadMoreDesk("alerts")}
                locale={locale}
              />
            </div>
          )}

          {tab === "events" && (
            <div id="admin-panel-events" role="tabpanel" aria-labelledby="admin-tab-events">
              <AdminEventsTab
                locale={locale}
                events={adminEvents}
                busyId={busyId}
                onHidden={(id, hidden) => void setEventHidden(id, hidden)}
                onDelete={(id) => void removeEvent(id)}
                onRefresh={() => void loadEventsDesk()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("events")}
                loading={loadingMoreKey === "events"}
                onLoadMore={() => void loadMoreDesk("events")}
                locale={locale}
              />
            </div>
          )}

          {tab === "circles" && (
            <div id="admin-panel-circles" role="tabpanel" aria-labelledby="admin-tab-circles">
              <AdminCirclesTab
                locale={locale}
                circles={adminCircles}
                busyId={busyId}
                onPatch={(id, next) => void patchCircle(id, next)}
                onRefresh={() => void loadCirclesDesk()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("circles")}
                loading={loadingMoreKey === "circles"}
                onLoadMore={() => void loadMoreDesk("circles")}
                locale={locale}
              />
            </div>
          )}

          {tab === "chat" && (
            <div id="admin-panel-chat" role="tabpanel" aria-labelledby="admin-tab-chat">
              <AdminChatTab
                locale={locale}
                reports={chatReports}
                busyId={busyId}
                onHide={(id) => void hideChatReport(id)}
                onRefresh={() => void loadChatDesk()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("chat")}
                loading={loadingMoreKey === "chat"}
                onLoadMore={() => void loadMoreDesk("chat")}
                locale={locale}
              />
            </div>
          )}

          {tab === "reports" && (
            <div id="admin-panel-reports" role="tabpanel" aria-labelledby="admin-tab-reports">
              <AdminReportsTab
                locale={locale}
                reports={reports}
                appeals={appeals}
                onRefresh={() => void loadReports()}
                onHide={(postId, hidden) => void hideReported(postId, hidden)}
                onAskDelete={askDeleteReported}
                onAppeal={(id, action) => void reviewAppeal(id, action)}
              />
              <LoadMoreBar
                hasMore={deskHasMore("reports")}
                loading={loadingMoreKey === "reports"}
                onLoadMore={() => void loadMoreDesk("reports")}
                locale={locale}
              />
              <LoadMoreBar
                hasMore={deskHasMore("appeals")}
                loading={loadingMoreKey === "appeals"}
                onLoadMore={() => void loadMoreDesk("appeals")}
                locale={locale}
              />
            </div>
          )}

          {tab === "members" && (
            <div id="admin-panel-members" role="tabpanel" aria-labelledby="admin-tab-members">
              <AdminMembersTab
                locale={locale}
                form={form}
                setForm={setForm}
                user={user}
                busy={busy}
                onSubmit={(e) => void onCreate(e)}
              />
            </div>
          )}

          {tab === "audit" && (
            <div id="admin-panel-audit" role="tabpanel" aria-labelledby="admin-tab-audit">
              <AdminAuditTab
                locale={locale}
                events={auditEvents}
                onRefresh={() => void loadAuditDesk()}
              />
              <LoadMoreBar
                hasMore={deskHasMore("audit")}
                loading={loadingMoreKey === "audit"}
                onLoadMore={() => void loadMoreDesk("audit")}
                locale={locale}
              />
            </div>
          )}

          {tab === "payouts" && token && (
            <div id="admin-panel-payouts" role="tabpanel" aria-labelledby="admin-tab-payouts">
              <AdminPayoutsTab locale={locale} token={token} isSuperAdmin={isSuperAdmin} />
            </div>
          )}

          {tab === "ads" && isSuperAdmin && token && (
            <div id="admin-panel-ads" role="tabpanel" aria-labelledby="admin-tab-ads">
              <AdminAdsTab locale={locale} token={token} />
            </div>
          )}

          {tab === "insights" && isSuperAdmin && token && (
            <div id="admin-panel-insights" role="tabpanel" aria-labelledby="admin-tab-insights">
              <AdminInsightsTab locale={locale} token={token} />
            </div>
          )}

          {tab === "team" && (
            <div id="admin-panel-team" role="tabpanel" aria-labelledby="admin-tab-team">
            <AdminTeamTab
              locale={locale}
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
              error={error}
              onLoadUsers={(search) => void loadUsers(search)}
              onPendingToggle={onTeamPendingToggle}
              onClearFilters={onTeamClearFilters}
              onToggleSelected={toggleSelected}
              onReviewRoleRequest={(id, action) => void reviewRoleRequest(id, action)}
              onReviewAccountApproval={(id, action) => void reviewAccountApproval(id, action)}
              onRecomputeTrust={(id) => void recomputeTrust(id)}
              onToggleVerified={(target) => void toggleVerified(target)}
              onToggleBan={(target) => void toggleBan(target)}
              onDeleteAccount={(target) => setDeleteAccountTarget(target)}
              onConfirmDeleteAccount={(target) => void deleteAccount(target)}
              onChangeRole={(id, role) => void changeRole(id, role)}
            />
              <LoadMoreBar
                hasMore={deskHasMore("users")}
                loading={loadingMoreKey === "users"}
                onLoadMore={() => void loadMoreDesk("users")}
                locale={locale}
              />
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(bulkMissing)}
        title={t(locale, "teamBulkMissingTitle")}
        message={bulkMissing ? tf(locale, "teamBulkMissing", bulkMissing) : ""}
        confirmLabel={t(locale, "teamApproveAnyway")}
        danger={false}
        onCancel={() => setBulkMissing(null)}
        onConfirm={() => {
          setBulkMissing(null);
          void bulkModerate("approve", true);
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t(locale, "deletePost")}
        message={
          deleteTarget
            ? tf(locale, "deletePostPermanent", { title: deleteTarget.title })
            : ""
        }
        confirmLabel={t(locale, "delete")}
        cancelLabel={t(locale, "cancel")}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteReported()}
      />
      <ConfirmDialog
        open={Boolean(deleteAccountTarget)}
        title={t(locale, "deleteAccount")}
        message={
          deleteAccountTarget
            ? tf(locale, "adminDeleteAccountBody", { name: deleteAccountTarget.name })
            : ""
        }
        confirmLabel={t(locale, "deleteAccount")}
        cancelLabel={t(locale, "cancel")}
        busy={Boolean(roleBusyId)}
        onCancel={() => setDeleteAccountTarget(null)}
        onConfirm={() => {
          if (deleteAccountTarget) void deleteAccount(deleteAccountTarget);
        }}
      />
    </div>
  );
}