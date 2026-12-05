import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  TenantMemberModel,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { INVITE_USER_ACTION_ID } from "../../automation";
import { runAction } from "../helpers/automation-nodes";
import {
  insertUser,
  seedMemberTenants,
  stepFailure,
} from "../helpers/member-action-fixtures";

const MISTYPED_TENANT = "nowhere";

describe("[integration] automation action dms.invite-user, tenant check", () => {
  beforeEach(seedMemberTenants);

  for (const dryRun of [false, true]) {
    it(`fails the step for an unknown tenant and writes nothing, ${dryRun ? "in a test run" : "in a real run"}`, async () => {
      const joiner = await insertUser("joiner@test.local");
      for (const email of ["joiner@test.local", "newcomer@test.local"]) {
        expect(
          await stepFailure(
            runAction(
              INVITE_USER_ACTION_ID,
              { email, tenantId: MISTYPED_TENANT, sendEmail: false },
              { dryRun },
            ),
          ),
        ).to.contain(`unknown tenant "${MISTYPED_TENANT}"`);
      }
      expect(
        await GetModel(TenantMemberModel, MISTYPED_TENANT).getByUser(joiner),
      ).to.equal(undefined);
      expect(
        await GetModel(UserInviteModel, MISTYPED_TENANT).table.count().run(),
      ).to.equal(0);
    });
  }
});
