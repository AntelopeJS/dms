// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, settle, openDesign } = designModeDriver(() => viewer.host);

async function pickRadius(choice: string): Promise<void> {
  find(`[data-dms-design-radius="${choice}"]`)?.click();
  await settle();
}

async function undo(): Promise<void> {
  find('[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]')?.click();
  await settle();
}

beforeEach(async () => {
  const design = fakeDesign();
  design.systems = [{ name: "default", platform: true, seq: 1 }];
  runtime = stubMockupRuntime({ design });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the phrases a design write sends", () => {
  it("sends the radius it moves from and to beside the English action (fails when the write sends text only, or the from is not read from the design before the write)", async () => {
    await pickRadius("large");

    expect(runtime.design.writes.at(-1)).toMatchObject({
      action: "Design system mode: Set the corner radius to 8 px",
      phrases: [{ kind: "radius", values: { from: 5, to: 8 } }],
    });
  });

  it("sends the undo phrase first and then the phrases of the write it takes back, and a redo the phrases of the change without the undo (fails when an undo names nothing, or a redo still leads with the undo phrase)", async () => {
    await pickRadius("large");
    await undo();

    const undone = runtime.design.writes.at(-1);
    expect(undone?.action.startsWith("Undo: ")).toBe(true);
    expect(undone).toMatchObject({
      phrases: [
        { kind: "undo" },
        { kind: "radius", values: { from: 5, to: 8 } },
      ],
    });

    find(
      '[data-dms-mockup-mode-view="design"] [data-dms-canvas-redo]',
    )?.click();
    await settle();

    expect(runtime.design.writes.at(-1)?.phrases).toEqual([
      { kind: "radius", values: { from: 5, to: 8 } },
    ]);
  });
});
