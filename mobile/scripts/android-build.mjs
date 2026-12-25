import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const task = process.argv[2] || "assembleDebug";
const onOneDrive = /onedrive/i.test(root);
const localRoot = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Local");
const buildDir =
  process.env.AKASAVANI_BUILD_DIR?.trim() ||
  (onOneDrive && localRoot ? path.join(localRoot, "akasavani-android-build") : "");

const env = { ...process.env };
if (buildDir) {
  mkdirSync(buildDir, { recursive: true });
  env.AKASAVANI_BUILD_DIR = buildDir;
  console.log(`Gradle build folder: ${buildDir}`);
}

const sync = spawnSync(process.execPath, [path.join(root, "scripts", "sync.mjs")], {
  cwd: root,
  stdio: "inherit",
  env,
});
if (sync.status) process.exit(sync.status ?? 1);

const gradle = spawnSync(process.platform === "win32" ? "gradlew.bat" : "./gradlew", [task], {
  cwd: path.join(root, "android"),
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});
if (gradle.status) process.exit(gradle.status ?? 1);

const artifact =
  task === "bundleRelease"
    ? ["outputs", "bundle", "release", "app-release.aab"]
    : ["outputs", "apk", "debug", "app-debug.apk"];
const published = path.join(root, "android", "app", "build", ...artifact);
const candidates = [
  published,
  path.join(root, "android", "app", ...artifact),
  ...(buildDir
    ? [path.join(buildDir, "app", ...artifact), path.join(buildDir, "app", "build", ...artifact)]
    : []),
];
const built = candidates.find((candidate) => existsSync(candidate));

if (!built) {
  console.error(`Build finished, but the file was not found: ${published}`);
  process.exit(1);
}

if (path.resolve(built) !== path.resolve(published)) {
  mkdirSync(path.dirname(published), { recursive: true });
  copyFileSync(built, published);
}

console.log(`Built ${published}`);
