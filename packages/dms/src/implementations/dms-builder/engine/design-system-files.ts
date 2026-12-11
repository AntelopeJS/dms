import type {
  DesignDocument,
  FileChange,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import type { DesignPreview } from "./design-outputs";

/** What the files of a design system compile to over the DMS default, nothing written, and their document when the builder reads their layout. */
export interface CompiledSystemFiles {
  preview: DesignPreview;
  document?: DesignDocument;
}

/**
 * Every file the builder owns in the design system folder `directory`, by
 * relative path. The engine loads on the first call, as `previewDesign` loads
 * it, so a start that never reads a design system never loads it.
 */
export async function systemFiles(
  directory: string,
): Promise<Map<string, Buffer>> {
  const { builderFiles } = await import("./design-draft-files");
  return builderFiles(directory);
}

/**
 * What `files`, a design system's files by relative path, compile to over the
 * DMS default as if they stood in `directory`, in memory: `invalid_config`
 * when they do not compile.
 */
export async function compileSystemFiles(
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): Promise<OpResult<CompiledSystemFiles>> {
  const [layout, outputs] = await Promise.all([
    import("./design-layout"),
    import("./design-outputs"),
  ]);
  const texts = new Map(
    layout.LAYOUT_FILES.flatMap((file) => {
      const bytes = files.get(file);
      return bytes === undefined
        ? []
        : [[file, bytes.toString("utf8")] as const];
    }),
  );
  const preview = outputs.previewTexts(texts);
  if (!preview.ok) return preview;
  const read = layout.readDocument({
    directory,
    texts,
    refused: undefined,
    version: layout.designVersion(texts),
  });
  return {
    ok: true,
    data: {
      preview: preview.data,
      ...(read.kind === "document" && { document: read.document }),
    },
    changes: [],
  };
}

/**
 * Writes the design system folder `directory` to hold exactly `files` among
 * the files the builder owns, in one batch, removes the folders that leaves
 * empty, and answers what changed.
 */
export async function mirrorSystemFiles(
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): Promise<FileChange[]> {
  const [draftFiles, batch] = await Promise.all([
    import("./design-draft-files"),
    import("./file-batch"),
  ]);
  const staged = new batch.FileBatch();
  draftFiles.stageMirror(staged, directory, files);
  const changes = staged.flush();
  draftFiles.removeEmptyFolders(directory);
  return changes;
}

/** Each file of `files` under `brand/` as a `data:` URL of its image type, by its relative path. */
export async function logoDataUrls(
  files: ReadonlyMap<string, Buffer>,
): Promise<Record<string, string>> {
  const { logoContentType } = await import("./design-logo-files");
  return Object.fromEntries(
    [...files]
      .filter(([file]) => file.startsWith("brand/"))
      .map(([file, bytes]) => [
        file,
        `data:${logoContentType(file) ?? "application/octet-stream"};base64,${bytes.toString("base64")}`,
      ]),
  );
}
