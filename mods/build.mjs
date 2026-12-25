// [cheesecake] bundles the mods that ship with the app: node build.mjs [mod...]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const HERE = import.meta.dirname;
const FORK = join(HERE, "../../t3code-mata");
const OUT = join(FORK, "apps/web/public/mods");
const { buildSync } = createRequire(import.meta.url)(
  join(FORK, "node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild"),
);

const { parseManifest } = await import(
  pathToFileURL(join(FORK, "apps/web/src/mods/format.ts")).href
);

const all = readdirSync(HERE).filter((name) => existsSync(join(HERE, name, "plugin.json")));
const wanted = process.argv.slice(2);
for (const name of wanted.length > 0 ? wanted : all) {
  const manifest = parseManifest(readFileSync(join(HERE, name, "plugin.json"), "utf8"));
  if (manifest.id !== name) throw new Error(`${name}: ${manifest.id ?? manifest}`);
  mkdirSync(join(OUT, name), { recursive: true });
  buildSync({
    entryPoints: [join(HERE, name, "src/main.ts")],
    outfile: join(OUT, name, "main.js"),
    bundle: true,
    format: "esm",
    target: "es2023",
    charset: "utf8",
  });
  cpSync(join(HERE, name, "plugin.json"), join(OUT, name, "plugin.json"));
}
const built = readdirSync(OUT).filter((name) => existsSync(join(OUT, name, "main.js")));
writeFileSync(join(OUT, "index.json"), `${JSON.stringify(built)}\n`);
console.log(built.join(", "));
