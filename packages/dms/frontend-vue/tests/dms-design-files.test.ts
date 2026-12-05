import {
  chmodSync,
  existsSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { build, type Rollup } from "vite";
import { expect, it, vi } from "vitest";
import { FONT_SUBSETS } from "@antelopejs/dms-design";
import { dmsDesign } from "../build/dms-design.ts";
import {
  PNG,
  MANROPE_FACES,
  dirs,
  write,
  color,
  design,
  serve,
  origin,
  stylesheet,
  loadDesign,
  watchEmail,
  buildEmail,
  useDesignProjects,
} from "./helpers/dms-design-server";

/** How long a watching build takes to watch a missing `design/` after a build ends: chokidar misses a folder created sooner. */
const WATCH_SETTLE_MS = 1_000;

useDesignProjects();

it("serves each logo of design/brand/ at the URL the brand gives, and leaves dark out where theme.json does; a plugin that names files it does not serve fails it", async () => {
  write("design/brand/logo.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>');
  design(
    {},
    {
      brand: {
        name: "Maison Ocre",
        logo: { alt: "Maison Ocre", default: { light: "brand/logo.svg" } },
      },
    },
  );
  const server = await serve();
  const { brand } = await loadDesign(server);
  expect(brand.name).toBe("Maison Ocre");
  expect(brand.logo?.alt).toBe("Maison Ocre");
  expect(brand.logo?.default?.dark).toBeUndefined();
  const answer = await fetch(
    new URL(brand.logo?.default?.light ?? "", origin(server)),
  );
  expect(answer.status).toBe(200);
  expect(await answer.text()).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>');
});

it("serves no file of design/ outside brand/ and fonts/, encoded traversal and NUL included; a plugin that opens design/ fails it", async () => {
  write("design/brand/logo.svg", "<svg/>");
  design({});
  const server = await serve();
  const brand = join(realpathSync(dirs.project), "design/brand");
  const status = async (path: string) =>
    (await fetch(new URL(`/@fs${path}`, origin(server)))).status;
  expect(await status(`${brand}/logo.svg`)).toBe(200);
  expect(
    await status(join(realpathSync(dirs.project), "design/theme.json")),
  ).toBe(403);
  expect(await status(`${brand}/%2e%2e/theme.json`)).toBe(403);
  expect(await status(`${brand}/..%2ftheme.json`)).not.toBe(200);
  expect(await status(`${brand}/logo.svg%00.png`)).not.toBe(200);
});

it("refuses a logo whose real path leaves design/brand/; a plugin that follows the link fails it", async () => {
  write("design/secret.txt", "not a logo");
  mkdirSync(join(dirs.project, "design/brand"), { recursive: true });
  symlinkSync(
    join(dirs.project, "design/secret.txt"),
    join(dirs.project, "design/brand/logo.svg"),
  );
  design({}, { brand: { logo: { default: { light: "brand/logo.svg" } } } });
  await expect(loadDesign(await serve())).rejects.toThrow(
    "theme.json brand.logo.default.light: leads out of brand/ through a link",
  );
});

it("refuses any file of design/brand/ or design/fonts/ whose real path leaves its folder, served, raw or as a URL; a plugin that lets Vite follow the link fails it", async () => {
  write("design/secret.txt", "not a logo");
  write("design/brand/logo.svg", "<svg/>");
  const designDir = join(realpathSync(dirs.project), "design");
  mkdirSync(join(designDir, "fonts"), { recursive: true });
  for (const link of ["brand/link.svg", "fonts/link.woff2"]) {
    symlinkSync(join(designDir, "secret.txt"), join(designDir, link));
  }
  symlinkSync(
    join(designDir, "brand/logo.svg"),
    join(designDir, "brand/alias.svg"),
  );
  design({});
  const server = await serve();
  const status = async (path: string) =>
    (await fetch(new URL(path, origin(server)))).status;
  for (const link of ["brand/link.svg", "fonts/link.woff2"]) {
    expect(await status(`/@fs${designDir}/${link}`)).toBe(403);
    expect(await status(`/@fs${designDir}/${link}?raw`)).toBe(403);
    expect(await status(`/@fs${designDir}/${link}?url`)).toBe(403);
  }
  expect(await status(`/@fs${designDir}/brand/alias.svg`)).toBe(200);
  expect(await status(`/@fs${designDir}/brand/logo.svg`)).toBe(200);
});

it("refuses a link out of design/brand/ asked for through another case of a folder name, and serves the logo so on a disk that ignores case; a plugin that compares names case by case fails it", async () => {
  write("design/secret.txt", "not a logo");
  write("design/brand/logo.svg", "<svg/>");
  const projectDir = realpathSync(dirs.project);
  const designDir = join(projectDir, "design");
  symlinkSync(join(designDir, "secret.txt"), join(designDir, "brand/link.svg"));
  design({});
  const server = await serve();
  const status = async (path: string) =>
    (await fetch(new URL(path, origin(server)))).status;
  for (const path of [
    `/@fs${designDir}/BRAND/link.svg`,
    `/@fs${designDir}/Brand/link.svg?raw`,
    `/@fs${projectDir}/DESIGN/brand/link.svg`,
  ]) {
    expect(await status(path), path).not.toBe(200);
  }
  const ignoresCase = existsSync(join(designDir, "BRAND"));
  expect(await status(`/@fs${designDir}/BRAND/logo.svg`)).toBe(
    ignoresCase ? 200 : 404,
  );
});

it("refuses a link out of design/brand/ asked for with a trailing or doubled slash, which Vite drops before it reads the file; a plugin that checks the path as written fails it", async () => {
  write("design/secret.txt", "not a logo");
  write("design/brand/logo.svg", "<svg/>");
  const designDir = join(realpathSync(dirs.project), "design");
  symlinkSync(join(designDir, "secret.txt"), join(designDir, "brand/link.svg"));
  design({});
  const server = await serve();
  const status = async (path: string) =>
    (await fetch(new URL(path, origin(server)))).status;
  for (const path of [
    `/@fs${designDir}/brand/link.svg/`,
    `/@fs${designDir}/brand/link.svg/?raw`,
    `/@fs${designDir}/brand/link.svg//`,
    `/@fs${designDir}//brand//link.svg/`,
  ]) {
    expect(await status(path), path).not.toBe(200);
  }
  expect(await status(`/@fs${designDir}/brand/logo.svg`)).toBe(200);
});

it("emits the e-mail logo as a file of the e-mail build, never as a data: URL; a plugin that lets Vite inline it fails it", async () => {
  write("design/brand/logo-email.png", PNG);
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  writeFileSync(
    join(dirs.root, "email.ts"),
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\n',
  );
  const result = await build({
    root: dirs.root,
    logLevel: "silent",
    configFile: false,
    plugins: [dmsDesign(dirs.project)],
    build: {
      write: false,
      ssr: join(dirs.root, "email.ts"),
      ssrEmitAssets: true,
    },
  });
  if (!("output" in result)) throw new Error("the build wrote no output");
  const asset = result.output.find(
    (output): output is Rollup.OutputAsset =>
      output.type === "asset" && Buffer.from(output.source).equals(PNG),
  );
  const chunk = result.output.find((output) => output.type === "chunk");
  expect(asset?.fileName).toMatch(/\.png$/u);
  expect(chunk?.type === "chunk" && chunk.code).toContain(
    `/${asset?.fileName}`,
  );
  expect(chunk?.type === "chunk" && chunk.code).not.toContain("data:");
});

it("calls a production build no preview, so its e-mails keep the public-only logo rule; a plugin that flags every build a preview fails it", async () => {
  design({});
  writeFileSync(
    join(dirs.root, "email.ts"),
    'import design from "virtual:dms-design";\nexport const preview = design.preview;\n',
  );
  const result = await build({
    root: dirs.root,
    logLevel: "silent",
    configFile: false,
    plugins: [dmsDesign(dirs.project)],
    build: { write: false, ssr: join(dirs.root, "email.ts") },
  });
  if (!("output" in result)) throw new Error("the build wrote no output");
  const chunk = result.output.find((output) => output.type === "chunk");
  expect(chunk?.type === "chunk" && chunk.code).toMatch(/preview\W+false/u);
});

it("rebuilds a watching e-mail build when a file of design/ changes; a plugin that compiles design/ once per process fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const email = await watchEmail(
    'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
  );
  expect(await email.next()).toContain("#123456");
  expect(
    await email.next(() => design({ ui: { bg: color("#654321") } })),
  ).toContain("#654321");
}, 45_000);

