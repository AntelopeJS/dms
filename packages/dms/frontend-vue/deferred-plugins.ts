import type { DmsAppContext, DmsPluginSetup } from "#dms/frontend-module";
import dmsMenuSyncPlugin from "./layers/dms-layout/app/plugins/dms-menu-sync.client";
import dmsMcpNavigatePlugin from "./layers/dms-layout/app/plugins/dms-mcp-navigate.client";
import commandPaletteNavigationPlugin from "./layers/dms-layout/app/plugins/command-palette-navigation.client";
import commandPalettePersonalPagesPlugin from "./layers/dms-layout/app/plugins/command-palette-personal-pages.client";
import commandPaletteQuickActionsPlugin from "./layers/dms-layout/app/plugins/command-palette-quick-actions.client";
import commandPaletteSessionPlugin from "./layers/dms-layout/app/plugins/command-palette-session.client";
import notificationStreamPlugin from "./layers/dms-layout/app/plugins/notification-stream.client";
import permissionPreviewPlugin from "./layers/dms-layout/app/plugins/permission-preview.client";
import profileSyncPlugin from "./layers/dms-layout/app/plugins/profile-sync.client";
import timeZoneCookiePlugin from "./layers/dms-layout/app/plugins/time-zone-cookie.client";
import studioHeaderActionPlugin from "./layers/dms-layout/app/entries/mockups/header-action";

const deferredPlugins: DmsPluginSetup[] = [
  dmsMenuSyncPlugin,
  dmsMcpNavigatePlugin,
  commandPaletteNavigationPlugin,
  commandPalettePersonalPagesPlugin,
  commandPaletteQuickActionsPlugin,
  commandPaletteSessionPlugin,
  notificationStreamPlugin,
  permissionPreviewPlugin,
  profileSyncPlugin,
  timeZoneCookiePlugin,
  studioHeaderActionPlugin,
];

export async function installDeferredPlugins(
  context: DmsAppContext,
): Promise<void> {
  for (const plugin of deferredPlugins) {
    await context.runWithContext(() => plugin(context));
  }
}
