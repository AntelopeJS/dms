import {
  existsSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { build, type Rollup } from "vite";
import { expect, it } from "vitest";
import { FONT_SUBSETS } from "@antelopejs/dms-design";
import { dmsDesign } from "../build/dms-design.ts";
import {
  design,
  loadDesign,
  origin,
  dirs,
  serve,
  stylesheet,
  useDesignProjects,
  write,
} from "./helpers/dms-design-server";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const MANROPE_FACES = `@font-face {
  font-family: "Manrope";
  font-style: normal;
  font-weight: 200 800;
  font-display: swap;
  src: url("/branding/fonts/manrope-5.3.0-latin-ext-wght-normal.woff2") format("woff2");
  unicode-range: U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;
}

@font-face {
  font-family: "Manrope";
  font-style: normal;
  font-weight: 200 800;
  font-display: swap;
  src: url("/branding/fonts/manrope-5.3.0-latin-wght-normal.woff2") format("woff2");
  unicode-range: U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;
}
`;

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
