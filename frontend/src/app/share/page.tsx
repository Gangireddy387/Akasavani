import type { Metadata } from "next";
import { ShareLanding } from "@/shared/components/ShareLanding";

type Search = {
  m?: string;
  id?: string;
  d?: string;
  md?: string;
  t?: string;
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Search> | Search;
}): Promise<Metadata> {
  const sp = await Promise.resolve(searchParams);
  const district = String(sp.d || "").trim();
  const title = String(sp.t || "").trim() || "Local update";
  const brand = district ? `Akasavani · ${district}` : "Akasavani";
  return {
    title: `${title} | ${brand}`,
    description: district
      ? `${title} — shared from ${district} on Akasavani`
      : `${title} — shared on Akasavani`,
    openGraph: {
      title: `${title} | ${brand}`,
      description: district
        ? `Hyperlocal from ${district}`
        : "Hyperlocal news & services",
      siteName: brand,
      type: "article",
    },
  };
}

export default async function SharePage({
  searchParams,
}: {
  searchParams: Promise<Search> | Search;
}) {
  const sp = await Promise.resolve(searchParams);
  return (
    <ShareLanding
      module={String(sp.m || "post")}
      id={String(sp.id || "")}
      district={String(sp.d || "")}
      mandal={String(sp.md || "")}
      title={String(sp.t || "")}
    />
  );
}
