import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOSTED_FONTS } from "@antelopejs/dms-design";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { draftAnswer } from "../build/dms-design-drafts";

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>';
const FONT = HOSTED_FONTS[0];
const FACE = `${FONT?.packageName}-${FONT?.version}-latin-wght-normal.woff2`;

let root = "";

function draftFile(path: string, content: string): void {
  const file = join(root, "mockups", "shop", "design-draft", path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
}

function serve(url: string) {
  const answer = draftAnswer(root, url, "/");
  return {
    passed: answer === undefined,
    status: answer?.status,
    type: answer?.status === 200 ? answer.type : undefined,
    body: answer?.status === 200 ? answer.body.toString() : "",
  };
}

describe("the development server's drafts of the design system", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "dms-design-drafts-"));
    draftFile("theme.json", "{}\n");
    draftFile("brand/logo.svg", LOGO);
    draftFile(`fonts/${FACE}`, "wOF2");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("serves the draft's logo and the @font-face rules of its fonts at its own URLs (fails when a draft's files are not reachable)", () => {
    const logo = serve("/@dms-design/drafts/shop/brand/logo.svg");
    expect(logo).toMatchObject({ status: 200, type: "image/svg+xml" });
    expect(logo.body).toBe(LOGO);

    const faces = serve("/@dms-design/drafts/shop/faces.css");
    expect(faces).toMatchObject({ status: 200, type: "text/css" });
    expect(faces.body).toContain(`font-family: "${FONT?.family}"`);
    expect(faces.body).toContain(
      `url("/@dms-design/drafts/shop/fonts/${FACE}")`,
    );
  });

  it("lets every other request through to Vite", () => {
    expect(serve("/@fs/anything.svg").passed).toBe(true);
  });

  it("serves no file that leaves the draft, nor another type than a logo or a font (fails when a link or a path escapes)", () => {
    writeFileSync(join(root, "secret.svg"), "secret");
    symlinkSync(
      join(root, "secret.svg"),
      join(root, "mockups", "shop", "design-draft", "brand", "link.svg"),
    );
    draftFile("brand/notes.html", "<script>1</script>");

    expect(serve("/@dms-design/drafts/shop/brand/link.svg").status).toBe(404);
    expect(serve("/@dms-design/drafts/shop/brand/notes.html").status).toBe(403);
    expect(serve("/@dms-design/drafts/shop/theme.json").status).toBe(404);
    expect(
      serve("/@dms-design/drafts/shop/brand/..%2F..%2Fsecret.svg").status,
    ).toBe(404);
    expect(serve("/@dms-design/drafts/..%2Fshop/brand/logo.svg").status).toBe(
      404,
    );
  });

  it("serves nothing of a draft that is a link elsewhere", () => {
    const elsewhere = mkdtempSync(join(tmpdir(), "dms-design-elsewhere-"));
    mkdirSync(join(elsewhere, "brand"));
    writeFileSync(join(elsewhere, "brand", "logo.svg"), LOGO);
    mkdirSync(join(root, "mockups", "away"));
    symlinkSync(elsewhere, join(root, "mockups", "away", "design-draft"));

    expect(serve("/@dms-design/drafts/away/brand/logo.svg").status).toBe(404);
    rmSync(elsewhere, { recursive: true, force: true });
  });
});
