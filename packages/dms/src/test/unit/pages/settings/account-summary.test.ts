import { expect } from "chai";
import { roleItem } from "../../../../pages/account";

const TEXTS = "$page.settings.overview";

describe("[unit] settings overview — the account card's role row", () => {
  it('names the roles held, as the profile and the device approval do (fails when a member with the Admin role reads "Member")', () => {
    expect(
      roleItem({
        roles: ["Admin"],
        workspaceOwner: false,
        platformOwner: false,
      }),
    ).to.deep.equal({
      id: "role",
      label: `${TEXTS}.role`,
      type: "status",
      value: "Admin",
      tone: "neutral",
    });
  });

  it("lists several roles under a plural label", () => {
    const item = roleItem({
      roles: ["Admin", "Finance"],
      workspaceOwner: false,
      platformOwner: false,
    });
    expect(item.label).to.equal(`${TEXTS}.roles`);
    expect(item.value).to.equal("Admin, Finance");
  });

  it("says Member for a member without a role", () => {
    const item = roleItem({
      roles: [],
      workspaceOwner: false,
      platformOwner: false,
    });
    expect(item.label).to.equal(`${TEXTS}.role`);
    expect(item.value).to.equal(`${TEXTS}.member`);
    expect(item.tone).to.equal("neutral");
  });

  it("says Owner for a workspace or platform owner, whatever their roles", () => {
    for (const access of [
      { roles: ["Admin"], workspaceOwner: true, platformOwner: false },
      { roles: [], workspaceOwner: false, platformOwner: true },
      {
        roles: ["Admin", "Finance"],
        workspaceOwner: true,
        platformOwner: false,
      },
    ]) {
      const item = roleItem(access);
      expect(item.label).to.equal(`${TEXTS}.role`);
      expect(item.value).to.equal(`${TEXTS}.owner`);
      expect(item.tone).to.equal("primary");
    }
  });
});
