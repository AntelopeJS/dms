import type { DesignDocument, DesignScheme } from "./designSystem";
import {
  type DesignChange,
  type DesignPatch,
  type DesignUpload,
  documentPatch,
  patchOf,
} from "./designSystemEdits";
import { ownLogo } from "./designSystemView";

async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

/** A file as design_update takes it for the logo of `mode`. */
export async function logoUpload(
  file: Blob,
  mode: DesignScheme,
): Promise<DesignUpload> {
  return {
    slot: "default",
    mode,
    contentType: file.type,
    base64Content: await base64Of(file),
  };
}

/**
 * What gives the logo back as it is before `change`: its files, read where
 * the dashboard serves them, since the builder deletes a file no slot uses.
 * Removing the light logo removes the dark one with it.
 */
export async function logoBefore(
  change: DesignChange,
  document: DesignDocument | undefined,
  logoUrl: (scheme: DesignScheme) => string | undefined,
): Promise<DesignPatch | undefined> {
  if (change.kind !== "logo") return undefined;
  const modes: DesignScheme[] =
    change.mode === "light" && change.upload === null
      ? ["light", "dark"]
      : [change.mode];
  const uploads: DesignUpload[] = [];
  for (const mode of modes) {
    const url = ownLogo(document, mode) ? logoUrl(mode) : undefined;
    if (url) {
      uploads.push(await logoUpload(await (await fetch(url)).blob(), mode));
    }
  }
  return uploads.length > 0
    ? { uploads }
    : patchOf({ kind: "logo", mode: change.mode, upload: null });
}

/** The patch that takes a write back from `after` to `before`, the logo by its files when the write changed it. */
export function inverseOf(
  after: DesignDocument,
  before: DesignDocument,
  logo: DesignPatch | undefined,
): DesignPatch {
  const inverse = documentPatch(after, before);
  if (!logo) return inverse;
  const theme = {
    ...Object.fromEntries(
      Object.entries(inverse.theme ?? {}).filter(([key]) => key !== "brand"),
    ),
    ...logo.theme,
  };
  return {
    ...inverse,
    theme: Object.keys(theme).length > 0 ? theme : undefined,
    uploads: logo.uploads,
  };
}
