"use client";

import "@/styles/06-circles.css";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { UsersRound } from "lucide-react";
import { api, type Circle, type Post } from "@/shared/services/api-client";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { canCreateCircle } from "@/shared/utils/roles";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import { submitErrorMessage } from "@/shared/moderation/moderationError";
import type { Locale } from "@/shared/types/models";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  LoadMoreBar,
  PageHeader,
  Panel,
  SearchField,
  Skeleton,
  Spinner,
  TextArea,
  TextField,
} from "@/shared/components/ui";

function circleCategoryLabel(locale: Locale, category: string) {
  if (category === "ward") return t(locale, "wardPanchayat");
  if (category === "community" || category === "party" || category === "civic") {
    return t(locale, category);
  }
  return category;
}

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
  const district = user?.location.district;
  const categories = [
    { value: "", label: t(locale, "all") },
    { value: "community", label: t(locale, "community") },
    { value: "party", label: t(locale, "party") },
    { value: "civic", label: t(locale, "civic") },
    { value: "ward", label: t(locale, "wardPanchayat") },
  ];
  const createCategories = categories.filter((c) => c.value);
  const [circles, setCircles] = useState<Circle[]>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [appliedCategory, setAppliedCategory] = useState("");
  const [scope, setScope] = useState<"all" | "joined">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [postsByCircle, setPostsByCircle] = useState<Record<string, Post[]>>({});
  const [postsHasMore, setPostsHasMore] = useState<Record<string, boolean>>({});
  const [postsCursorByCircle, setPostsCursorByCircle] = useState<Record<string, string | null>>(
    {},
  );
  const [postsLoadingId, setPostsLoadingId] = useState<string | null>(null);
  const [postsLoadingMoreId, setPostsLoadingMoreId] = useState<string | null>(null);
  const [hasMoreCircles, setHasMoreCircles] = useState(false);
  const [loadingMoreCircles, setLoadingMoreCircles] = useState(false);
  const nextCirclesCursorRef = useRef<string | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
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

  const circlesQueryKey = district
    ? `circles:${district}:${appliedQ}:${appliedCategory}:${scope}`
    : null;
  const {
    data: circlesData,
    error: circlesError,
    isLoading: circlesLoading,
    refetch: refetchCircles,
  } = useApiQuery(
    circlesQueryKey,
    async () => {
      const params = new URLSearchParams();
      params.set("district", district!);
      if (appliedQ.trim()) params.set("q", appliedQ.trim());
      if (appliedCategory) params.set("category", appliedCategory);
      if (scope === "joined") params.set("joined", "1");
      return api.circles(token, `?${params}`);
    },
    { enabled: Boolean(district) },
  );

  const loading = Boolean(district && circlesLoading);

  useEffect(() => {
    setCircles(district ? circlesData?.circles ?? [] : []);
    nextCirclesCursorRef.current = circlesData?.nextCursor || null;
    setHasMoreCircles(Boolean(circlesData?.hasMore && circlesData?.nextCursor));
  }, [district, circlesData]);

  useEffect(() => {
    if (circlesError) {
      setError(circlesError.message);
    }
  }, [circlesError]);

  const load = useCallback(
    (search = q, cat = category) => {
      if (!district) {
        setCircles([]);
        return;
      }
      setError("");
      const nextQ = search.trim();
      const nextCat = cat;
      if (nextQ === appliedQ && nextCat === appliedCategory) {
        void refetchCircles();
      } else {
        setAppliedQ(nextQ);
        setAppliedCategory(nextCat);
      }
    },
    [district, q, category, appliedQ, appliedCategory, refetchCircles],
  );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district]);

  useEffect(() => {
    if (!createRegion && defaultRegion) setCreateRegion(defaultRegion);
  }, [defaultRegion, createRegion]);

  const visible = circles;

  async function loadMoreCircles() {
    const cursor = nextCirclesCursorRef.current;
    if (!district || !cursor || loadingMoreCircles) return;
    setLoadingMoreCircles(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("district", district);
      if (appliedQ.trim()) params.set("q", appliedQ.trim());
      if (appliedCategory) params.set("category", appliedCategory);
      if (scope === "joined") params.set("joined", "1");
      params.set("cursor", cursor);
      const data = await api.circles(token, `?${params}`);
      setCircles((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...data.circles.filter((c) => !seen.has(c.id))];
      });
      nextCirclesCursorRef.current = data.nextCursor || null;
      setHasMoreCircles(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadPosts"));
    } finally {
      setLoadingMoreCircles(false);
    }
  }

  const joinedCount = user?.joinedCircleIds.length || 0;

  async function toggle(id: string) {
    if (!token || busyId) return;
    const joined = user?.joinedCircleIds.includes(id);
    if (joined) {
      const circle = circles.find((c) => c.id === id);
      setLeaveTarget({ id, name: circle?.name || t(locale, "thisCircle") });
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
      setStatus(res.joined ? t(locale, "joinedCircle") : t(locale, "leftCircle"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateMembership"));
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
        setError(t(locale, "signInCirclePosts"));
        setOpenId(null);
        return;
      }
      if (!user?.joinedCircleIds.includes(id)) {
        setError(t(locale, "joinCircleToSee"));
        setOpenId(null);
        return;
      }
      const data = await api.circlePosts(token, id);
      setPostsByCircle((prev) => ({ ...prev, [id]: data.posts }));
      setPostsCursorByCircle((prev) => ({ ...prev, [id]: data.nextCursor || null }));
      setPostsHasMore((prev) => ({
        ...prev,
        [id]: Boolean(data.hasMore && data.nextCursor),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadPosts"));
      setOpenId(null);
    } finally {
      setPostsLoadingId(null);
    }
  }

  async function loadMorePosts(circleId: string) {
    const cursor = postsCursorByCircle[circleId];
    if (!token || !cursor || postsLoadingMoreId) return;
    setPostsLoadingMoreId(circleId);
    try {
      const data = await api.circlePosts(
        token,
        circleId,
        `?cursor=${encodeURIComponent(cursor)}`,
      );
      setPostsByCircle((prev) => {
        const existing = prev[circleId] || [];
        const seen = new Set(existing.map((p) => p.id));
        return {
          ...prev,
          [circleId]: [...existing, ...data.posts.filter((p) => !seen.has(p.id))],
        };
      });
      setPostsCursorByCircle((prev) => ({ ...prev, [circleId]: data.nextCursor || null }));
      setPostsHasMore((prev) => ({
        ...prev,
        [circleId]: Boolean(data.hasMore && data.nextCursor),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadPosts"));
    } finally {
      setPostsLoadingMoreId(null);
    }
  }

  async function submitBulletin(circleId: string) {
    if (!token || !canCreate || bulletinBusy) return;
    if (bulletinTitle.trim().length < 3 || bulletinBody.trim().length < 3) {
      setError(t(locale, "bulletinNeedTitle"));
      return;
    }
    setBulletinBusy(true);
    setError("");
    try {
      const { post, held } = await api.createPost(token, {
        title: bulletinTitle.trim(),
        body: bulletinBody.trim(),
        type: "general",
        circleId,
      });
      if (!held) {
        setPostsByCircle((prev) => ({
          ...prev,
          [circleId]: [post, ...(prev[circleId] || [])],
        }));
      }
      setBulletinTitle("");
      setBulletinBody("");
      setStatus(t(locale, held ? "postHeldForReview" : "bulletinPosted"));
    } catch (err) {
      setError(submitErrorMessage(locale, err, "couldNotPostBulletin"));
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
      setStatus(tf(locale, "circleCreatedJoined", { name: circle.name }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotCreateCircle"));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page-stack circles-page service-board">
      <PageHeader
        title={t(locale, "circles")}
        subtitle={t(locale, "circlesSubtitle")}
        actions={
          canCreate ? (
            <Button
              type="button"
              size="sm"
              variant={createOpen ? "tonal" : "primary"}
              onClick={() => setCreateOpen((v) => !v)}
            >
              {createOpen ? t(locale, "cancel") : t(locale, "createCircle")}
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="circles-toolbar service-board-toolbar">
            <div className="circles-scope" role="tablist" aria-label={t(locale, "circleList")}>
              <button
                type="button"
                role="tab"
                aria-selected={scope === "all"}
                className={`circles-scope-btn ${scope === "all" ? "is-active" : ""}`}
                onClick={() => setScope("all")}
              >
                {t(locale, "discover")}
                <em>{circles.length}</em>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scope === "joined"}
                className={`circles-scope-btn ${scope === "joined" ? "is-active" : ""}`}
                onClick={() => setScope("joined")}
              >
                {t(locale, "joined")}
                <em>{joinedCount}</em>
              </button>
            </div>
            <div className="service-board-toolbar-main">
              <SearchField
                className="service-board-search"
                value={q}
                onChange={setQ}
                onSearch={() => void load(q, category)}
                placeholder={t(locale, "searchCircles")}
              />
            </div>
            <div className="circles-chips" role="group" aria-label={t(locale, "filterByType")}>
              {categories.map((c) => (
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
                ? t(locale, "loading")
                : `${visible.length} ${
                    visible.length === 1 ? t(locale, "circleOne") : t(locale, "circleMany")
                  }`}
              {scope === "joined" ? ` · ${t(locale, "joinedByYou")}` : place ? ` · ${place}` : ""}
            </p>
          </div>
        }
      />

      {canCreate && createOpen && (
        <Panel className="circles-create">
          <div className="circles-create-head">
            <div>
              <h2 className="section-label">{t(locale, "newCircle")}</h2>
              <p className="meta !mt-1">
                {tf(locale, "newCircleHint", { place: place || t(locale, "you") })}
              </p>
            </div>
          </div>
          <form className="circles-create-form" onSubmit={(e) => void submitCreate(e)}>
            <TextField
              label={t(locale, "circleName")}
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder={t(locale, "circleNamePlaceholder")}
              maxLength={80}
              required
            />
            <TextArea
              label={t(locale, "aboutThisCircle")}
              value={createDescription}
              onChange={(e) => setCreateDescription(e.target.value)}
              placeholder={t(locale, "aboutCirclePlaceholder")}
              rows={3}
              maxLength={400}
              required
            />
            <div className="circles-create-row">
              <div>
                <p className="field-label">{t(locale, "type")}</p>
                <div className="circles-chips" role="group" aria-label={t(locale, "circleType")}>
                  {createCategories.map((c) => (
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
                label={t(locale, "region")}
                value={createRegion}
                onChange={(e) => setCreateRegion(e.target.value)}
                placeholder={defaultRegion || t(locale, "villageDistrict")}
                maxLength={120}
              />
            </div>
            <div className="circles-create-actions">
              <Button type="button" size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" size="sm" variant="primary" disabled={creating}>
                {creating ? t(locale, "creating") : t(locale, "createAndJoin")}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {error && (
        <Banner tone="danger" size="sm" title={t(locale, "circles")}>
          {error}
        </Banner>
      )}
      {status && (
        <Banner tone="success" size="sm" title={t(locale, "circles")}>
          {status}
        </Banner>
      )}

      {user && !district ? (
        <MissingDistrictPrompt locale={locale} />
      ) : loading ? (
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
                    {circleCategoryLabel(locale, circle.category)}
                  </span>
                  {circle.verified && (
                    <span className="circles-verified">{t(locale, "officialCircle")}</span>
                  )}
                  <span className="circles-members">
                    {circle.memberCount.toLocaleString()} {t(locale, "membersCount")}
                  </span>
                </div>
                <h2 className="circles-card-title">{circle.name}</h2>
                <p className="circles-card-region">{circle.region || t(locale, "localArea")}</p>
                {circle.ownerId && user?.id === circle.ownerId && (
                  <p className="meta !mt-0">{t(locale, "youOwnCircle")}</p>
                )}
                <p className="circles-card-body">{circle.description}</p>
                <div className="circles-card-actions">
                  <Button
                    size="sm"
                    variant={joined ? "tonal" : "primary"}
                    disabled={!token || busyId === circle.id}
                    onClick={() => void toggle(circle.id)}
                  >
                    {busyId === circle.id ? (
                      <Spinner size="sm" label={t(locale, "updating")} />
                    ) : joined ? (
                      t(locale, "joined")
                    ) : (
                      t(locale, "join")
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!joined}
                    onClick={() => void togglePosts(circle.id)}
                  >
                    {isOpen
                      ? t(locale, "hideUpdates")
                      : joined
                        ? t(locale, "recentUpdates")
                        : t(locale, "joinToSeeUpdates")}
                  </Button>
                </div>
                {isOpen && (
                  <div className="circles-posts">
                    {canCreate && joined && (
                      <div className="circles-bulletin">
                        <p className="meta !mt-0">
                          {circle.category === "ward"
                            ? t(locale, "wardBulletin")
                            : t(locale, "postCircleUpdate")}
                        </p>
                        <TextField
                          size="sm"
                          label={t(locale, "title")}
                          value={bulletinTitle}
                          onChange={(e) => setBulletinTitle(e.target.value)}
                          placeholder={t(locale, "todaysNotice")}
                        />
                        <TextArea
                          size="sm"
                          label={t(locale, "update")}
                          value={bulletinBody}
                          onChange={(e) => setBulletinBody(e.target.value)}
                          rows={2}
                          placeholder={t(locale, "shortUpdateMembers")}
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="mt-2"
                          disabled={bulletinBusy}
                          onClick={() => void submitBulletin(circle.id)}
                        >
                          {bulletinBusy ? t(locale, "posting") : t(locale, "postBulletin")}
                        </Button>
                      </div>
                    )}
                    {postsLoadingId === circle.id ? (
                      <div className="circles-posts-loading">
                        <Spinner size="sm" label={t(locale, "loadingUpdates")} />
                      </div>
                    ) : posts.length === 0 ? (
                      <p className="meta">{t(locale, "noCircleUpdates")}</p>
                    ) : (
                      <>
                        {posts.map((p) => (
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
                                {p.author?.name || t(locale, "member")} ·{" "}
                                {new Date(p.createdAt).toLocaleString(undefined, {
                                  day: "2-digit",
                                  month: "short",
                                })}
                              </p>
                            </div>
                          </div>
                        ))}
                        <LoadMoreBar
                          hasMore={Boolean(postsHasMore[circle.id])}
                          loading={postsLoadingMoreId === circle.id}
                          onLoadMore={() => void loadMorePosts(circle.id)}
                          locale={locale}
                        />
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : null}
      {!loading && visible.length > 0 ? (
        <LoadMoreBar
          hasMore={hasMoreCircles}
          loading={loadingMoreCircles}
          onLoadMore={() => void loadMoreCircles()}
          locale={locale}
        />
      ) : null}
      {!loading && visible.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          className="circles-empty glass"
          title={
            scope === "joined"
              ? t(locale, "noJoinedCircles")
              : q || category
                ? t(locale, "noCirclesMatch")
                : t(locale, "noCirclesYet")
          }
          description={
            scope === "joined"
              ? t(locale, "noJoinedCirclesHint")
              : canCreate
                ? t(locale, "createFirstCircle")
                : t(locale, "circlesAppearHint")
          }
          action={
            scope === "joined" ? (
              <Button type="button" size="sm" variant="primary" onClick={() => setScope("all")}>
                {t(locale, "browseDiscover")}
              </Button>
            ) : canCreate ? (
              <Button type="button" size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                {t(locale, "createCircle")}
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
                {t(locale, "clearFilters")}
              </Button>
            )
          }
        />
      ) : null}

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
