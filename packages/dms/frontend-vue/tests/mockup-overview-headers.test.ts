// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupModule } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupPage, mockupState } from "./helpers/mockup-runtime";
import { customModule } from "./helpers/mockup-module-fixtures";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";

const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

let viewerRef: Awaited<ReturnType<typeof mountOverviewViewer>>["viewer"];
const { find, openOverview } = overviewDriver(() => viewerRef);

afterEach(() => {
  viewerRef.unmount();
  vi.unstubAllGlobals();
});

async function mountHeaders(): Promise<void> {
  ({ viewer: viewerRef } = await mountOverviewViewer(1, [], { name: "demo" }));
  await viewerRef.publish(
    "state",
    mockupState({
      modules: [FLEET],
      pages: [
        mockupPage({
          id: "vehicles",
          title: "Vehicles",
          place: { kind: "module", module: "fleet" },
        }),
        mockupPage({
          id: "members",
          title: "Members",
          place: {
            kind: "extension",
            target: "settings.workspace.members",
            menu: "settings",
          },
        }),
      ],
    }),
  );
  await openOverview();
}

describe("the Overview's headers", () => {
  it("keeps a module group's title at its natural width, and lets the path and a frame's extended target give way before a frame's title, which still yields its room to the hidden-page marker (fails when a title shrinks to an ellipsis before the secondary text does, or a frame's title never shrinks)", async () => {
    await mountHeaders();

    const groupTitle = find("[data-dms-mockup-overview-section-title]");
    const modulePath = find("[data-dms-mockup-overview-module-root] code");
    const frameTitle = find("[data-dms-mockup-overview-title]");
    const target = find("[data-dms-mockup-overview-target]");

    expect(groupTitle?.classList.contains("shrink-0")).toBe(true);
    expect(modulePath?.classList.contains("truncate")).toBe(true);
    expect(frameTitle?.classList.contains("truncate")).toBe(true);
    expect(frameTitle?.classList.contains("shrink-0")).toBe(false);
    expect(frameTitle?.classList.contains("shrink-[1000]")).toBe(false);
    expect(target?.classList.contains("truncate")).toBe(true);
    expect(target?.classList.contains("shrink-[1000]")).toBe(true);
  });
});
