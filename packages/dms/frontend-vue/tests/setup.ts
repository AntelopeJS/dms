import {
  computed,
  effectScope,
  inject,
  isRef,
  markRaw,
  nextTick,
  onBeforeMount,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  onUnmounted,
  provide,
  reactive,
  readonly,
  ref,
  shallowReactive,
  shallowRef,
  toRef,
  toRefs,
  toValue,
  unref,
  useTemplateRef,
  watch,
  watchEffect,
} from "vue";
import { beforeEach, vi } from "vitest";
import { installApiErrorRuntime } from "./helpers/api-error-runtime";
import { resolveDmsComponent } from "../layers/dms-ui/app/composables/resolveDmsComponent";

const identity = (value: string) => value;

const VUE_GLOBALS = {
  computed,
  effectScope,
  inject,
  isRef,
  markRaw,
  nextTick,
  onBeforeMount,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  onUnmounted,
  provide,
  reactive,
  readonly,
  ref,
  shallowReactive,
  shallowRef,
  toRef,
  toRefs,
  toValue,
  unref,
  useTemplateRef,
  watch,
  watchEffect,
};

beforeEach(() => {
  for (const [name, value] of Object.entries(VUE_GLOBALS)) {
    if (!Object.hasOwn(globalThis, name)) vi.stubGlobal(name, value);
  }
  vi.stubGlobal("resolveDmsComponent", resolveDmsComponent);
  vi.stubGlobal("useToast", () => ({
    add: vi.fn(() => ({ id: crypto.randomUUID() })),
    update: vi.fn(),
    remove: vi.fn(),
  }));
  installApiErrorRuntime();
  if (!("useTranslation" in globalThis))
    vi.stubGlobal("useTranslation", () => ({
      processI18n: identity,
      processApiMessage: identity,
    }));
  if (!("useI18n" in globalThis))
    vi.stubGlobal("useI18n", () => ({ t: identity, locale: ref("en") }));
  if (!("useDmsAppConfig" in globalThis))
    vi.stubGlobal("useDmsAppConfig", () => ({}));
  if (!("useDmsRoute" in globalThis))
    vi.stubGlobal("useDmsRoute", () => ({ path: "/" }));
});
