import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadMobileEnv } from "./loadEnv.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Gradle reads AKASAVANI_APP_URL for the App Links host, so it needs .env too.
loadMobileEnv(root);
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

// Capacitor 8 compiles with Java 21.
const MIN_JAVA = 21;

function javaMajor(home) {
  try {
    const release = readFileSync(path.join(home, "release"), "utf8");
    const version = release.match(/JAVA_VERSION="([^"]+)"/)?.[1];
    if (!version) return 0;
    const [first, second] = version.split(".").map(Number);
    return first === 1 ? second : first;
  } catch {
    return 0;
  }
}

function findJdk() {
  if (env.JAVA_HOME && javaMajor(env.JAVA_HOME) >= MIN_JAVA) return env.JAVA_HOME;

  const programFiles = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean);
  const parents = [
    ...programFiles.flatMap((base) =>
      ["Java", "Microsoft", "Eclipse Adoptium", "Zulu", "Amazon Corretto", "BellSoft"].map((dir) =>
        path.join(base, dir),
      ),
    ),
    "/usr/lib/jvm",
    "/Library/Java/JavaVirtualMachines",
  ];
  const homes = parents.flatMap((parent) => {
    try {
      return readdirSync(parent).flatMap((name) => [
        path.join(parent, name),
        path.join(parent, name, "Contents", "Home"),
      ]);
    } catch {
      return [];
    }
  });
  homes.push(...programFiles.map((base) => path.join(base, "Android", "Android Studio", "jbr")));

  return homes
    .map((home) => ({ home, major: javaMajor(home) }))
    .filter(({ major }) => major >= MIN_JAVA)
    .sort((a, b) => a.major - b.major)[0]?.home;
}

const jdk = findJdk();
if (jdk) {
  env.JAVA_HOME = jdk;
  env.PATH = `${path.join(jdk, "bin")}${path.delimiter}${env.PATH || env.Path || ""}`;
  if (process.platform === "win32") delete env.Path;
  console.log(`Using JDK: ${jdk}`);
} else {
  console.error(`JDK ${MIN_JAVA}+ not found. Install it or set JAVA_HOME to a JDK ${MIN_JAVA}+ folder.`);
  process.exit(1);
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
// The published copy may be left over from an older build, so take the newest file.
const built = candidates
  .filter((candidate) => existsSync(candidate))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];

if (!built) {
  console.error(`Build finished, but the file was not found: ${published}`);
  process.exit(1);
}

if (path.resolve(built) !== path.resolve(published)) {
  mkdirSync(path.dirname(published), { recursive: true });
  copyFileSync(built, published);
}

console.log(`Built ${published}`);
