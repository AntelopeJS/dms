import type { UploadConstraints } from "@antelopejs/interface-file-storage";
import type { Component } from "../../component";
import type { UploadFieldOptions } from "../../internal/uploads";
import { isNumber, isObject, isString } from "../../utils/internal/type-check";

export {
  isNativeUploadField,
  type UploadFieldNode,
} from "../../internal/uploads";

/** @internal */
export function readUploadConstraints(
  options: UploadFieldOptions,
): UploadConstraints | undefined {
  const raw = options.constraints;
  if (!raw || !isObject(raw)) return undefined;
  const declared: UploadConstraints = raw;
  const constraints: UploadConstraints = {};
  if (isNumber(declared.maxSize)) constraints.maxSize = declared.maxSize;
  if (Array.isArray(declared.allowedMimetypes))
    constraints.allowedMimetypes = declared.allowedMimetypes.filter(
      (mimetype) => isString(mimetype),
    );
  return constraints;
}

/** @internal */
export function resolveWritePermission(
  componentName: string,
  component: Component,
  path: readonly string[],
): string | undefined {
  if (componentName !== "dms-table-view")
    return component.getAction("submit")?.permissionId;
  const match = Object.entries({ new: "add", edit: "edit" }).find(([mode]) =>
    path.includes(mode),
  );
  return (
    (match && component.getAction(match[1])?.permissionId) ??
    "__native_upload_disabled__"
  );
}
