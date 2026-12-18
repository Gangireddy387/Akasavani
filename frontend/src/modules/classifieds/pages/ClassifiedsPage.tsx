"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { canManageReporters } from "@/shared/utils/roles";
import { shareAkasavaniItem } from "@/shared/utils/whatsappShare";
import {
  Banner,
  Button,
  ImageUploadField,
  MediaGallery,
  PageHeader,
  Panel,
  SearchField,
  Select,
  ServiceBoardBody,
  TextArea,
  TextField,
  Toast,
} from "@/shared/components/ui";

type Classified = {
  id: string;
  title: string;
  price?: string;
  category: string;
  description: string;
  mediaUrls?: string[];
  mediaUrl?: string;
  location: { district: string; mandal?: string; village?: string };
  postedBy?: string | null;
  posterName?: string | null;
  createdAt: string;
};

const CATEGORY_OPTIONS = [
  { value: "general", label: "General" },
  { value: "goods", label: "Goods" },
  { value: "vehicles", label: "Vehicles" },
  { value: "property", label: "Property" },
  { value: "services", label: "Services" },
  { value: "agriculture", label: "Agriculture" },
  { value: "tuition", label: "Tuition" },
  { value: "other", label: "Other" },
];

const emptyForm = {
  title: "",
  price: "",
  category: "general",
  description: "",
};

export default function ClassifiedsPage() {
  const { token, user } = useAuth();
  const isAdmin = canManageReporters(user);
  const [items, setItems] = useState<Classified[]>([]);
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
    if (!user) return;
    setLoading(true);
    try {
      const data = await api.classifieds(token, {
        district: user.location.district,
        q: search,
        category: category || undefined,
      });
      setItems(data.classifieds as Classified[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load classifieds");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.location.district, category]);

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
        setItems((prev) => prev.map((item) => (item.id === editingId ? updated : item)));
        setStatus("Listing updated");
      } else {
        const { classified } = await api.createClassified(token, {
          ...form,
          mediaUrls,
          mediaUrl: mediaUrls[0],
        });
        setItems((prev) => [classified as Classified, ...prev]);
        setStatus("Listing published");
      }
      closeEditor();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save listing");
    } finally {
      setBusy(false);
    }
  }

  const editingItem = editingId ? items.find((item) => item.id === editingId) : null;
  const existingMedia =
    editingItem?.mediaUrls?.length
      ? editingItem.mediaUrls
      : editingItem?.mediaUrl
        ? [editingItem.mediaUrl]
        : [];

  return (
    <div className="page-stack service-board">
      <PageHeader
        title="Classifieds"
        subtitle="Buy & sell locally — hand off in chat"
        actions={
          <Button type="button" size="sm" onClick={openCreate}>
            + Post listing
          </Button>
        }
        toolbar={
          <div className="service-board-toolbar">
            <div className="service-board-toolbar-main has-aside">
              <SearchField
                className="service-board-search"
                value={q}
                onChange={setQ}
                onSearch={() => void load(q)}
                placeholder="Search listings"
              />
              <div className="service-board-toolbar-field">
                <Select
                  size="sm"
                  label="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={[
                    { value: "", label: "All" },
                    { value: "goods", label: "Goods" },
                    { value: "vehicles", label: "Vehicles" },
                    { value: "property", label: "Property" },
                    { value: "services", label: "Services" },
                    { value: "agriculture", label: "Agriculture" },
                    { value: "tuition", label: "Tuition" },
                    { value: "other", label: "Other" },
                  ]}
                />
              </div>
            </div>
            <p className="meta service-board-count">
              {loading
                ? "Loading…"
                : `${items.length} listing${items.length === 1 ? "" : "s"}`}
              {user?.location.district ? ` · ${user.location.district}` : ""}
            </p>
          </div>
        }
      />

      {error && <Banner tone="danger" size="sm" title={error} />}
      {status && (
        <Toast tone="success" onClose={() => setStatus("")}>
          {status}
        </Toast>
      )}

      {compose && (
        <Panel as="form" className="easy-form service-board-compose" onSubmit={onSubmit}>
          <div className="panel-head">
            <div>
              <h2 className="section-label">
                {editingId ? "Edit listing" : "Post listing"}
              </h2>
              <p className="meta !mt-0">
                {editingId
                  ? "Update title, price, category, or description. Add new photos only if you want to replace them."
                  : "Buy & sell locally — hand off in chat."}
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={closeEditor}>
              Close
            </Button>
          </div>
          <div className="form-section">
            <p className="form-section-title">Listing</p>
            <div className="field-grid cols-2">
              <TextField
                className="span-2"
                size="sm"
                label="Title"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
              <TextField
                size="sm"
                label="Price"
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                placeholder="₹ 500 / negotiable"
              />
              <Select
                size="sm"
                label="Category"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                options={CATEGORY_OPTIONS}
              />
              <TextArea
                className="span-2"
                size="sm"
                label="Description"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                required
                rows={3}
              />
            </div>
          </div>
          <div className="form-section">
            <p className="form-section-title">
              {editingId ? "Replace photos (optional)" : "Photos (optional)"}
            </p>
            {editingId && existingMedia.length > 0 && framedUrls.length === 0 && (
              <div className="mb-2">
                <p className="meta !mt-0 !mb-2">Current photos stay unless you upload new ones.</p>
                <MediaGallery urls={existingMedia} />
              </div>
            )}
            <ImageUploadField
              resetKey={uploadReset}
              label="Photos"
              maxImages={4}
              onFramedUrlsChange={setFramedUrls}
            />
          </div>
          <div className="compose-actions">
            <Button type="button" size="sm" variant="ghost" onClick={closeEditor}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy
                ? editingId
                  ? "Saving…"
                  : "Publishing…"
                : editingId
                  ? "Save changes"
                  : "Publish listing"}
            </Button>
          </div>
        </Panel>
      )}

      <ServiceBoardBody
        loading={loading}
        isEmpty={items.length === 0}
        variant="list"
        emptyTitle="No listings nearby"
        emptyDescription="Be the first to post something for your mandal."
        emptyAction={
          token ? (
            <Button type="button" size="sm" onClick={openCreate}>
              + Post a listing
            </Button>
          ) : undefined
        }
      >
        <div className="service-board-list is-dense">
          {items.map((item) => {
            const media =
              item.mediaUrls?.length
                ? item.mediaUrls
                : item.mediaUrl
                  ? [item.mediaUrl]
                  : [];
            const mine = canEdit(item);
            return (
              <article key={item.id} className="classified-card">
                <MediaGallery urls={media} className="story-media-bleed" />
                <div className="classified-card-body">
                  <p className="meta !mt-0">{item.category}</p>
                  <div className="classified-card-head">
                    <h3 className="card-title">{item.title}</h3>
                    {item.price && <p className="classified-price">₹ {item.price}</p>}
                  </div>
                  <p className="body-text line-clamp-3">{item.description}</p>
                  <p className="meta !mt-0">
                    {[item.location.village, item.location.mandal, item.location.district]
                      .filter(Boolean)
                      .join(" · ")}
                    {item.posterName ? ` · ${item.posterName}` : ""}
                  </p>
                  <div className="classified-card-actions">
                    {mine && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tonal"
                        onClick={() => openEdit(item)}
                      >
                        Edit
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
                      WhatsApp
                    </Button>
                    {!mine && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          window.location.href = "/app/messages";
                        }}
                      >
                        Message seller
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </ServiceBoardBody>
    </div>
  );
}
