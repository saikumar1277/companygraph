"use client";

import { useState } from "react";
import { safeHttpUrl } from "@/lib/url";
import { cn } from "@/lib/utils";

interface CompanyLogoProps {
  url: string | undefined;
  /** Status colour, used for the glowing dot fallback and the ring. */
  color: string;
  /** Pixel size of the logo tile. */
  size?: number;
  className?: string;
}

/**
 * Company logo with a graceful fallback: if there is no logo, or it fails to
 * load, a glowing status dot is shown instead (the original design).
 */
export function CompanyLogo({ url, color, size = 20, className }: CompanyLogoProps) {
  const src = safeHttpUrl(url);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    const dot = Math.max(8, Math.round(size * 0.34));
    return (
      <span className={cn("flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }}>
        <span className="rounded-full" style={{ width: dot, height: dot, background: color, boxShadow: `0 0 10px ${color}` }} />
      </span>
    );
  }

  return (
    <span
      className={cn("relative flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white", className)}
      style={{ width: size, height: size, boxShadow: `0 0 0 1.5px ${color}, 0 0 10px ${color}55` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary third-party hosts; next/image would need each one allow-listed */}
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setFailedSrc(src)}
        className="size-full object-contain"
      />
    </span>
  );
}
