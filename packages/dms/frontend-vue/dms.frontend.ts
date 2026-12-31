import type { Component } from "vue";
import {
  pascalCase,
  registerComponents,
  sortedEntries,
  type VueLoader,
  type VueModule,
} from "./layer-components";
import {
  type DmsFrontendModule,
  useDmsRuntimeConfig,
} from "#dms/frontend-module";
import StudioAppWrapper from "./layers/dms-layout/app/entries/components/layout/StudioAppWrapper";
import { lazyPlugin } from "./lazy-plugin";
import { lazyComponent } from "./lazy-component";
import authMiddleware from "./layers/dms-auth/app/middleware/auth";
import permissionsPreloadPlugin from "./layers/dms-auth/app/plugins/permissions-preload";
import asyncDataScopePlugin from "./layers/dms-core/app/plugins/async-data-scope";
import homepageRedirectMiddleware from "./layers/dms-layout/app/middleware/homepage-redirect.global";
import moduleRoutingMiddleware from "./layers/dms-layout/app/middleware/module-routing.global";
import pageLeaveGuardMiddleware from "./layers/dms-layout/app/middleware/page-leave-guard.global";
import accessibilityPlugin from "./layers/dms-layout/app/plugins/accessibility";
import colorModePlugin from "./layers/dms-layout/app/plugins/color-mode";
import faviconPlugin from "./layers/dms-layout/app/plugins/favicon";
import interfaceScalePlugin from "./layers/dms-layout/app/plugins/interface-scale";
import regionalPreferencesPlugin from "./layers/dms-layout/app/plugins/regional-preferences";
import seoPlugin from "./layers/dms-layout/app/plugins/seo";
import registeredSidebarWidgetsPlugin from "./layers/dms-layout/app/plugins/registered-sidebar-widgets";
import sidePanelHostPlugin from "./layers/dms-layout/app/plugins/side-panel-host";
import livePauseSourcePlugin from "./layers/dms-ui/app/plugins/live-pause-source";
import onboardingMiddleware from "./layers/dms-onboarding/app/middleware/onboarding.global";
import onboardingPreloadPlugin from "./layers/dms-onboarding/app/plugins/onboarding-preload";
import closingLayersPlugin from "./layers/dms-ui/app/plugins/closing-layers.client";
import kbdPlatformPlugin from "./layers/dms-ui/app/plugins/kbd-platform";
import registerPlugin from "./layers/dms-ui/app/plugins/register";
import shortcutsPlugin from "./layers/dms-ui/app/plugins/shortcuts";
import tableViewDisplaysPlugin from "./layers/dms-ui/app/plugins/table-view-displays";
import "./layers/dms-layout/app/assets/css/main.css";
import type {} from "./layers/dms-core/app/entries/shared/types/runtime-config";
import type {} from "./layers/dms-core/app/entries/shared/types/app-config";

const customPages = import.meta.glob<VueModule>(
  "./layers/**/app/custom-pages/**/*.vue",
);
const dynamicPages = import.meta.glob<VueModule>(
  "./layers/**/app/pages/**/*.vue",
);
const layouts = import.meta.glob<VueModule>(
  "./layers/**/app/custom-layouts/**/*.vue",
);
const errorPages = import.meta.glob<VueModule>("./layers/**/app/error.vue");

function entryName(path: string, directory: string): string {
  return path
    .replace(new RegExp(`^.*\\/${directory}\\/`), "")
    .replace(/\.vue$/, "");
}

function registerEntries(
  entries: Record<string, VueLoader>,
  directory: string,
  register: (name: string, component: Component, preload?: VueLoader) => void,
): void {
  sortedEntries(entries).forEach(([path, loader]) => {
    register(entryName(path, directory), lazyComponent(loader), loader);
  });
}

function registerCustomPages(
  sdk: Parameters<DmsFrontendModule["setup"]>[0],
): void {
  sortedEntries(customPages).forEach(([path, loader]) => {
    const name = entryName(path, "custom-pages").replace(/\/index$/, "");
    const component = lazyComponent(loader);
    sdk.registerPage(name, component, loader);
    sdk.registerComponent(pascalCase(name), component);
  });
}

function registerDeferredPlugins(
  sdk: Parameters<DmsFrontendModule["setup"]>[0],
): void {
  sdk.registerPlugin(
    (context) => {
      context.hook("app:mounted", async () => {
        const { installDeferredPlugins } = await import("./deferred-plugins");
        await installDeferredPlugins(context);
      });
    },
    { clientOnly: true },
  );
}

