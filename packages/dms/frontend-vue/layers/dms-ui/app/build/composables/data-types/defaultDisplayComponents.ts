import { defineAsyncComponent, type Component } from "vue";
import { publicComponent } from "../../registry/publicComponent";

const lazy = (load: () => Component) =>
  defineAsyncComponent(() => Promise.resolve(load()));

export const FilePreview = lazy(() => publicComponent("DmsFilePreview"));
export const ImagePreview = lazy(() => publicComponent("DmsImagePreview"));
export const CascaderPath = lazy(() => publicComponent("DmsCascaderPath"));
export const RepeaterTable = lazy(() => publicComponent("DmsRepeaterTable"));
export const DisplayRichText = lazy(() =>
  publicComponent("DmsDisplayRichText"),
);
export const DisplayPassword = lazy(() =>
  publicComponent("DmsDisplayPassword"),
);
export const DisplayFile = lazy(() => publicComponent("DmsDisplayFile"));
export const DisplayImage = lazy(() => publicComponent("DmsDisplayImage"));
export const DisplayColor = lazy(() => publicComponent("DmsDisplayColor"));
