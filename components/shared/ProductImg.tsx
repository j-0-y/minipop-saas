"use client";

import { useState } from "react";

/** Product thumbnail — chobi thakle dekhay, click korle boro (zoom). */
export default function ProductImg({ src, size = 56 }: { src?: string; size?: number }) {
  const [zoom, setZoom] = useState(false);
  if (!src) {
    return (
      <span
        className="inline-flex flex-none items-center justify-center rounded-[10px] bg-brand-light"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
      >
        🧸
      </span>
    );
  }
  return (
    <>
      <span
        onClick={(e) => {
          e.stopPropagation();
          setZoom(true);
        }}
        className="inline-flex flex-none cursor-zoom-in"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="dress"
          loading="lazy"
          className="rounded-[10px] border border-pink-100 object-cover"
          style={{ width: size, height: size }}
        />
      </span>
      {zoom && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setZoom(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="dress boro" className="max-h-[90vh] max-w-full rounded-xl" />
        </div>
      )}
    </>
  );
}
