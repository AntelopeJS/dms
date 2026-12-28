/** Stable rich-text, time and file data types. @packageDocumentation */
import {
  GetFileMetadata,
  type UploadConstraints,
} from "@antelopejs/interface-file-storage";
import { z } from "zod";
import { GetAttachmentValidationMetadata } from "../../../attachments";
import { FormComponents } from "../../form-schema";
import { DataType, RegisterDataType } from "../core";
import { DefaultDataCompareTypes } from "../compare-types";
import { RichTextTypeOptions, StringTimeTypeOptions } from "./options";
import type { ImageValue } from "../../../types";

/**
 * The `rich_text` data type: formatted text, held as HTML. It has no compare
 * mode, so a column of this type cannot be filtered.
 *
 * @docsApi
 */
@RegisterDataType("rich_text")
export class RichTextType extends DataType {
  constructor(public readonly options: RichTextTypeOptions = {}) {
    super([], undefined, options);
  }

  protected defaultInputComponent() {
    return FormComponents.RichText({
      placeholder: this.options.placeholder,
    });
  }

  getValidation() {
    return z.string();
  }
}

/**
 * The `string_time` data type: a duration typed as text ("1:30", "1h30") and
 * held as a number of milliseconds. It filters with `is` (the default),
 * `is_not`, `greater_than`, `greater_than_or_equal_to`, `less_than`,
 * `less_than_or_equal_to`, `is_empty` and `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("string_time")
export class StringTimeType extends DataType {
  constructor(public readonly options: StringTimeTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.GreaterThan,
        DefaultDataCompareTypes.GreaterThanOrEqualTo,
        DefaultDataCompareTypes.LessThan,
        DefaultDataCompareTypes.LessThanOrEqualTo,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Is,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.InputTime({
      placeholder: this.options.placeholder,
      min: this.options.min,
      max: this.options.max,
    });
  }

  getValidation() {
    let schema = z.number();

    if (this.options.min !== undefined) {
      schema = schema.min(this.options.min);
    }

    if (this.options.max !== undefined) {
      schema = schema.max(this.options.max);
    }

    return schema;
  }
}

/** The most files one value of a multiple file or image field holds, unless its type says so with `max`. */
const DEFAULT_MAX_FILES = 100;

export interface FileTypeOptions extends Record<string, unknown> {
  /** Several files can be uploaded, and the value is the list of their keys. */
  multiple?: boolean;
  /** The most files a `multiple` field takes. 100 when left out. */
  max?: number;
  /**
   * What a file must respect. The DMS checks it as the file is uploaded, and
   * again on the stored file when the value is saved.
   */
  constraints?: UploadConstraints;
  /** Folder of the storage the uploads go to. */
  path?: string;
  /** Name of the file storage to use. The default storage without it. */
  storage?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
  /**
   * Identity of the field the uploads belong to, `<location>#<column>` for a
   * table column. A table view sets it on its columns, replacing any value.
   * Without one the DMS refuses the upload.
   */
  attachmentField?: string;
  /**
   * Who can read the uploads by their link: `public`, anyone; `private`, a
   * link that expires. Defaults to `private`.
   */
  visibility?: "private" | "public";
}

function matchMimetype(actual: string, pattern: string): boolean {
  if (pattern === actual) return true;
  if (pattern.endsWith("/*")) {
    const prefix = pattern.slice(0, -1);
    return actual.startsWith(prefix);
  }
  return false;
}

const MISSING_FILE_ERROR_PATTERN = /not\s?found|nosuchkey/i;

/**
 * The schema of a stored file's key. A missing file is a validation failure
 * (the submitted key does not point at a real upload); any other metadata
 * error (storage outage, auth) keeps propagating so it surfaces as a server
 * error, not as a bogus "invalid input" on the field.
 */
function createFileValidationSchema(
  constraints?: UploadConstraints,
  storage?: string,
  attachmentField?: string,
) {
  return z.string().refine(
    async (resourceKey) => {
      if (!constraints && !attachmentField) return true;
      if (!resourceKey) return true;

      const getMetadata = attachmentField
        ? GetAttachmentValidationMetadata
        : GetFileMetadata;
      const metadata = await getMetadata(resourceKey, storage).catch(
        (error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error);
          if (MISSING_FILE_ERROR_PATTERN.test(message)) return null;
          throw error;
        },
      );
      if (metadata === null) {
        return attachmentField !== undefined;
      }
      if (!metadata) {
        return false;
      }

      if (constraints?.maxSize && metadata.size > constraints.maxSize) {
        return false;
      }

      if (constraints?.allowedMimetypes?.length) {
        const isAllowed = constraints.allowedMimetypes.some((pattern) =>
          matchMimetype(metadata.mimetype, pattern),
        );
        if (!isAllowed) return false;
      }

      return true;
    },
    { message: "File does not meet constraints" },
  );
}