it("rebuilds a watching e-mail build when design/ is created after it started; a plugin that only watches the files design/ held at its first build fails it", async () => {
  const email = await watchEmail(
    'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
  );
  expect(await email.next()).toContain("#ffffff");
  await new Promise((resolve) => setTimeout(resolve, WATCH_SETTLE_MS));
  expect(
    await email.next(() => design({ ui: { bg: color("#654321") } })),
  ).toContain("#654321");
}, 45_000);

it("inlines the logos of a watching build, whose files the development dashboard does not serve, and calls it a preview; a plugin that names an unserved /assets/ file fails it", async () => {
  write("design/brand/logo-email.png", PNG);
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  const email = await watchEmail(
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\nexport const preview = design.preview;\n',
  );
  const code = await email.next();
  expect(code).toContain(`data:image/png;base64,${PNG.toString("base64")}`);
  expect(code).not.toContain("/assets/");
  expect(code).toMatch(/preview\W+true/u);
}, 30_000);

it("compiles the design again for each build, so a plugin a watching build used gives a later production build no preview and no inlined logo; a plugin that keeps the compiled design across builds fails it", async () => {
  write("design/brand/logo-email.png", PNG);
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  const source =
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\nexport const preview = design.preview;\n';
  const plugin = dmsDesign(dirs.project);
  const email = await watchEmail(source, plugin);
  expect(await email.next()).toContain("data:image/png");
  await email.close();
  const code = await buildEmail(source, plugin);
  expect(code).toMatch(/preview\W+false/u);
  expect(code).not.toContain("data:");
}, 30_000);

