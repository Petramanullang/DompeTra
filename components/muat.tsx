"use client";
import { useLinkStatus } from "next/link";
/** Tanda kecil di dalam tautan selama halaman tujuannya dimuat. */
export function TandaMuat() {
  return <span className="putar" data-muat={useLinkStatus().pending ? "" : undefined} aria-hidden />;
}
