// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  onBeforeUnmount,
  reactive,
  shallowRef,
} from "vue";

vi.stubGlobal("shallowRef", shallowRef);
const { useLeaveGuard, PAGE_GUARD_PREFIX } =
  await import("../layers/dms-core/app/composables/leave-guard");
const { usePageLeaveGuard } =
  await import("../layers/dms-layout/app/composables/page/usePageLeaveGuard");

afterEach(() => vi.unstubAllGlobals());

it("stops asking for a page once it is left, though the route moves before the page unmounts", async () => {
  const route = reactive({ path: "/upload" });
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("onBeforeUnmount", onBeforeUnmount);
  vi.stubGlobal("PAGE_GUARD_PREFIX", PAGE_GUARD_PREFIX);
  vi.stubGlobal("useLeaveGuard", useLeaveGuard);
  vi.stubGlobal("useDmsRoute", () => route);
  const askToLeave = vi.fn(() => false);
  const page = createApp(
    defineComponent({
      setup() {
        usePageLeaveGuard().registerGuard(askToLeave);
        return () => null;
      },
    }),
  );
  page.mount(document.createElement("div"));
  const { executeGuards } = useLeaveGuard();
  expect(await executeGuards(`${PAGE_GUARD_PREFIX}-/upload`)).toBe(false);

  route.path = "/contacts";
  page.unmount();

  expect(await executeGuards(`${PAGE_GUARD_PREFIX}-/upload`)).toBe(true);
  expect(askToLeave).toHaveBeenCalledTimes(1);
});
