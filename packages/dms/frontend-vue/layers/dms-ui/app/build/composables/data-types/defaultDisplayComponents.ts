import { defineAsyncComponent } from "vue";
import { publicComponent } from "../../registry/publicComponent";

export const FilePreview = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsFilePreview")),
);

export const ImagePreview = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsImagePreview")),
);

export const CascaderPath = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsCascaderPath")),
);

export const RepeaterTable = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsRepeaterTable")),
);

export const DisplayRichText = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsDisplayRichText")),
);

export const DisplayPassword = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsDisplayPassword")),
);

export const DisplayFile = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsDisplayFile")),
);

export const DisplayImage = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsDisplayImage")),
);

export const DisplayColor = defineAsyncComponent(() =>
  Promise.resolve(publicComponent("DmsDisplayColor")),
);
