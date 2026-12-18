import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const src = path.join(root, "src/app/globals.css");
const outDir = path.join(root, "src/styles");

fs.mkdirSync(outDir, { recursive: true });
const lines = fs.readFileSync(src, "utf8").split(/\r?\n/);

function mapName(title) {
  const t = title.toLowerCase();
  if (
    t.includes("design tokens") ||
    t.includes("shared system") ||
    t.includes("dark scheme") ||
    t.includes("flat corners") ||
    t.includes("appearance picker")
  ) {
    return "01-tokens";
  }
  if (
    t.includes("app shell") ||
    t.includes("layout rhythm") ||
    t.includes("type scale") ||
    t.includes("slim scroll") ||
    t.includes("soft crossfade") ||
    t.includes("keep chrome")
  ) {
    return "02-shell";
  }
  if (
    t.includes("search") ||
    t.includes("ui stacks") ||
    t.includes("date") ||
    t.includes("controls") ||
    t.includes("brand splash")
  ) {
    return "03-controls";
  }
  if (t.includes("landing") || t.includes("auth")) return "04-auth-landing";
  if (t.includes("swipe feed") || t.includes("media cover")) return "05-feed";
  if (t.includes("circles")) return "06-circles";
  if (t.includes("messages") || t.includes("chat")) return "07-chat";
  if (t.includes("radio")) return "08-radio";
  if (
    t.includes("register") ||
    t.includes("onboarding") ||
    t.includes("alerts") ||
    t.includes("classified")
  ) {
    return "09-misc";
  }
  return "10-features";
}

const sections = [];
let cur = { name: "00-tailwind", lines: [] };

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const m = line.match(/^\/\* ─── (.+?) ─── \*\//);
  if (m && i > 0) {
    sections.push(cur);
    cur = { name: mapName(m[1]), lines: [line] };
  } else {
    cur.lines.push(line);
  }
}
sections.push(cur);

const merged = [];
for (const s of sections) {
  if (merged.length && merged[merged.length - 1].name === s.name) {
    merged[merged.length - 1].lines.push(...s.lines);
  } else {
    merged.push(s);
  }
}

const imports = ['@import "tailwindcss";'];
const written = new Set();

for (const s of merged) {
  if (s.name === "00-tailwind") {
    const body = s.lines.filter(
      (l) => !l.startsWith('@import "tailwindcss"') && l.trim() !== "",
    );
    if (body.length) {
      const file = "00-base.css";
      fs.writeFileSync(path.join(outDir, file), `${body.join("\n")}\n`);
      imports.push(`@import "../styles/${file}";`);
    }
    continue;
  }
  const file = `${s.name}.css`;
  if (written.has(file)) {
    fs.appendFileSync(path.join(outDir, file), `\n${s.lines.join("\n")}\n`);
  } else {
    fs.writeFileSync(path.join(outDir, file), `${s.lines.join("\n")}\n`);
    written.add(file);
    imports.push(`@import "../styles/${file}";`);
  }
}

fs.writeFileSync(src, `${imports.join("\n")}\n`);
console.log(`Wrote ${written.size} style modules`);
console.log(imports.join("\n"));
