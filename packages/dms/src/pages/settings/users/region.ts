import { Get, JSONBody, Post } from "@antelopejs/interface-api";
import { Model } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  accountSettingsCategory,
  PageController,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { writeUser } from "../../../utils";
import { validateFields } from "../../../validation";
import {
  readRegionalPreferences,
  regionFormSchema,
  type RegionFormValues,
  toRegionFormValues,
} from "./regional-preferences";
import { regionPreferencesForm } from "./region-form";

/**
 * The language the dashboard speaks and how it writes dates and times: time
 * zone, first day of the week, clock and date format. Stored on the user, so
 * every device follows them; each one saves as soon as it is picked.
 */
@RegisterPage()
export class RegionSettingsController extends PageController("region", {
  displayName: "$menu.region",
  category: accountSettingsCategory,
  icon: "i-ph-globe-hemisphere-west",
  order: 2,
  description: "$page.settings.description.region",
}) {
  static regionComponent = regionPreferencesForm().meta({
    name: "$menu.region",
    icon: "i-ph-globe-hemisphere-west",
  });

  static formatsComponent = CustomComponent("DmsRegionFormatPreview").meta({
    name: "$page.settings.region.preview_title",
    icon: "i-ph-eye",
  });

  @AuthUserWithPermission(RegionSettingsController)
  declare user: User;

  @Get("/preferences")
  getPreferences(): RegionFormValues {
    return toRegionFormValues(readRegionalPreferences(this.user));
  }

  /** Saves the preferences the body names; returns all of them. */
  @Post("/preferences")
  async updatePreferences(
    @JSONBody() body: unknown,
    @Model(UserModel) userModel: UserModel,
  ): Promise<RegionFormValues> {
    const input = validateFields(body, regionFormSchema);
    await writeUser(userModel, this.user, input);
    return toRegionFormValues(readRegionalPreferences(this.user));
  }
}
