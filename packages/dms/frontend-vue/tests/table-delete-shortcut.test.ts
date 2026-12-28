// @vitest-environment jsdom
/**
 * The Delete key acts on the hovered row as the row's own menu does: a row the
 * delete rule refuses is left alone.
 *
 * @packageDocumentation
 */
import { beforeEach, expect, it, vi } from "vitest";
import { defineShortcuts } from "@nuxt/ui/runtime/composables/defineShortcuts.js";
import { mount, press, useInlineEditTable } from "./helpers/inline-edit-table";
import { defined } from "./helpers/defined";

const asked = vi.fn<() => void>();

useInlineEditTable();

beforeEach(() => {
  asked.mockClear();
  vi.stubGlobal("defineShortcuts", defineShortcuts);
  vi.stubGlobal("useOverlay", () => ({
    create: () => ({ open: async () => asked(), close: () => {} }),
  }));
});

async function deleteHovered(host: HTMLElement, rowId: string) {
  defined(host.querySelector(`tr[data-row-id="${rowId}"]`)).dispatchEvent(
    new MouseEvent("mouseenter"),
  );
  await press(document.body, "Delete");
}

it("asks to delete a row the rule accepts, never one it refuses (fails when the key reads only whether delete is on)", async () => {
  const host = await mount({
    rowActions: { delete: { rule: { field: "locked", equals: false } } },
  });
  await deleteHovered(host, "p3");
  expect(asked).not.toHaveBeenCalled();
  await deleteHovered(host, "p1");
  expect(asked).toHaveBeenCalledOnce();
});
