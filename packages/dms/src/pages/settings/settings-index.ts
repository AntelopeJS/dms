import { Context, Get, type RequestContext } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { ActivityFeed } from "@antelopejs/interface-dms/base/activity-feed";
import type { ActivityFeedItem } from "@antelopejs/interface-dms/base/activity-feed";
import { Card } from "@antelopejs/interface-dms/base/card";
import { Grid, GridRow } from "@antelopejs/interface-dms/base/grid";
import {
  KeyValueList,
  type KeyValueListItem,
} from "@antelopejs/interface-dms/base/key-value-list";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { NavCardGrid } from "@antelopejs/interface-dms/base/nav-card-grid";
import {
  accountSettingsCategory,
  pageRoutePath,
  RegisterPage,
  settingsCategory,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { loadOverviewActivity } from "./overview/account-activity";
import {
  type BlockItems,
  loadAccountSummary,
} from "./overview/account-summary";
import { ACCOUNT_ACTIVITY_LIMIT } from "./users/account-activity";
import { extractSessionClaims } from "./users/profile-helpers";

const TEXTS = "$page.settings.overview";
const SETTINGS_PATH = "/settings";
const ACCOUNT_SUMMARY_URL = pageRoutePath(SETTINGS_PATH, "/account-summary");
const ACTIVITY_URL = pageRoutePath(SETTINGS_PATH, "/activity");
const PROFILE_PATH = "/settings/user/profile";

const SUMMARY_COLUMN_WIDTH = "20rem";
/**
 * Entries the activity card shows before its "Show more": about the height
 * of the account card beside it, so neither scrolls nor cuts a row.
 */
const ACTIVITY_VISIBLE_ITEMS = 5;

/**
 * The settings overview: the signed-in user's account and latest activity,
 * then a card per settings page they can open, account then workspace.
 */
@RegisterPage()
export class SettingsIndexPage extends settingsCategory {
  static summary = Grid({ minColumnWidth: SUMMARY_COLUMN_WIDTH })
    .child(
      "row",
      GridRow()
        .child(
          "account",
          Card({
            title: `${TEXTS}.your_account`,
            actions: [
              {
                label: `${TEXTS}.edit_profile`,
                to: PROFILE_PATH,
                icon: "i-ph-arrow-right",
              },
            ],
          }).child(
            "details",
            KeyValueList({ fetchUrl: ACCOUNT_SUMMARY_URL, card: false }),
          ),
        )
        .child(
          "activity",
          ActivityFeed({
            title: `${TEXTS}.activity.title`,
            fetchUrl: ACTIVITY_URL,
            maxItems: ACCOUNT_ACTIVITY_LIMIT,
            visibleItems: ACTIVITY_VISIBLE_ITEMS,
            empty: {
              title: `${TEXTS}.activity.empty_title`,
              description: `${TEXTS}.activity.empty_description`,
            },
          }),
        ),
    )
    .meta({ name: `${TEXTS}.your_account`, icon: "i-ph-user-circle" });

  static accountPages = NavCardGrid({
    title: accountSettingsCategory.displayName,
    description: accountSettingsCategory.description,
    category: accountSettingsCategory,
  }).meta({ name: accountSettingsCategory.displayName, icon: "i-ph-user" });

  static workspacePages = NavCardGrid({
    title: workspaceSettingsCategory.displayName,
    description: workspaceSettingsCategory.description,
    category: workspaceSettingsCategory,
  }).meta({
    name: workspaceSettingsCategory.displayName,
    icon: "i-ph-buildings",
  });

  @AuthUserWithPermission(SettingsIndexPage)
  declare user: User;

  /** The "Your account" card: who the user is here, how sign-in is kept safe. */
  @Get("account-summary")
  getAccountSummary(
    @Context() context: RequestContext,
  ): Promise<BlockItems<KeyValueListItem>> {
    return loadAccountSummary(this.user, getRequestTenantId(context));
  }

  /** The user's latest account events, newest first. */
  @Get("activity")
  getActivity(
    @Context() context: RequestContext,
  ): Promise<BlockItems<ActivityFeedItem>> {
    return loadOverviewActivity(
      this.user,
      getRequestTenantId(context),
      extractSessionClaims(context).sessionId,
    );
  }
}