function registerPlugins(sdk: Parameters<DmsFrontendModule["setup"]>[0]): void {
  const clientOnly = { clientOnly: true };
  if (import.meta.env.DEV) {
    sdk.registerPlugin(
      lazyPlugin(
        () => import("./layers/dms-layout/app/plugins/dms-dev-reload.client"),
      ),
      clientOnly,
    );

    sdk.registerPlugin(
      lazyPlugin(() => import("./layers/dms-core/app/plugins/dev-error-log")),
      { ...clientOnly, enforce: "pre" },
    );

    sdk.registerPlugin(
      lazyPlugin(
        () => import("./layers/dms-layout/app/entries/mockups/created-toast"),
      ),
      clientOnly,
    );
    sdk.registerPlugin(
      lazyPlugin(
        () => import("./layers/dms-layout/app/plugins/mockup-store-installer"),
      ),
    );
    sdk.registerPlugin(
      lazyPlugin(
        () => import("./layers/dms-layout/app/plugins/studio-toaster"),
      ),
      clientOnly,
    );
    sdk.registerComponent(
      "MockupCards",
      lazyComponent(
        () => import("./layers/dms-ui/app/entries/mockups/MockupCards"),
      ),
    );
    sdk.registerComponent(
      "MockupNew",
      lazyComponent(
        () => import("./layers/dms-ui/app/entries/mockups/MockupNew"),
      ),
    );
  }

  if (import.meta.env.SSR) {
    sdk.registerPlugin(
      lazyPlugin(
        () =>
          import("./layers/dms-layout/app/plugins/permission-preview-prepaint"),
      ),
    );
    sdk.registerPlugin(
      lazyPlugin(() => import("./layers/dms-layout/app/plugins/font-preload")),
    );
    sdk.registerPlugin(
      lazyPlugin(() => import("./layers/dms-core/app/plugins/error-texts")),
    );
  }

  sdk.registerPlugin(
    lazyPlugin(
      () => import("./layers/dms-layout/app/entries/mockups/header-action"),
    ),
    clientOnly,
  );
  sdk.registerComponent(
    "MockupStagingList",
    lazyComponent(
      () => import("./layers/dms-ui/app/entries/mockups/MockupStagingList"),
    ),
  );
  sdk.registerComponent(
    "MockupStagingViewer",
    lazyComponent(
      () => import("./layers/dms-ui/app/entries/mockups/MockupStagingViewer"),
    ),
  );

  sdk.registerPlugin(asyncDataScopePlugin, { enforce: "pre" });

  sdk.registerPlugin(onboardingPreloadPlugin);
  sdk.registerPlugin(permissionsPreloadPlugin);
  sdk.registerPlugin(colorModePlugin);
  sdk.registerPlugin(interfaceScalePlugin);
  sdk.registerPlugin(accessibilityPlugin);
  sdk.registerPlugin(regionalPreferencesPlugin);
  sdk.registerPlugin(seoPlugin);
  sdk.registerPlugin(registeredSidebarWidgetsPlugin);
  sdk.registerPlugin(faviconPlugin);
  sdk.registerPlugin(sidePanelHostPlugin);

  sdk.registerAppWrapper(StudioAppWrapper);

  sdk.registerPlugin(livePauseSourcePlugin, clientOnly);

  sdk.registerPlugin(closingLayersPlugin, clientOnly);
  sdk.registerPlugin(registerPlugin);
  sdk.registerPlugin(shortcutsPlugin);
  sdk.registerPlugin(kbdPlatformPlugin);
  sdk.registerPlugin(tableViewDisplaysPlugin);
  registerDeferredPlugins(sdk);
}

function registerMiddleware(
  sdk: Parameters<DmsFrontendModule["setup"]>[0],
): void {
  const global = { global: true };
  sdk.registerMiddleware("auth", authMiddleware);
  sdk.registerMiddleware(
    "homepage-redirect",
    homepageRedirectMiddleware,
    global,
  );
  sdk.registerMiddleware("module-routing", moduleRoutingMiddleware, global);
  sdk.registerMiddleware("page-leave-guard", pageLeaveGuardMiddleware, global);
  sdk.registerMiddleware("onboarding", onboardingMiddleware, global);
  if (import.meta.env.DEV) {
    sdk.registerMiddleware(
      "studio-return",
      async (to, from) => {
        const middleware =
          await import("./layers/dms-layout/app/middleware/studio-return.global");
        return middleware.default(to, from);
      },
      global,
    );
  }
}

const frontendModule: DmsFrontendModule = {
  componentPrefix: "Dms",

  setup(sdk) {
    const runtimeDms = useDmsRuntimeConfig().public.dms;
    if (runtimeDms && typeof window !== "undefined")
      runtimeDms.baseURL = window.location.origin;
    registerPlugins(sdk);
    registerMiddleware(sdk);
    registerComponents(sdk);
    registerCustomPages(sdk);
    registerEntries(dynamicPages, "pages", (name, component, preload) =>
      sdk.registerDynamicPage(name, component, preload),
    );
    registerEntries(layouts, "custom-layouts", (name, component, preload) =>
      sdk.registerLayout(name, component, preload),
    );
    sortedEntries(errorPages).forEach(([, loader]) => {
      sdk.registerErrorPage(lazyComponent(loader), loader);
    });
    sdk.provide("dmsPublicConfig", sdk.options.public);
  },
};

export default frontendModule;
