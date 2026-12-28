import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, ".env");

if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

const url = process.env.AKASAVANI_APP_URL?.trim();
if (!url) {
  console.warn("AKASAVANI_APP_URL is empty. The Android app will show the placeholder page.");
} else {
  console.log(`Android app will open ${url}`);
}

// Debug builds trust the LAN dev certificate; it must match the one the frontend dev server serves.
const lanCert = path.join(root, "..", "certs", "lan-cert.pem");
if (existsSync(lanCert)) {
  const rawDir = path.join(root, "android", "app", "src", "debug", "res", "raw");
  const bundled = path.join(rawDir, "akasavani_lan.pem");
  if (!existsSync(bundled) || !readFileSync(bundled).equals(readFileSync(lanCert))) {
    mkdirSync(rawDir, { recursive: true });
    copyFileSync(lanCert, bundled);
    console.log("Updated the debug app's LAN certificate to match certs/lan-cert.pem");
  }
}

const cap = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["cap", "sync", "android"],
  { cwd: root, stdio: "inherit", env: process.env, shell: process.platform === "win32" },
);

process.exit(cap.status ?? 1);
