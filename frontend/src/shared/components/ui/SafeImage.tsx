"use client";

import Image from "next/image";
import { smallMediaUrl, useDataSaver } from "@/shared/media/dataSaver";
import { isAllowedMediaUrl, resolveMediaUrl } from "@/shared/utils/mediaUrl";

/**
 * Prefer next/image for http(s) allowlisted media; fall back to <img> for
 * blob/data or when dimensions are fluid. Data saver swaps in the small copy
 * unless `full` is set (zoomed viewers).
 */
export function SafeImage({
  src,
  alt,
  className = "",
  width,
  height,
  fill,
  sizes,
  unoptimized,
  full = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  fill?: boolean;
  sizes?: string;
  unoptimized?: boolean;
  full?: boolean;
}) {
  const dataSaver = useDataSaver();
  const base = resolveMediaUrl(src);
  if (!base || !isAllowedMediaUrl(base)) {
    return <span className={`safe-image-empty ${className}`} aria-hidden />;
  }
  const resolved = dataSaver && !full ? smallMediaUrl(base) : base;

  const sameOrigin =
    typeof window !== "undefined" &&
    /^https?:\/\//i.test(resolved) &&
    resolved.startsWith(window.location.origin);
  const isRemote = /^https?:\/\//i.test(resolved) && !sameOrigin;
  const hasQuery = resolved.includes("?");
  if (isRemote && (fill || (width && height))) {
    return (
      <Image
        src={resolved}
        alt={alt}
        className={className}
        width={fill ? undefined : width}
        height={fill ? undefined : height}
        fill={fill}
        sizes={sizes}
        // Signed /uploads URLs and local API hosts are safest unoptimized.
        unoptimized={unoptimized ?? hasQuery}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={resolved} alt={alt} className={className} loading="lazy" decoding="async" />
  );
}
