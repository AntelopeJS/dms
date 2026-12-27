// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { useWatch } from "../layers/dms-core/app/composables/watch/useWatch";
import { FormEvents } from "../layers/dms-ui/app/composables/form/types/events";
import { deferred } from "./helpers/block-save-harness";
import { host, t } from "./helpers/form-runtime";
import {
  openForm,
  settle,
  submitForm,
  textField,
  typeIn,
} from "./helpers/live-form";

async function startSave() {
  vi.stubGlobal("useWatch", useWatch);
  const answer = deferred<{ success: boolean }>();
  const { saves } = await openForm(
    {
      kind: "create",
      fields: [textField("name")],
      watchActions: [
        {
          component: "filters",
          event: FormEvents.FIELD_CHANGE,
          functionId: "SetFieldValue",
        },
      ],
      schema: { type: "object", properties: { name: { type: "string" } } },
    },
    () => answer.promise,
  );
  await typeIn("name", "Grace");
  await submitForm();
  return { answer, saves };
}

const showsSaving = () => host.textContent?.includes(t("dms.save_bar.saving"));

describe("a form whose save is running", () => {
  it("sends one request for two submits, and another once the save ended (fails when the second submit goes, or the form never submits again)", async () => {
    const { answer, saves } = await startSave();
    await submitForm();
    expect(saves()).toEqual([{ name: "Grace" }]);

    answer.resolve({ success: true });
    await settle();
    await submitForm();
    expect(saves()).toHaveLength(2);
  });

  it("stays saving when one of its watches runs meanwhile (fails when a watch event makes Save ready again)", async () => {
    const { answer } = await startSave();
    window.dispatchEvent(
      new CustomEvent(FormEvents.FIELD_CHANGE, {
        detail: { component: "filters", data: {} },
      }),
    );
    await settle();
    expect(showsSaving()).toBe(true);

    answer.resolve({ success: true });
    await settle();
    expect(showsSaving()).toBe(false);
  });
});
