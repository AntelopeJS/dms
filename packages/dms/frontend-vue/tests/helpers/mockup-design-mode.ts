import { flush } from "./mockup-runtime";

/** Drives the Design system mode of the viewer mounted in `host`: finds its elements, opens the mode, types a colour into a colour field. */
export function designModeDriver(host: () => HTMLElement) {
  const find = (selector: string) =>
    host().querySelector<HTMLElement>(selector);
  const findAll = (selector: string) => [
    ...host().querySelectorAll<HTMLElement>(selector),
  ];

  async function settle(): Promise<void> {
    for (let round = 0; round < 5; round += 1) await flush();
  }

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
