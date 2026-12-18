"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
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
  posterName?: string | null;
  createdAt: string;
};

export default function ClassifiedsPage() {
  const { token, user } = useAuth();
  const [items, setItems] = useState<Classified[]>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [compose, setCompose] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "",
    price: "",
    category: "general",
    description: "",
  });
  const [framedUrls, setFramedUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);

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

  async function onCreate(e: FormEvent) {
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
      const { classified } = await api.createClassified(token, {
        ...form,
        mediaUrls,
        mediaUrl: mediaUrls[0],
      });
      setItems((prev) => [classified as Classified, ...prev]);
      setForm({ title: "", price: "", category: "general", description: "" });
      setFramedUrls([]);
      setUploadReset((n) => n + 1);
      setCompose(false);
      setStatus("Listing published");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Classifieds"
        subtitle="Buy & sell locally — hand off in chat"
        actions={
          <Button type="button" size="sm" onClick={() => setCompose(true)}>
            + Post listing
          </Button>
        }
      />

      {error && <Banner tone="danger" size="sm" title={error} />}
      {status && <Toast tone="success" onClose={() => setStatus("")}>{status}</Toast>}

      <div className="mt-3 flex flex-wrap gap-2 items-end">
        <SearchField
          value={q}
          onChange={setQ}
          onSearch={() => void load(q)}
          placeholder="Search listings"
          buttonLabel="Search"
        />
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

      {compose && (
        <Panel as="form" className="mt-3 easy-form" onSubmit={onCreate}>
          <div className="panel-head">
            <div>
              <h2 className="section-label">Post listing</h2>
              <p className="meta !mt-0">Buy &amp; sell locally — hand off in chat.</p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => setCompose(false)}>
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
                options={[
                  { value: "general", label: "General" },
                  { value: "goods", label: "Goods" },
                  { value: "vehicles", label: "Vehicles" },
                  { value: "property", label: "Property" },
                  { value: "services", label: "Services" },
                  { value: "agriculture", label: "Agriculture" },
                  { value: "tuition", label: "Tuition" },
                  { value: "other", label: "Other" },
                ]}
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
            <p className="form-section-title">Photos (optional)</p>
            <ImageUploadField
              resetKey={uploadReset}
              label="Photos"
              maxImages={4}
              onFramedUrlsChange={setFramedUrls}
            />
          </div>
          <div className="compose-actions">
            <Button type="button" size="sm" variant="ghost" onClick={() => setCompose(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Publishing…" : "Publish listing"}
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
            <Button type="button" size="sm" onClick={() => setCompose(true)}>
              + Post a listing
            </Button>
          ) : undefined
        }
      >
        <div className="mt-3 grid gap-3">
          {items.map((item) => {
            const media =
              item.mediaUrls?.length
                ? item.mediaUrls
                : item.mediaUrl
                  ? [item.mediaUrl]
                  : [];
            return (
              <article key={item.id} className="classified-card">
                <MediaGallery urls={media} className="story-media-bleed" />
                <div className="p-3">
                  <p className="meta !mt-0">{item.category}</p>
                  <h3 className="card-title">{item.title}</h3>
                  {item.price && <p className="classified-price">₹ {item.price}</p>}
                  <p className="body-text line-clamp-3">{item.description}</p>
                  <p className="meta">
                    {[item.location.village, item.location.mandal, item.location.district]
                      .filter(Boolean)
                      .join(" · ")}
                    {item.posterName ? ` · ${item.posterName}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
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
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        window.location.href = "/app/messages";
                      }}
                    >
                      Message seller
                    </Button>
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
