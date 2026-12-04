import { isRef, type Ref } from "vue";
import { isRecord } from "../../layers/dms-ui/app/entries/utils/blockPreview";
import type { MountedViewer } from "./mockup-runtime";

/** The CSS variables the mounted viewer's workbench hands its previews, as a mode component writes them. */
export function previewVariablesOf(viewer: MountedViewer): Ref<unknown> {
  const root = viewer.host.querySelector("[data-dms-mockup-viewer]");
  const instance =
    root && "__vueParentComponent" in root
      ? root.__vueParentComponent
      : undefined;
  const workbench =
    isRecord(instance) && isRecord(instance.setupState)
      ? instance.setupState.workbench
      : undefined;
  const variables = isRecord(workbench)
    ? workbench.previewVariables
    : undefined;
  if (!isRef(variables)) throw new Error("The viewer drew no workbench");
  return variables;
}
