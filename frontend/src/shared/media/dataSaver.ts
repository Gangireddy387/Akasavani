"use client";

import { useSyncExternalStore } from "react";

export type DataSaverPref = "auto" | "on" | "off";

const DATA_SAVER_KEY = "akasavani_data_saver";
const CHANGE_EVENT = "akasavani-data-saver";
const SLOW_NETWORKS = new Set(["slow-2g", "2g", "3g"]);

type NetworkInformation = EventTarget & { saveData?: boolean; effectiveType?: string };

function connection(): NetworkInformation | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetworkInformation }).connection;
}

export function readDataSaverPref(): DataSaverPref {
  if (typeof window === "undefined") return "auto";
  const raw = localStorage.getItem(DATA_SAVER_KEY);
  return raw === "on" || raw === "off" ? raw : "auto";
}

export function writeDataSaverPref(pref: DataSaverPref) {
  if (pref === "auto") localStorage.removeItem(DATA_SAVER_KEY);
  else localStorage.setItem(DATA_SAVER_KEY, pref);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** "auto" follows the browser's Save-Data flag and 2G/3G connections. */
export function isSlowNetwork() {
  const conn = connection();
  return Boolean(conn?.saveData || (conn?.effectiveType && SLOW_NETWORKS.has(conn.effectiveType)));
}

export function isDataSaverActive() {
  const pref = readDataSaverPref();
  if (pref === "on") return true;
  if (pref === "off") return false;
  return isSlowNetwork();
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  const conn = connection();
  conn?.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
    conn?.removeEventListener("change", onChange);
  };
}

export function useDataSaver(): boolean {
  return useSyncExternalStore(subscribe, isDataSaverActive, () => false);
}

export function useDataSaverPref(): DataSaverPref {
  return useSyncExternalStore(subscribe, readDataSaverPref, () => "auto" as const);
}

/** Server keeps a small twin for recompressed photos (img-*.webp); ask for it. */
export function smallMediaUrl(url: string): string {
  if (!url || url.startsWith("blob:") || url.startsWith("data:")) return url;
  const [pathPart] = url.split("?");
  if (!/\/uploads\/img-[A-Za-z0-9_-]+\.webp$/.test(pathPart)) return url;
  if (/[?&]size=sm(&|$)/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}size=sm`;
}
