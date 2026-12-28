import type { LocalAd, Post } from "@/shared/types/models";
import { api } from "@/shared/services/api-client";

/** One sponsored slide after every `every` posts, cycling through the district's ads. */
export function injectSponsored(posts: Post[], ads: LocalAd[], every = 5): Post[] {
  if (!ads.length || posts.length < every) return posts;
  const out: Post[] = [];
  let next = 0;
  posts.forEach((post, index) => {
    out.push(post);
    if ((index + 1) % every === 0 && index < posts.length - 1) {
      out.push(sponsoredSlide(ads[next % ads.length], next));
      next += 1;
    }
  });
  return out;
}

function sponsoredSlide(ad: LocalAd, slot: number): Post {
  return {
    id: `ad:${ad.id}:${slot}`,
    authorId: "",
    type: "sponsored",
    title: ad.headline,
    body: ad.body,
    mediaUrl: ad.imageUrl || undefined,
    location: { state: "", district: ad.district, mandal: "", village: "" },
    language: "en",
    likes: [],
    comments: [],
    reportCount: 0,
    verifiedLocal: false,
    createdAt: "",
    sponsored: ad,
  };
}

export function adCtaHref(ad: LocalAd): string | null {
  if (!ad.ctaValue || ad.ctaKind === "none") return null;
  if (ad.ctaKind === "call") return `tel:${ad.ctaValue}`;
  if (ad.ctaKind === "whatsapp") return `https://wa.me/${ad.ctaValue.replace(/[^\d]/g, "")}`;
  return ad.ctaValue;
}

const SEEN_KEY = "akasavani_ad_seen";

/** Counts an impression at most once per ad per browser session. */
export function recordAdImpression(adId: string) {
  try {
    const seen = new Set<string>(JSON.parse(sessionStorage.getItem(SEEN_KEY) || "[]"));
    if (seen.has(adId)) return;
    seen.add(adId);
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-200)));
  } catch {
    /* storage blocked: still count it */
  }
  void api.adEvent(adId, "impression").catch(() => undefined);
}

export function recordAdClick(adId: string) {
  void api.adEvent(adId, "click").catch(() => undefined);
}
