// @vitest-environment jsdom
import { createApp, defineComponent, shallowRef, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMockupSpec } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { fetchClient } from "./fixtures/fetchClient";
import { mockupState } from "./helpers/mockup-runtime";
import { FakeSpecFile } from "./helpers/mockup-spec-file";

let app: App | undefined;
let file: FakeSpecFile;
const state = shallowRef<MockupState>();

function mountEditor(): void {
  app = createApp(
    defineComponent({
      setup() {
        useMockupSpec({
          name: "demo",
          authFetch: fetchClient(file.fetch),
          state,
          onNotice: () => undefined,
        });
        return () => null;
      },
    }),
  );
  app.mount(document.createElement("div"));
}

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

const reads = () => file.fetch.mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
  file = new FakeSpecFile();
  state.value = undefined;
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.useRealTimers();
});

describe("the spec an editor reads while a mockup is only viewed", () => {
  it("reads spec.json once when it opens, and not again for the first state the stream sends (fails when the first state of the session reads the whole file a second time)", async () => {
    mountEditor();
    await settle();
    state.value = mockupState({ revision: 1 });
    await settle();

    expect(reads()).toBe(1);
  });

  it("reads it again for each later change of the mockup, an outside change landing in the editor (fails when only the first state is checked)", async () => {
    mountEditor();
    await settle();
    state.value = mockupState({ revision: 1 });
    await settle();

    state.value = mockupState({ revision: 2 });
    await settle();
    state.value = mockupState({ revision: 3 });
    await settle();

    expect(reads()).toBe(3);
  });

  it("reads it again at the first state when the read at open failed (fails when a failed first read is never retried)", async () => {
    file.readFailures = 1;
    mountEditor();
    await settle();
    state.value = mockupState({ revision: 1 });
    await settle();

    expect(reads()).toBe(2);
  });
});
