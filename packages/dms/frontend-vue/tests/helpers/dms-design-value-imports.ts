import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");
const SOURCE_DIRS = ["layers"];
const SKIP = new Set(["node_modules", ".nuxt", ".output", "dist"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(?:ts|vue)$/.test(name) ? [path] : [];
  });
}

/** Imports of `@antelopejs/dms-design` that bring a value, not only types. */
export function valueImports(source: string): string[] {
  const statements =
    source.match(/import[^;'"]*from\s*["']@antelopejs\/dms-design["']/g) ?? [];
  return statements.filter((statement) => {
    if (/^import\s+type\s/.test(statement)) return false;
    const names = /\{([^}]*)\}/.exec(statement)?.[1];
    if (names === undefined) return true;
    return names
      .split(",")
      .map((name) => name.trim())
      .some((name) => name !== "" && !name.startsWith("type "));
  });
}

/** The files under `layers/` that import a value from `@antelopejs/dms-design`, as paths from the Vue layer's root. */
export function layersWithValueImports(): string[] {
  return SOURCE_DIRS.flatMap((dir) =>
    files(join(ROOT, dir)).filter(
      (file) => valueImports(readFileSync(file, "utf8")).length > 0,
    ),
  ).map((file) => file.slice(ROOT.length + 1));
}
