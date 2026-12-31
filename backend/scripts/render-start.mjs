import { spawnSync } from "node:child_process";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: false });
  if (result.status) process.exit(result.status ?? 1);
}

run("npx", ["tsx", "src/shared/database/migrate.ts"]);

if (process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD) {
  run("npx", ["tsx", "src/seed/create-super-admin.ts"]);
}

run("node", ["dist/server.js"]);
