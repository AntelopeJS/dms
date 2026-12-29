import type { DesignSystem } from "../composables/block-preview/useDesignSystem";
import type { DesignDocument, DesignScheme } from "./designSystem";
import {
  type DesignChange,
  type DesignLogoSlot,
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

/** A file as design_update takes it for the logo of `slot` in `mode`. */
export async function logoUpload(
  file: Blob,
  slot: DesignLogoSlot,
  mode: DesignScheme,
): Promise<DesignUpload> {
  return {
    slot,
    mode,
    contentType: file.type,
    base64Content: await base64Of(file),
  };
}

/** The change that sets the logo of `slot` in `mode` to `file`, or removes it with none. */
export async function logoChange(
  slot: DesignLogoSlot,
  mode: DesignScheme,
  file: Blob | null,
): Promise<DesignChange> {
  return {
    kind: "logo",
    slot,
    mode,
    upload: file && (await logoUpload(file, slot, mode)),
  };
}

/** Encodes `file` (or clears the slot when `null`) and applies the logo change through `design`. */
export async function applyLogo(
  design: Pick<DesignSystem, "apply">,
  slot: DesignLogoSlot,
  mode: DesignScheme,
  file: Blob | null,
): Promise<void> {
  await design.apply(await logoChange(slot, mode, file));
}

/**
 * What gives the logo of the change's slot back as it is before `change`:
 * its files, read where the dashboard serves them, since the builder
 * deletes a file no slot uses. Removing a slot's light logo removes its
 * dark one with it.
 */
export async function logoBefore(
  change: DesignChange,
  document: DesignDocument | undefined,
  logoUrl: (slot: DesignLogoSlot, scheme: DesignScheme) => string | undefined,
): Promise<DesignPatch | undefined> {
  if (change.kind !== "logo") return undefined;
  const { slot } = change;
  const modes: DesignScheme[] =
    change.mode === "light" && change.upload === null
      ? ["light", "dark"]
      : [change.mode];
  const uploads: DesignUpload[] = [];
  for (const mode of modes) {
    const url = ownLogo(document, slot, mode) ? logoUrl(slot, mode) : undefined;
    if (url) {
      uploads.push(
        await logoUpload(await (await fetch(url)).blob(), slot, mode),
      );
    }
  }
  return uploads.length > 0
    ? { uploads }
    : patchOf({ kind: "logo", slot, mode: change.mode, upload: null });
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
