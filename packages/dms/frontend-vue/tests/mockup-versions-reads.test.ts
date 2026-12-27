// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { shallowRef } from "vue";
import { useMockupVersions } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupVersions";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { fetchClient } from "./fixtures/fetchClient";
import { flush, mockupState } from "./helpers/mockup-runtime";

const entry = (seq: number) => ({
  seq,
  by: "you",
  comments: 0,
  summary: `Version ${seq}`,
  at: `2026-12-0${seq}T10:00:00.000Z`,
});

/** A mockup's history over a backend that answers each request with `answer`. */
function openHistory(answer: (url: string) => Promise<object>) {
  const live = shallowRef<MockupState | undefined>(mockupState());
  const history = useMockupVersions({
    name: "demo",
    authFetch: fetchClient(vi.fn(answer)),
    live,
    onRestored: () => undefined,
    onRestoreFailed: () => undefined,
    onDeleted: () => undefined,
    onDeleteFailed: () => undefined,
  });
  history.toggle();
  return { live, history };
}

it("keeps the newest list of versions when an older read answers after it (fails when the last answer wins whatever its age)", async () => {
  const answers: ((list: { versions: object[] }) => void)[] = [];
  const { live, history } = openHistory(
    () => new Promise((resolve) => answers.push(resolve)),
  );
  live.value = mockupState({ revision: 2 });
  await flush();

  answers[1]?.({ versions: [entry(2), entry(1)] });
  await vi.waitFor(() => expect(history.versions.value).toHaveLength(2));
  answers[0]?.({ versions: [entry(1)] });
  await new Promise((resolve) => setTimeout(resolve));

  expect(history.versions.value.map(({ seq }) => seq)).toEqual([2, 1]);
  expect(history.isLoading.value).toBe(false);
});

it("takes the failure message away once a version is previewed (fails when a failed preview's message outlives the preview that worked)", async () => {
  let isOffline = true;
  const { history } = openHistory(async (url) => {
    if (url.endsWith("/history")) return { versions: [entry(2), entry(1)] };
    if (isOffline) throw new Error("offline");
    return { ...entry(1), state: mockupState(), annotations: [] };
  });
  await history.preview(1);
  expect(history.hasFailed.value).toBe(true);

  isOffline = false;
  await history.preview(1);

  expect(history.previewing.value?.seq).toBe(1);
  expect(history.hasFailed.value).toBe(false);
});
