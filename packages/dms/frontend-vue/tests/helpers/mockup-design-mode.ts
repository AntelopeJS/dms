import type { Component } from "vue";
import { fakeDesign } from "./mockup-design-backend";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";
import { settle } from "./mockup-waits";

/** Drives the Design system mode of the viewer mounted in `host`: finds its elements, opens the mode, types a colour into a colour field. */
export function designModeDriver(host: () => HTMLElement) {
  const find = (selector: string) =>
    host().querySelector<HTMLElement>(selector);
  const findAll = (selector: string) => [
    ...host().querySelectorAll<HTMLElement>(selector),
  ];

  async function openDesign(): Promise<void> {
    find(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )?.click();
    await settle();
  }

  function colorField(scope: string): HTMLInputElement {
    const field = find(`${scope} input[data-dms-design-color-hex]`);
    if (!(field instanceof HTMLInputElement))
      throw new Error(`no colour field in ${scope}`);
    return field;
  }

  async function typeColor(scope: string, text: string): Promise<void> {
    const field = colorField(scope);
    field.value = text;
    field.dispatchEvent(new Event("input"));
    await settle();
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    await settle();
  }

  return { find, findAll, settle, openDesign, colorField, typeColor };
}

/** Mounts the viewer on a default platform design system, optionally opening Design system mode. */
export async function mountOnDefaultSystem(
  components: Record<string, Component> = {},
  options: { openDesign?: boolean } = {},
): Promise<{ runtime: MockupRuntime; viewer: MountedViewer }> {
  const design = fakeDesign();
  design.systems = [{ name: "default", platform: true, seq: 1 }];
  const runtime = stubMockupRuntime({ design });
  const viewer = await mountViewer(components);
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  if (options.openDesign ?? true) {
    await designModeDriver(() => viewer.host).openDesign();
  }
  return { runtime, viewer };
}
