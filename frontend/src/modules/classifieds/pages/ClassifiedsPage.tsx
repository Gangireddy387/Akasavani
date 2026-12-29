"use client";

import { ShoppingBag } from "lucide-react";
import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { canManageReporters } from "@/shared/utils/roles";
import { shareAkasavaniItem } from "@/shared/utils/whatsappShare";
import { useServiceBoardShareDeepLink } from "@/shared/hooks/useServiceBoard";
import { ServiceBoardPage } from "@/shared/components/ServiceBoardPage";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import { promptSignIn } from "@/shared/guest/signInPrompt";
import { submitErrorMessage } from "@/shared/moderation/moderationError";
import type { Locale } from "@/shared/types/models";
import {
  Button,
  ImageUploadField,
  LoadMoreBar,
  MediaGallery,
  Panel,
  SearchField,
  Select,
  ServiceBoardBody,
  TextArea,
  TextField,
} from "@/shared/components/ui";
import { LinkedText } from "@/shared/components/LinkedText";

type Classified = {
  id: string;
  title: string;
  price?: string;
  category: string;
  description: string;
  mediaUrls?: string[];
  mediaUrl?: string;
  status?: string;
  location: { district: string; mandal?: string; village?: string };
  postedBy?: string | null;
  posterName?: string | null;
  createdAt: string;
};

const CATEGORY_VALUES = [
  "general",
  "goods",
  "vehicles",
  "property",
  "services",
  "agriculture",
  "tuition",
  "other",
] as const;

const emptyForm = {
  title: "",
  price: "",
  category: "general",
  description: "",
};

function classifiedCategoryLabel(locale: Locale, category: string) {
  return (CATEGORY_VALUES as readonly string[]).includes(category)
    ? t(locale, category as (typeof CATEGORY_VALUES)[number])
    : category;
}

