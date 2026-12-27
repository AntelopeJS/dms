import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  RoleModel,
  TenantMemberModel,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";

const MEMBERS = pageRoutePath("/settings/workspace/members");
const INVITES = pageRoutePath("/settings/workspace/invites");
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const EMAIL = "edited-invite@test.local";
const HOUR_MS = 3_600_000;
/** One round may run the two requests one after the other. */
const ROUNDS = 5;

describe("[integration] two edits of a membership at once", () => {
  let owner: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
  });

  it("keeps the roles and the ownership two admins set (fails when one writes back the row it read)", async () => {
    const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: "Taken away",
      permissions: [],
    });
    const members = GetModel(TenantMemberModel, DEFAULT_TENANT_ID);
    for (let round = 0; round < ROUNDS; round += 1) {
      const { userId } = await registerUser({ roles_ids: [role] });
      const { _id: id } = defined(await members.getByUser(userId));

      const answers = await Promise.all([
        owner.put(
          "/api/tables/members/edit",
          { roleIds: [] },
          { params: { id } },
        ),
        owner.post(`${MEMBERS}/${id}/owner`, { isTenantOwner: true }),
      ]);

      for (const { status, data } of answers)
        expect(status, JSON.stringify(data)).to.be.oneOf([
          HTTP_OK,
          HTTP_NO_CONTENT,
        ]);
      const stored = defined(await members.get(id));
      expect(stored.roleIds).to.deep.equal([]);
      expect(stored.isTenantOwner).to.equal(true);
    }
  });

  it("keeps an edit of an invitation whose link is copied (fails when the new link carries the invitation as read before)", async () => {
    const invites = GetModel(UserInviteModel, DEFAULT_TENANT_ID);
    for (let round = 0; round < ROUNDS; round += 1) {
      const [id] = await invites.insert({
        email: EMAIL,
        roles_ids: [],
        language: "en",
        token: `token-${round}`,
        asTenantOwner: true,
        expiresAt: new Date(Date.now() + HOUR_MS),
      });

      const [edited] = await Promise.all([
        owner.put(
          "/api/tables/admin-invites/edit",
          { asTenantOwner: false },
          { params: { id } },
        ),
        owner.post(`${INVITES}/${id}/link`),
      ]);

      const current = defined(await invites.getByEmail(EMAIL));
      if (edited.status === HTTP_OK)
        expect(current.asTenantOwner).to.equal(false);
      await invites.delete(current._id);
    }
  });
});
