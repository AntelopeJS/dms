import { GetMetadata } from "@antelopejs/interface-core";
import {
  Category,
  internal as pageInternal,
  PageController,
  PageMetadata,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import {
  internal as tenantAccess,
  RegisterTenantAccessGate,
} from "@antelopejs/interface-dms/tenant-access";
import { expect } from "chai";
import { onModulesChanged } from "../../../store";

/** How many times the mockups were told to read their modules again while `action` ran. */
async function signals(action: () => void | Promise<void>): Promise<number> {
  let count = 0;
  const stop = onModulesChanged(() => {
    count += 1;
  });
  try {
    await action();
  } finally {
    stop();
  }
  return count;
}

describe("[unit] a change of what modules register tells the mockups to read their modules again", () => {
  it("signals when a tenant access gate comes and when it goes (fails when a gate registers silently, so a mockup keeps drawing the app single-tenant)", async () => {
    const gate = {
      id: "mrc-gate",
      order: 0,
      gate: () => ({ allowed: true as const }),
    };

    expect(await signals(() => RegisterTenantAccessGate(gate))).to.be.above(0);
    expect(
      await signals(() =>
        tenantAccess.RegisterTenantAccessGate.unregister(gate),
      ),
    ).to.be.above(0);
  });

  it("signals when a page extension comes and when it goes (fails when an extension registers silently, so its module's state keeps the old list)", async () => {
    const extension = {
      extensionName: "MrcExtension",
      targetFullId: "settings.workspace.members",
      components: [],
    };

    expect(
      await signals(() =>
        pageInternal.RegisterPageExtension.register(extension),
      ),
    ).to.be.above(0);
    expect(
      await signals(() =>
        pageInternal.RegisterPageExtension.unregister(extension),
      ),
    ).to.be.above(0);
  });

  it("signals when a hidden category or a hidden page comes and goes, as a visible one does (fails when a hidden entry registers silently, though a module's settings state would list it or drop it)", async () => {
    let visible: ReturnType<typeof Category> | undefined;
    let hidden: ReturnType<typeof Category> | undefined;
    const shown = await signals(() => {
      visible = Category("mrc-visible", {
        displayName: "Visible",
        category: workspaceSettingsCategory,
      });
    });
    const concealed = await signals(() => {
      hidden = Category("mrc-hidden", {
        displayName: "Hidden",
        category: workspaceSettingsCategory,
        hidden: true,
      });
    });
    const page = PageController("mrc-hidden-page", {
      displayName: "Hidden page",
      category: workspaceSettingsCategory,
      hidden: true,
    });
    const metadata = GetMetadata(page, PageMetadata);
    const pageIn = await signals(() => metadata.Register());
    const pageOut = await signals(() => metadata.Dispose());
    const gone = await signals(() => {
      if (visible) pageInternal.RegisterCategory.unregister(visible);
      if (hidden) pageInternal.RegisterCategory.unregister(hidden);
    });

    expect(shown).to.be.above(0);
    expect(concealed).to.be.above(0);
    expect(pageIn).to.be.above(0);
    expect(pageOut).to.be.above(0);
    expect(gone).to.be.above(1);
  });
});