it("reads no file of design/ to watch in a production build, so a linked folder it cannot read does not fail it; a plugin that walks design/ in every build fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const outside = join(dirs.base, "shared");
  mkdirSync(join(outside, "locked"), { recursive: true });
  chmodSync(join(outside, "locked"), 0o000);
  symlinkSync(outside, join(dirs.project, "design/shared"));
  try {
    expect(
      await buildEmail(
        'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
      ),
    ).toContain("#123456");
  } finally {
    chmodSync(join(outside, "locked"), 0o755);
  }
});

it("walks no linked folder of design/ in a watching build; a plugin that follows the link into a folder it cannot read fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const outside = join(dirs.base, "shared");
  mkdirSync(join(outside, "locked"), { recursive: true });
  chmodSync(join(outside, "locked"), 0o000);
  symlinkSync(outside, join(dirs.project, "design/shared"));
  try {
    const email = await watchEmail(
      'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
    );
    expect(await email.next()).toContain("#123456");
  } finally {
    chmodSync(join(outside, "locked"), 0o755);
  }
}, 30_000);

it("leaves out, with a warning, a logo too large to inline in a watching build; a plugin that inlines any size fails it", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  write("design/brand/logo-email.png", Buffer.alloc(600 * 1024, 1));
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  const email = await watchEmail(
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\n',
  );
  const code = await email.next();
  expect(code).not.toContain("data:");
  expect(code).not.toContain("/assets/");
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("logo-email.png"));
  warn.mockRestore();
}, 30_000);

it("writes the @font-face rules of the hosted fonts in design/fonts/ as the builder wrote them, for the files present only; a plugin that declares a font without its file fails it", async () => {
  for (const name of [
    "manrope-5.3.0-latin-ext-wght-normal.woff2",
    "manrope-5.3.0-latin-wght-normal.woff2",
    "manrope-5.3.0-OFL.txt",
    "unknown-1.0.0-latin-wght-normal.woff2",
  ]) {
    write(`design/fonts/${name}`, "wOF2".padEnd(8192, "\0"));
  }
  const fonts = join(realpathSync(dirs.project), "design/fonts");
  const css = await stylesheet(await serve());
  const faces = [...css.matchAll(/@font-face \{\n[^}]*\}/gu)]
    .map(([rule]) => rule)
    .filter((rule) => !rule.includes('font-family: "Geist'));
  expect(`${faces.join("\n\n")}\n`).toBe(
    MANROPE_FACES.replaceAll("/branding/fonts/", `/@fs${fonts}/`),
  );
});

it("writes the @font-face rules of a Google Fonts family the builder fetched for a token that names it first, over the weights each file covers; a plugin that declares a fetched family no token names, or one weight for a variable file, fails it", async () => {
  const heading = ["Fraunces", "Georgia", "serif"];
  design({ font: { heading: { $type: "fontFamily", $value: heading } } });
  for (const name of [
    "fraunces-latin-400-700-normal.woff2",
    "fraunces-latin-ext-400-normal.woff2",
    "fraunces-OFL.txt",
    "lora-latin-400-700-normal.woff2",
  ]) {
    write(`design/fonts/${name}`, "wOF2".padEnd(8192, "\0"));
  }
  const css = await stylesheet(await serve());
  const faces = css.matchAll(
    /font-family: "Fraunces";[^}]*?font-weight: ([\d ]+);[^}]*?\/([\w-]+\.woff2)"\) format\("woff2"\);\n {2}unicode-range: ([^;]+);/gu,
  );
  expect(
    [...faces].map(([, weight, file, range]) => [weight, file, range]),
  ).toEqual([
    ["400 700", "fraunces-latin-400-700-normal.woff2", FONT_SUBSETS.latin],
    ["400", "fraunces-latin-ext-400-normal.woff2", FONT_SUBSETS["latin-ext"]],
  ]);
  expect(css).not.toContain("lora-");
  expect(css).toContain('--font-heading: "Fraunces", "Georgia", serif;');
});

it("escapes < in the compiled CSS, so a font name cannot close a <style> holding it; a plugin that copies the name as written fails it", async () => {
  design({
    font: {
      sans: {
        $type: "fontFamily",
        $value: ["Evil</style><script>alert(1)</script>", "sans-serif"],
      },
    },
  });
  const css = await stylesheet(await serve());
  expect(css).toContain('"Evil\\3c /style>\\3c script>alert(1)\\3c /script>"');
  expect(css).not.toMatch(/<\/style/iu);
});
