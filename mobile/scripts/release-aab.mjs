import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = {
  ...process.env,
  CAPACITOR_REQUIRE_URL: "true",
  AKASAVANI_APP_DEBUG: "false",
};

const build = spawnSync(process.execPath, [path.join(root, "scripts", "android-build.mjs"), "bundleRelease"], {
  cwd: root,
  stdio: "inherit",
  env,
});
process.exit(build.status ?? 1);
