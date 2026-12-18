"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, type Circle, type Post } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canCreateCircle, roleLabel } from "@/shared/utils/roles";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Panel,
  SearchField,
  Skeleton,
  Spinner,
  TextArea,
  TextField,
} from "@/shared/components/ui";

const CATEGORIES = [
  { value: "", label: "All" },
  { value: "community", label: "Community" },
  { value: "party", label: "Party" },
  { value: "civic", label: "Civic" },
  { value: "ward", label: "Ward / Panchayat" },
];

const CREATE_CATEGORIES = [
  { value: "community", label: "Community" },
  { value: "party", label: "Party" },
  { value: "civic", label: "Civic" },
  { value: "ward", label: "Ward / Panchayat" },
];

function categoryTone(category: string) {
  switch (category) {
    case "party":
      return "is-party";
    case "civic":
      return "is-civic";
    case "ward":
      return "is-ward";
    default:
      return "is-community";
  }
}

export default function CirclesPage() {
  const { token, user, locale, refresh } = useAuth();
  const [circles, setCircles] = useState<Circle[]>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [scope, setScope] = useState<"all" | "joined">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [postsByCircle, setPostsByCircle] = useState<Record<string, Post[]>>({});
  const [postsLoadingId, setPostsLoadingId] = useState<string | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createCategory, setCreateCategory] = useState("community");
  const [createRegion, setCreateRegion] = useState("");
  const [bulletinTitle, setBulletinTitle] = useState("");
  const [bulletinBody, setBulletinBody] = useState("");
  const [bulletinBusy, setBulletinBusy] = useState(false);

  const canCreate = canCreateCircle(user);
  const place = [
    user?.location.village || user?.location.mandal,
    user?.location.district,
  ]
    .filter(Boolean)
    .join(", ");
  const defaultRegion = place;

  async function load(search = q, cat = category) {
    const district = user?.location.district;
    if (!district) {
      setCircles([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("district", district);
      if (search.trim()) params.set("q", search.trim());
      if (cat) params.set("category", cat);
      const data = await api.circles(token, `?${params}`);
      setCircles(data.circles);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load circles");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.location.district]);

  useEffect(() => {
    if (!createRegion && defaultRegion) setCreateRegion(defaultRegion);
  }, [defaultRegion, createRegion]);

  const visible = useMemo(() => {
    if (scope !== "joined") return circles;
    const ids = new Set(user?.joinedCircleIds || []);
    return circles.filter((c) => ids.has(c.id));
  }, [circles, scope, user?.joinedCircleIds]);

  const joinedCount = user?.joinedCircleIds.length || 0;

  async function toggle(id: string) {
    if (!token || busyId) return;
    const joined = user?.joinedCircleIds.includes(id);
    if (joined) {
      const circle = circles.find((c) => c.id === id);
      setLeaveTarget({ id, name: circle?.name || "this circle" });
      return;
    }
    await confirmToggle(id);
  }

  async function confirmToggle(id: string) {
    if (!token || busyId) return;
    setBusyId(id);
    setError("");
    setStatus("");
    setLeaveTarget(null);
    try {
      const res = await api.joinCircle(token, id);
      await refresh();
      await load();
      setStatus(res.joined ? "Joined circle" : "Left circle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update membership");
    } finally {
      setBusyId(null);
    }
  }

  async function togglePosts(id: string) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (postsByCircle[id]) return;
    setPostsLoadingId(id);
    try {
      if (!token) {
        setError("Sign in to view circle posts");
        setOpenId(null);
        return;
      }
      const data = await api.circlePosts(token, id);
      setPostsByCircle((prev) => ({ ...prev, [id]: data.posts }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load posts");
      setOpenId(null);
    } finally {
      setPostsLoadingId(null);
    }
  }

  async function submitBulletin(circleId: string) {
    if (!token || !canCreate || bulletinBusy) return;
    if (bulletinTitle.trim().length < 3 || bulletinBody.trim().length < 3) {
      setError("Bulletin needs a title and short update");
      return;
    }
    setBulletinBusy(true);
    setError("");
    try {
      const { post } = await api.createPost(token, {
        title: bulletinTitle.trim(),
        body: bulletinBody.trim(),
        type: "general",
        circleId,
      });
      setPostsByCircle((prev) => ({
        ...prev,
        [circleId]: [post, ...(prev[circleId] || [])],
      }));
      setBulletinTitle("");
      setBulletinBody("");
      setStatus("Bulletin posted to this circle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post bulletin");
    } finally {
      setBulletinBusy(false);
    }
  }

  async function submitCreate(e: FormEvent) {
    e.preventDefault();
    if (!token || !canCreate || creating) return;
    setCreating(true);
    setError("");
    setStatus("");
    try {
      const { circle } = await api.createCircle(token, {
        name: createName.trim(),
        description: createDescription.trim(),
        category: createCategory,
        region: createRegion.trim() || defaultRegion,
      });
      setCircles((prev) => [circle, ...prev.filter((c) => c.id !== circle.id)]);
      await refresh();
      setCreateName("");
      setCreateDescription("");
      setCreateCategory("community");
      setCreateRegion(defaultRegion);
      setCreateOpen(false);
      setScope("joined");
      setStatus(`Created “${circle.name}” — you joined it automatically.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create circle");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page-stack circles-page service-board">
      <PageHeader
        title={t(locale, "circles")}
        subtitle="Follow parties, civic groups, and local communities near you."
        actions={
          canCreate ? (
            <Button
              type="button"
              size="sm"
              variant={createOpen ? "tonal" : "primary"}
              onClick={() => setCreateOpen((v) => !v)}
            >
              {createOpen ? "Cancel" : "+ Create circle"}
            </Button>
          ) : undefined
        }
      />

      <section className="circles-intro glass" aria-label="About circles">
        <div className="circles-intro-copy">
          <p className="circles-intro-kicker">How Circles work</p>
          <h2 className="circles-intro-title">
            {canCreate
              ? `Create a circle as ${roleLabel(user?.role)}`
              : "Join what matters in your area"}
          </h2>
          <p className="circles-intro-body">
            {canCreate
              ? "Start a party, community, or civic circle. Locals can join and follow updates from that group."
              : "Politicians and reporters create circles. Citizens join them to follow updates — separate from the main local feed."}
          </p>
          {place && <p className="circles-intro-place">Your area · {place}</p>}
        </div>
        <div className="circles-intro-stats" aria-label="Circle counts">
          <div>
            <strong>{loading ? "…" : circles.length}</strong>
            <span>Nearby</span>
          </div>
          <div>
            <strong>{joinedCount}</strong>
            <span>Joined</span>
          </div>
        </div>
      </section>

      {canCreate && createOpen && (
        <Panel className="circles-create">
          <div className="circles-create-head">
            <div>
              <h2 className="section-label">New circle</h2>
              <p className="meta !mt-1">
                Name it clearly so people near {place || "you"} can find and join it.
              </p>
            </div>
          </div>
          <form className="circles-create-form" onSubmit={(e) => void submitCreate(e)}>
            <TextField
              label="Circle name"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="e.g. Tenali Civic Watch"
              maxLength={80}
              required
            />
            <TextArea
              label="About this circle"
              value={createDescription}
              onChange={(e) => setCreateDescription(e.target.value)}
              placeholder="Who it is for and what members will see…"
              rows={3}
              maxLength={400}
              required
            />
            <div className="circles-create-row">
              <div>
                <p className="field-label">Type</p>
                <div className="circles-chips" role="group" aria-label="Circle type">
                  {CREATE_CATEGORIES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className={`circles-chip ${createCategory === c.value ? "is-active" : ""} ${categoryTone(c.value)}`}
                      onClick={() => setCreateCategory(c.value)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
              <TextField
                label="Region"
                value={createRegion}
                onChange={(e) => setCreateRegion(e.target.value)}
                placeholder={defaultRegion || "Village, district"}
                maxLength={120}
              />
            </div>
            <div className="circles-create-actions">
              <Button type="button" size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" variant="primary" disabled={creating}>
                {creating ? "Creating…" : "Create & join"}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      <Panel className="circles-toolbar service-board-toolbar">
        <div className="circles-scope" role="tablist" aria-label="Circle list">
          <button
            type="button"
            role="tab"
            aria-selected={scope === "all"}
            className={`circles-scope-btn ${scope === "all" ? "is-active" : ""}`}
            onClick={() => setScope("all")}
          >
            Discover
            <em>{circles.length}</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === "joined"}
            className={`circles-scope-btn ${scope === "joined" ? "is-active" : ""}`}
            onClick={() => setScope("joined")}
          >
            Joined
            <em>{joinedCount}</em>
          </button>
        </div>
        <div className="service-board-toolbar-main">
          <SearchField
            className="service-board-search"
            value={q}
            onChange={setQ}
            onSearch={() => void load(q, category)}
            placeholder="Search by name or region"
            buttonLabel="Search"
          />
        </div>
        <div className="circles-chips" role="group" aria-label="Filter by type">
          {CATEGORIES.map((c) => (
            <button
              key={c.value || "all"}
              type="button"
              className={`circles-chip ${category === c.value ? "is-active" : ""} ${c.value ? categoryTone(c.value) : ""}`}
              onClick={() => {
                setCategory(c.value);
                void load(q, c.value);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
        <p className="meta service-board-count">
          {loading
            ? "Loading…"
            : `${visible.length} circle${visible.length === 1 ? "" : "s"}`}
          {scope === "joined" ? " · joined by you" : place ? ` · ${place}` : ""}
        </p>
      </Panel>

      {error && (
        <Banner tone="danger" size="sm" title="Circles">
          {error}
        </Banner>
      )}
      {status && (
        <Banner tone="success" size="sm" title="Circles">
          {status}
        </Banner>
      )}

      {loading ? (
        <div className="circles-grid" aria-busy>
          {[0, 1, 2].map((i) => (
            <article key={i} className="circles-card glass">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-2 h-6 w-3/4" />
              <Skeleton lines={3} className="mt-2" />
              <Skeleton className="mt-3 h-8 w-28" />
            </article>
          ))}
        </div>
      ) : visible.length > 0 ? (
        <div className="circles-grid">
          {visible.map((circle) => {
            const joined = user?.joinedCircleIds.includes(circle.id);
            const posts = postsByCircle[circle.id] || [];
            const isOpen = openId === circle.id;
            return (
              <article key={circle.id} className={`circles-card glass ${joined ? "is-joined" : ""}`}>
                <div className="circles-card-top">
                  <span className={`circles-type ${categoryTone(circle.category)}`}>
                    {circle.category}
                  </span>
                  {circle.verified && <span className="circles-verified">Verified</span>}
                  <span className="circles-members">
                    {circle.memberCount.toLocaleString()} members
                  </span>
                </div>
                <h2 className="circles-card-title">{circle.name}</h2>
                <p className="circles-card-region">{circle.region || "Local area"}</p>
                <p className="circles-card-body">{circle.description}</p>
                <div className="circles-card-actions">
                  <Button
                    size="sm"
                    variant={joined ? "tonal" : "primary"}
                    disabled={!token || busyId === circle.id}
                    onClick={() => void toggle(circle.id)}
                  >
                    {busyId === circle.id ? (
                      <Spinner size="sm" label="Updating" />
                    ) : joined ? (
                      t(locale, "joined")
                    ) : (
                      t(locale, "join")
                    )}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void togglePosts(circle.id)}>
                    {isOpen ? "Hide updates" : "Recent updates"}
                  </Button>
                </div>
                {isOpen && (
                  <div className="circles-posts">
                    {canCreate && (
                      <div className="circles-bulletin">
                        <p className="meta !mt-0">
                          {circle.category === "ward"
                            ? "Ward / panchayat bulletin"
                            : "Post an update to this circle"}
                        </p>
                        <TextField
                          size="sm"
                          label="Title"
                          value={bulletinTitle}
                          onChange={(e) => setBulletinTitle(e.target.value)}
                          placeholder="Today’s notice"
                        />
                        <TextArea
                          size="sm"
                          label="Update"
                          value={bulletinBody}
                          onChange={(e) => setBulletinBody(e.target.value)}
                          rows={2}
                          placeholder="Short update for members"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="mt-2"
                          disabled={bulletinBusy}
                          onClick={() => void submitBulletin(circle.id)}
                        >
                          {bulletinBusy ? "Posting…" : "Post bulletin"}
                        </Button>
                      </div>
                    )}
                    {postsLoadingId === circle.id ? (
                      <div className="circles-posts-loading">
                        <Spinner size="sm" label="Loading updates" />
                      </div>
                    ) : posts.length === 0 ? (
                      <p className="meta">No updates in this circle yet.</p>
                    ) : (
                      posts.map((p) => (
                        <div key={p.id} className="circles-post-row">
                          {p.mediaUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.mediaUrl}
                              alt=""
                              className="circles-post-thumb"
                            />
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <p className="circles-post-title">{p.title}</p>
                            {p.body ? (
                              <p className="meta !mt-0 line-clamp-2">{p.body}</p>
                            ) : null}
                            <p className="meta !mt-0">
                              {p.author?.name || "Member"} ·{" "}
                              {new Date(p.createdAt).toLocaleString(undefined, {
                                day: "2-digit",
                                month: "short",
                              })}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          className="circles-empty glass"
          title={
            scope === "joined"
              ? "You haven’t joined a circle yet"
              : q || category
                ? "No circles match your filters"
                : "No circles here yet"
          }
          description={
            scope === "joined"
              ? "Browse Discover and join a party, community, or civic circle near you."
              : canCreate
                ? "Create the first circle for your party, community, or civic group."
                : "When a politician or reporter creates a circle in your area, it will show up here for you to join."
          }
          action={
            scope === "joined" ? (
              <Button type="button" size="sm" variant="primary" onClick={() => setScope("all")}>
                Browse Discover
              </Button>
            ) : canCreate ? (
              <Button type="button" size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                + Create circle
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="tonal"
                onClick={() => {
                  setQ("");
                  setCategory("");
                  void load("", "");
                }}
              >
                Clear filters
              </Button>
            )
          }
        />
      )}

      <ConfirmDialog
        open={Boolean(leaveTarget)}
        title={t(locale, "leaveCircle")}
        message={
          leaveTarget
            ? `${t(locale, "leaveCircleBody")} (“${leaveTarget.name}”)`
            : ""
        }
        confirmLabel={t(locale, "leave")}
        cancelLabel={t(locale, "stay")}
        danger
        busy={Boolean(leaveTarget && busyId === leaveTarget.id)}
        onConfirm={() => leaveTarget && void confirmToggle(leaveTarget.id)}
        onCancel={() => setLeaveTarget(null)}
      />
    </div>
  );
}