/**
 * The `file` data type. The value is the key of the stored file, a list of them
 * with `multiple`. It has no compare mode, so a column of this type cannot be
 * filtered.
 *
 * A table view deletes a file from its storage once the record that named it no
 * longer does, or is deleted, even when another record names the same key. When
 * the storage cannot be reached, saving fails with a server error and does not
 * report the value as invalid.
 *
 * @docsApi
 */
@RegisterDataType("file")
export class FileType extends DataType {
  constructor(public readonly options: FileTypeOptions = {}) {
    super([], undefined, options);
  }

  protected defaultInputComponent() {
    return FormComponents.File({
      multiple: this.options.multiple,
      constraints: this.options.constraints,
      path: this.options.path,
      storage: this.options.storage,
      attachmentField: this.options.attachmentField,
      visibility: this.options.visibility,
    });
  }

  getValidation() {
    const fileSchema = z.lazy(() =>
      createFileValidationSchema(
        this.options.constraints,
        this.options.storage,
        this.options.attachmentField,
      ),
    );

    if (this.options.multiple) {
      return z.array(fileSchema).max(this.options.max ?? DEFAULT_MAX_FILES);
    }

    return fileSchema;
  }
}

export type { ImageValue };

export interface ImageTypeOptions extends Record<string, unknown> {
  /** Several images can be uploaded, and the value is the list of them. */
  multiple?: boolean;
  /** The most images a `multiple` field takes, 100 when left out. A longer list is refused. */
  max?: number;
  /**
   * What a file must respect. The DMS checks it as the file is uploaded, and
   * again on the stored file when the value is saved. Any image is accepted
   * without `allowedMimetypes`.
   */
  constraints?: UploadConstraints;
  /** Folder of the storage the uploads go to. */
  path?: string;
  /** Name of the file storage to use. The default storage without it. */
  storage?: string;
  /**
   * Shrinks an image in the browser before it is uploaded.
   * `constraints.maxSize` then applies to the shrunk file.
   */
  resize?: FormComponents.ImageResizeOptions;
  /**
   * Identity of the field the uploads belong to, `<location>#<column>` for a
   * table column. A table view sets it on its columns, replacing any value.
   * Without one the DMS refuses the upload.
   */
  attachmentField?: string;
  /**
   * Who can read the uploads by their link: `public`, anyone; `private`, a
   * link that expires. Defaults to `private`.
   */
  visibility?: "private" | "public";
}

const DEFAULT_IMAGE_MIMETYPES = ["image/*"];

function resolveImageConstraints(
  constraints?: UploadConstraints,
): UploadConstraints {
  return {
    ...constraints,
    allowedMimetypes: constraints?.allowedMimetypes?.length
      ? constraints.allowedMimetypes
      : DEFAULT_IMAGE_MIMETYPES,
  };
}

function createImageValueSchema(
  constraints: UploadConstraints,
  storage?: string,
  attachmentField?: string,
) {
  return z.object({
    key: createFileValidationSchema(constraints, storage, attachmentField),
    alt: z.string().optional(),
    principal: z.boolean().optional(),
  });
}

function hasAtMostOnePrincipal(images: ImageValue[]): boolean {
  return images.filter((image) => image.principal).length <= 1;
}

/**
 * The `image` data type. The value is an {@link ImageValue}, a list of them with
 * `multiple`, of which at most one is `principal`. It has no compare mode, so a
 * column of this type cannot be filtered.
 *
 * A table view deletes a file from its storage once the record that named it no
 * longer does, or is deleted, even when another record names the same key. When
 * the storage cannot be reached, saving fails with a server error and does not
 * report the value as invalid.
 *
 * @docsApi
 */
@RegisterDataType("image")
export class ImageType extends DataType {
  constructor(public readonly options: ImageTypeOptions = {}) {
    super([], undefined, options);
  }

  protected defaultInputComponent() {
    return FormComponents.Image({
      multiple: this.options.multiple,
      max: this.options.max,
      constraints: resolveImageConstraints(this.options.constraints),
      path: this.options.path,
      storage: this.options.storage,
      resize: this.options.resize,
      attachmentField: this.options.attachmentField,
      visibility: this.options.visibility,
    });
  }

  getValidation() {
    const imageSchema = z.lazy(() =>
      createImageValueSchema(
        resolveImageConstraints(this.options.constraints),
        this.options.storage,
        this.options.attachmentField,
      ),
    );

    if (!this.options.multiple) {
      return imageSchema;
    }

    return z
      .array(imageSchema)
      .max(this.options.max ?? DEFAULT_MAX_FILES)
      .refine(hasAtMostOnePrincipal, {
        message: "Only one image can be marked as principal",
      });
  }
}
