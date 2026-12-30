import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LogoUpload } from "@antelopejs/interface-dms-builder";
import { Project, type SourceFile } from "ts-morph";

export function ownedLogoName(
  slot: string,
  mode: string,
  bytes: Buffer,
): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  return `${slot}-${mode}-${hash}.png`;
}

export const PNG_LOGO = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
]);
export const OTHER_PNG = Buffer.concat([PNG_LOGO, Buffer.from([1])]);
export const SVG_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>';

export interface LogoProject {
  designDirectory: string;
  publicDirectory: string;
  writeDesign: (relative: string, content: string | Buffer) => void;
  writePublic: (relative: string, content: string | Buffer) => void;
  linkOutOfDesign: (relative: string, content: string | Buffer) => void;
  linkOutOfPublic: (relative: string, content: string | Buffer) => void;
  remove: () => void;
}

function writeFile(file: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function linkOutside(
  root: string,
  link: string,
  content: string | Buffer,
): void {
  const outside = path.join(root, "outside", path.basename(link));
  writeFile(outside, content);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(outside, link);
}

export function createLogoProject(): LogoProject {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dms-design-logos-"));
  const designDirectory = path.join(root, "design");
  const publicDirectory = path.join(root, "frontend-vue", "public");
  return {
    designDirectory,
    publicDirectory,
    writeDesign: (relative, content) =>
      writeFile(path.join(designDirectory, relative), content),
    writePublic: (relative, content) =>
      writeFile(path.join(publicDirectory, relative), content),
    linkOutOfDesign: (relative, content) =>
      linkOutside(root, path.join(designDirectory, relative), content),
    linkOutOfPublic: (relative, content) =>
      linkOutside(root, path.join(publicDirectory, relative), content),
    remove: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

export function upload(
  slot: LogoUpload["slot"],
  mode: LogoUpload["mode"],
  content: string | Buffer,
  contentType: string,
): LogoUpload {
  return {
    slot,
    mode,
    contentType,
    base64Content: Buffer.from(content).toString("base64"),
  };
}

export function appConfig(source: string): SourceFile {
  return new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { noLib: true },
  }).createSourceFile("/layer/app/app.config.ts", source);
}
