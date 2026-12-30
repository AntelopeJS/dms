import { defineComponent, h, type App } from "vue";
import { engine, type ApiAnswer } from "./api-data-runtime";
import { stubBlockRuntime } from "./block-runtime";
import { Passthrough } from "./passthrough";

const Row = defineComponent({
  props: { formattedValue: { type: null } },
  setup: (props) => () => h("span", props.formattedValue),
});

const CARD_SLOT_COMPONENTS = [
  "DmsCardPanel",
  "DmsClientOnly",
  "UIcon",
  "USkeleton",
  "DmsTrendBadge",
  "DmsSparklineChart",
  "UBadge",
];

/** Registers the shared pass-through card wrappers and top-list row stub. */
export function registerCardSlots(app: App): void {
  for (const name of CARD_SLOT_COMPONENTS) app.component(name, Passthrough);
  app.component("DmsTopListRow", Row);
}

export async function chartRuntime(app: App, response: ApiAnswer = null) {
  await stubBlockRuntime(async () => response);
  engine.provideDmsFrontendRuntime(
    app,
    engine.createDmsFrontendRuntime(undefined, {}, true),
  );
}