export default function ClassifiedsPage() {
  const { token, user, locale, place } = useAuth();
  const router = useRouter();
  const isAdmin = canManageReporters(user);
  const categoryOptions = CATEGORY_VALUES.map((value) => ({
    value,
    label: t(locale, value),
  }));
  const [board, setBoard] = useState<"nearby" | "mine">("nearby");
  const [items, setItems] = useState<Classified[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const [mine, setMine] = useState<Classified[]>([]);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [compose, setCompose] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [framedUrls, setFramedUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);

  function closeEditor() {
    setCompose(false);
    setEditingId(null);
    setForm(emptyForm);
    setFramedUrls([]);
    setUploadReset((n) => n + 1);
  }

  function openCreate() {
    if (!token) {
      promptSignIn("post");
      return;
    }
    setEditingId(null);
    setForm(emptyForm);
    setFramedUrls([]);
    setUploadReset((n) => n + 1);
    setCompose(true);
  }

  function openEdit(item: Classified) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      price: item.price || "",
      category: item.category || "general",
      description: item.description,
    });
    setFramedUrls([]);
    setUploadReset((n) => n + 1);
    setCompose(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function canEdit(item: Classified) {
    if (!user) return false;
    if (isAdmin) return true;
    return Boolean(item.postedBy && item.postedBy === user.id);
  }

  async function load(search = q) {
    if (!place?.district) {
      setItems([]);
      nextCursorRef.current = null;
      setHasMore(false);
      setLoading(false);
      if (token) {
        try {
          const mineData = await api.classifiedsMine(token);
          setMine(mineData.classifieds as Classified[]);
        } catch {
          setMine([]);
        }
      }
      return;
    }
    setLoading(true);
    try {
      const data = await api.classifieds(token, {
        district: place.district,
        q: search,
        category: category || undefined,
      });
      setItems(data.classifieds as Classified[]);
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
      if (token) {
        const mineData = await api.classifiedsMine(token);
        setMine(mineData.classifieds as Classified[]);
      } else {
        setMine([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadClassifieds"));
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreClassifieds() {
    const cursor = nextCursorRef.current;
    if (!place?.district || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await api.classifieds(token, {
        district: place.district,
        q,
        category: category || undefined,
        cursor,
      });
      setItems((prev) => {
        const next = data.classifieds as Classified[];
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...next.filter((item) => !seen.has(item.id))];
      });
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadMoreClassifieds"));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, place?.district, category, token]);

  useServiceBoardShareDeepLink(board === "mine" ? mine : items, loading, {
    onOpenId: () => undefined,
    setStatus,
    openedMessage: t(locale, "openedSharedListing"),
  });

  useEffect(() => {
    if (loading) return;
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    const pool = board === "mine" ? mine : items;
    if (pool.some((item) => item.id === id)) return;

    let cancelled = false;
    void api
      .classified(token, id)
      .then(({ classified }) => {
        if (cancelled) return;
        const row = classified as Classified;
        setItems((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
        if (user && row.postedBy && row.postedBy === user.id) {
          setMine((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatus(t(locale, "sharedListingUnavailable"));
        const params = new URLSearchParams(window.location.search);
        params.delete("id");
        params.delete("d");
        const next = params.toString();
        window.history.replaceState(
          null,
          "",
          next ? `${window.location.pathname}?${next}` : window.location.pathname,
        );
      });

    return () => {
      cancelled = true;
    };
  }, [loading, user, token, items, mine, board, locale]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      const mediaUrls: string[] = [];
      for (let i = 0; i < framedUrls.length; i++) {
        const uploaded = await api.uploadImage(
          token,
          framedUrls[i],
          `classified-${Date.now()}-${i}`,
        );
        mediaUrls.push(uploaded.url);
      }

      if (editingId) {
        const { classified } = await api.updateClassified(token, editingId, {
          ...form,
          mediaUrls,
          mediaUrl: mediaUrls[0],
        });
        const updated = classified as Classified;
        setItems((prev) =>
          updated.status === "approved"
            ? prev.map((item) => (item.id === editingId ? updated : item))
            : prev.filter((item) => item.id !== editingId),
        );
        setMine((prev) => prev.map((item) => (item.id === editingId ? updated : item)));
        setStatus(
          updated.status === "approved"
            ? t(locale, "listingUpdated")
            : t(locale, "listingUpdatedReview"),
        );
      } else {
        const { classified } = await api.createClassified(token, {
          ...form,
          mediaUrls,
          mediaUrl: mediaUrls[0],
        });
        const created = classified as Classified;
        setMine((prev) => [created, ...prev]);
        if (created.status === "approved") {
          setItems((prev) => [created, ...prev]);
          setStatus(t(locale, "listingPublished"));
        } else {
          setStatus(t(locale, "listingPendingReview"));
          setBoard("mine");
        }
      }
      closeEditor();
    } catch (err) {
      setError(submitErrorMessage(locale, err, "couldNotSaveListing"));
    } finally {
      setBusy(false);
    }
  }

  async function onMessageSeller(item: Classified) {
    if (!token) {
      promptSignIn("contact");
      return;
    }
    if (!item.postedBy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.chatOpenDirect(
        token,
        item.postedBy,
        tf(locale, "chatAboutListing", { title: item.title }),
      );
      if (res.status === "open" && res.conversation?.id) {
        router.push(`/app/messages?c=${encodeURIComponent(res.conversation.id)}`);
        return;
      }
      setStatus(res.message || t(locale, "chatRequestSentSeller"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotMessageSeller"));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(item: Classified) {
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteClassified(token, item.id);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      setMine((prev) => prev.filter((row) => row.id !== item.id));
      setStatus(t(locale, "listingRemoved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteListing"));
    } finally {
      setBusy(false);
    }
  }

  async function onReport() {
    if (!token || !reportId || reportReason.trim().length < 3) return;
    setBusy(true);
    setError("");
    try {
      await api.reportClassified(token, reportId, reportReason.trim());
      setReportId(null);
      setReportReason("");
      setStatus(t(locale, "listingReported"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReportListing"));
    } finally {
      setBusy(false);
    }
  }

  const visible = board === "mine" ? mine : items;
  const editingItem = editingId
    ? [...items, ...mine].find((item) => item.id === editingId)
    : null;
  const existingMedia =
    editingItem?.mediaUrls?.length
      ? editingItem.mediaUrls
      : editingItem?.mediaUrl
        ? [editingItem.mediaUrl]
        : [];

  return (
    <ServiceBoardPage
      title={t(locale, "classifieds")}
      subtitle={t(locale, "classifiedsHint")}
      error={error}
      errorTitle={t(locale, "classifieds")}
      status={status}
      onStatusDismiss={() => setStatus("")}
      onRetry={() => void load()}
      actions={
        <Button type="button" size="sm" onClick={openCreate}>
          {t(locale, "postListing")}
        </Button>
      }
      toolbar={
        <div className="service-board-toolbar">
          <div className="service-board-filters" role="group" aria-label={t(locale, "classifiedsBoard")}>
            <button
              type="button"
              className={`service-filter-chip ${board === "nearby" ? "is-active" : ""}`}
              onClick={() => setBoard("nearby")}
            >
              {t(locale, "nearby")}
            </button>
            {token && (
              <button
                type="button"
                className={`service-filter-chip ${board === "mine" ? "is-active" : ""}`}
                onClick={() => setBoard("mine")}
              >
                {t(locale, "myListings")}
              </button>
            )}
          </div>
          <div className="service-board-toolbar-main has-aside">
            <SearchField
              className="service-board-search"
              value={q}
              onChange={setQ}
              onSearch={() => void load(q)}
              placeholder={t(locale, "searchListings")}
            />
            <div className="service-board-toolbar-field">
              <Select
                size="sm"
                label={t(locale, "category")}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={[
                  { value: "", label: t(locale, "all") },
                  { value: "goods", label: t(locale, "goods") },
                  { value: "vehicles", label: t(locale, "vehicles") },
                  { value: "property", label: t(locale, "property") },
                  { value: "services", label: t(locale, "services") },
                  { value: "agriculture", label: t(locale, "agriculture") },
                  { value: "tuition", label: t(locale, "tuition") },
                  { value: "other", label: t(locale, "other") },
                ]}
              />
            </div>
          </div>
          <p className="meta service-board-count">
            {loading
              ? t(locale, "loading")
              : `${items.length} ${t(locale, "listings")}`}
            {place?.district ? ` · ${place.district}` : ""}
          </p>
        </div>
      }
    >
      {compose && (
        <Panel as="form" className="easy-form service-board-compose" onSubmit={onSubmit}>
          <div className="panel-head">
            <div>
              <h2 className="section-label">
                {editingId ? t(locale, "editListing") : t(locale, "postListing")}
              </h2>
              <p className="meta !mt-0">
                {editingId ? t(locale, "listingEditHint") : t(locale, "listingComposeHint")}
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={closeEditor}>
              {t(locale, "close")}
            </Button>
          </div>
          <div className="form-section">
            <p className="form-section-title">{t(locale, "listingSection")}</p>
            <div className="field-grid cols-2">
              <TextField
                className="span-2"
                size="sm"
                label={t(locale, "title")}
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
              <TextField
                size="sm"
                label={t(locale, "price")}
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                placeholder={t(locale, "pricePlaceholder")}
              />
              <Select
                size="sm"
                label={t(locale, "category")}
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                options={categoryOptions}
              />
              <TextArea
                className="span-2"
                size="sm"
                label={t(locale, "description")}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                required
                rows={3}
              />
            </div>
          </div>
          <div className="form-section">
            <p className="form-section-title">
              {editingId ? t(locale, "replacePhotosOptional") : t(locale, "photosOptional")}
            </p>
            {editingId && existingMedia.length > 0 && framedUrls.length === 0 && (
              <div className="mb-2">
                <p className="meta !mt-0 !mb-2">{t(locale, "currentPhotosStay")}</p>
                <MediaGallery urls={existingMedia} />
              </div>
            )}
            <ImageUploadField
              resetKey={uploadReset}
              label={t(locale, "photos")}
              maxImages={4}
              onFramedUrlsChange={setFramedUrls}
            />
          </div>
          <div className="compose-actions">
            <Button type="button" size="sm" variant="ghost" onClick={closeEditor}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy
                ? editingId
                  ? t(locale, "saving")
                  : t(locale, "publishing")
                : editingId
                  ? t(locale, "saveChanges")
                  : t(locale, "publishListing")}
            </Button>
          </div>
        </Panel>
      )}

      {user && !user.location.district && board !== "mine" && items.length === 0 ? (
        <MissingDistrictPrompt locale={locale} />
      ) : (
      <>
      <ServiceBoardBody
        emptyIcon={ShoppingBag}
        loading={loading}
        isEmpty={visible.length === 0}
        variant="list"
        emptyTitle={board === "mine" ? t(locale, "noListingsYet") : t(locale, "noListingsNearby")}
        emptyDescription={
          board === "mine"
            ? t(locale, "myListingsHint")
            : t(locale, "firstListingHint")
        }
        emptyAction={
          token ? (
            <Button type="button" size="sm" onClick={openCreate}>
              {t(locale, "postAListing")}
            </Button>
          ) : undefined
        }
      >
        <div className="service-board-list is-dense">
          {visible.map((item) => {
            const media =
              item.mediaUrls?.length
                ? item.mediaUrls
                : item.mediaUrl
                  ? [item.mediaUrl]
                  : [];
            const mineItem = canEdit(item);
            return (
              <article key={item.id} className="classified-card" data-item-id={item.id}>
                <MediaGallery urls={media} className="story-media-bleed" />
                <div className="classified-card-body">
                  <p className="meta !mt-0">
                    {classifiedCategoryLabel(locale, item.category)}
                    {item.status && item.status !== "approved"
                      ? ` · ${
                          item.status === "pending"
                            ? t(locale, "pending")
                            : item.status === "rejected"
                              ? t(locale, "classifiedRejected")
                              : item.status === "hidden"
                                ? t(locale, "classifiedHidden")
                                : item.status
                        }`
                      : ""}
                  </p>
                  <div className="classified-card-head">
                    <h3 className="card-title">
                      {item.title}
                    </h3>
                    {item.price && <p className="classified-price">₹ {item.price}</p>}
                  </div>
                  <LinkedText className="body-text line-clamp-3" text={item.description} />
                  <p className="meta !mt-0">
                    {[item.location.village, item.location.mandal, item.location.district]
                      .filter(Boolean)
                      .join(" · ")}
                    {item.posterName ? ` · ${item.posterName}` : ""}
                  </p>
                  <div className="classified-card-actions">
                    {mineItem && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tonal"
                        onClick={() => openEdit(item)}
                      >
                        {t(locale, "edit")}
                      </Button>
                    )}
                    {mineItem && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void onDelete(item)}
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
                          module: "classified",
                          id: item.id,
                          title: item.title,
                          detail: `${item.price ? `₹ ${item.price}\n` : ""}${item.description}`,
                          district: item.location.district,
                          mandal: item.location.mandal,
                          place: item.location.district,
                        })
                      }
                    >
                      {t(locale, "whatsapp")}
                    </Button>
                    {!mineItem && item.postedBy && item.postedBy !== user?.id && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onMessageSeller(item)}
                      >
                        {t(locale, "messageSeller")}
                      </Button>
                    )}
                    {!mineItem && token && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setReportId(item.id);
                          setReportReason("");
                        }}
                      >
                        {t(locale, "report")}
                      </Button>
                    )}
                  </div>
                  {reportId === item.id && (
                    <div className="mt-3 grid gap-2">
                      <TextField
                        size="sm"
                        label={t(locale, "reportListingReason")}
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
                </div>
              </article>
            );
          })}
        </div>
      </ServiceBoardBody>
      {!loading && (
        <LoadMoreBar
          hasMore={board !== "mine" && hasMore}
          loading={loadingMore}
          onLoadMore={() => void loadMoreClassifieds()}
          locale={locale}
        />
      )}
      </>
      )}
    </ServiceBoardPage>
  );
}
