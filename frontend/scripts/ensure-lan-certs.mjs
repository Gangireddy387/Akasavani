import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(frontendRoot, "..");
const certDir = path.join(repoRoot, "certs");
const keyPath = path.join(certDir, "lan-key.pem");
const certPath = path.join(certDir, "lan-cert.pem");

function opensslBin() {
  const candidates = [
    process.env.OPENSSL_BIN,
    "openssl",
    "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
    "C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe",
  ].filter(Boolean);

  for (const bin of candidates) {
    const probe = spawnSync(bin, ["version"], { encoding: "utf8" });
    if (probe.status === 0) return bin;
  }
  return null;
}

function lanIps() {
  const ips = new Set(["127.0.0.1"]);
  for (const rows of Object.values(os.networkInterfaces())) {
    for (const row of rows || []) {
      if (row.family === "IPv4" && !row.internal) ips.add(row.address);
    }
  }
  return [...ips];
}

if (existsSync(keyPath) && existsSync(certPath)) {
  process.exit(0);
}

const openssl = opensslBin();
if (!openssl) {
  console.error(
    "Missing certs/lan-key.pem. Install Git for Windows (includes openssl) or run mobile/scripts/set-lan-url.ps1.",
  );
  process.exit(1);
}

mkdirSync(certDir, { recursive: true });

const san = ["DNS:localhost", ...lanIps().map((ip) => `IP:${ip}`)].join(",");
const result = spawnSync(
  openssl,
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-sha256",
    "-days",
    "825",
    "-nodes",
    "-keyout",
    keyPath,
    "-out",
    certPath,
    "-subj",
    "/CN=Akasavani LAN",
    "-addext",
    `subjectAltName=${san}`,
  ],
  { encoding: "utf8" },
);

if (result.status !== 0) {
  console.error(result.stderr || result.stdout || "Could not create LAN HTTPS certificates.");
  process.exit(result.status || 1);
}

const rawDir = path.join(repoRoot, "mobile", "android", "app", "src", "debug", "res", "raw");
if (existsSync(path.dirname(rawDir))) {
  mkdirSync(rawDir, { recursive: true });
  copyFileSync(certPath, path.join(rawDir, "akasavani_lan.pem"));
}

console.log(`Created LAN HTTPS certificates in ${certDir}`);
