// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import PasswordRules from "../layers/dms-ui/app/components/check-list/PasswordRules.vue";

const IconStub = defineComponent({
  props: { name: String },
  setup: (props) => () => h("i", { "data-icon": props.name }),
});

let app: App | undefined;
let host: HTMLDivElement;

async function mount(password: string, met: boolean) {
  vi.stubGlobal("usePasswordStrength", () => ({
    strength: ref([
      { text: "At least 8 characters", met },
      { text: "At least one number", met },
    ]),
    score: ref(met ? 2 : 0),
    color: ref(met ? "success" : "error"),
  }));
  app = createApp({ render: () => h(PasswordRules, { password }) });
  app.component("UIcon", IconStub);
  app.config.globalProperties.$t = (key: string) => key;
  app.mount(host);
  await nextTick();
}

const icons = () =>
  [...host.querySelectorAll("li i")].map((icon) =>
    icon.getAttribute("data-icon"),
  );

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

it("marks a met rule with a tick (fails when a met rule loses its marker, which reads as an empty slot beside the text)", async () => {
  await mount("Str0ng-enough", true);
  expect(icons()).toEqual(["i-ph-check-circle", "i-ph-check-circle"]);
});

it("marks the rules with empty circles before anything is typed", async () => {
  await mount("", false);
  expect(icons()).toEqual(["i-ph-circle", "i-ph-circle"]);
});
