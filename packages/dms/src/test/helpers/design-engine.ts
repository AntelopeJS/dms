import { GetDesign, UpdateDesign } from "../../implementations/dms-builder";
import { projectCodeUsages } from "../../implementations/dms-builder/engine/code-usages";
import { exportDesign } from "../../implementations/dms-builder/engine/design-export";
import { designFingerprint } from "../../implementations/dms-builder/engine/design-fingerprint";
import {
  previewDesign,
  previewDocument,
} from "../../implementations/dms-builder/engine/design-preview";
import { resolveProjectPath } from "../../config";
import {
  BUILDER_SYSTEMS,
  type DesignOperations,
  designHistoryOperations,
} from "../../mockup";

/** The design routes' operations on the builder engine itself, without the interface in between. */
export const ENGINE_DESIGN: DesignOperations = {
  get: GetDesign,
  update: UpdateDesign,
  preview: previewDesign,
  usages: projectCodeUsages,
  compile: previewDocument,
  export: exportDesign,
  fingerprint: async (mockup) => designFingerprint(mockup),
  history: designHistoryOperations(resolveProjectPath),
  systems: BUILDER_SYSTEMS,
};
