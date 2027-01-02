import { ImplementInterface } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { Events } from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { WriteObservers } from "@antelopejs/interface-database";
import { RegisterSchema } from "@antelopejs/interface-database-decorators";
import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import { forgetWrittenMembers } from "@antelopejs/interface-dms/db/internal/shared-member";
import {
  forgetWrittenAccess,
  keepAccessFor,
} from "@antelopejs/interface-dms/internal/kept-access";
import {
  announceSetupToken,
  grantAiReadToExistingRoles,
  settleObservedWrites,
} from "./db";

import {
  closeAllSessions,
  configureRealtime,
  type RealtimeConfig,
  stopRealtime,
} from "./realtime";
import "./implementations/dms-auth/email-templates";
import "./pages";
import { WORKSPACE_OWNER_SETTINGS_GRANT } from "./mcp/workspace-settings";
import "./routes";
import {
  Hook,
  SettleHook,
  UnsettleHook,
} from "@antelopejs/interface-dms/hooks";
import { AddFrontendModule } from "@antelopejs/interface-dms/page";
import { RegisterPermissionsResolver } from "@antelopejs/interface-dms/permissions-resolver";
import type { ScheduledTask } from "node-cron";
import {
  connectTenantProvisioningSource,
  disconnectTenantProvisioningSource,
  observeTenantDeletion,
  registerAutomationNodes,
  unregisterAutomationNodes,
} from "./automation";
import { getAutomationInterface } from "./automation/automation-interface";
import { startBuilder } from "./builder";
import {
  applyAiConfig,
  applyConfig,
  assertAuditConfig,
  type Config,
  getAuthConfig,
  getConfig,
  getFrontendConfig,
  getHtmlRenderConfig,
  isBuilderEnabled,
  isDocsPreviewEnabled,
  isStudioDrawing,
  isStudioOnStaging,
  recordProjectPath,
} from "./config";
import {
  CLEANUP_USER_INVITES_CRON_NAME,
  logCronFailure,
  registerDmsCrons,
  runCleanupUserInvites,
  runSweepStaleExports,
  setCronsStopping,
  SWEEP_STALE_EXPORTS_CRON_NAME,
} from "./crons";
import { startModuleUpdateWatcher, stopModuleUpdateWatcher } from "./dev";
import {
  readRowsBeforeOptedInWrites,
  recordObservedWrite,
} from "./implementations/dms/audit-observer";
import {
  eraseFormerMembers,
  registerInviteExtensionCleanup,
  registerAuditTrailErasure,
  registerMemberErasure,
  registerAuditTrailExport,
  registerTenantDeletedCleanup,
  registerWorkspaceNotifications,
  startUserErasures,
} from "./hooks";
import {
  cancelScheduledBroadcast,
  closeDevReloadStreams,
  initDevReload,
  initFrontendBootstrapSecret,
  registerDevReloadRoute,
} from "./store/frontend";
import { assertPermissionGuardsResolve } from "./implementations/dms/guards";
import { publishDevBootstrapCredential } from "./implementations/dms/services";
import {
  cancelMissingCategoryCheck,
  cancelPendingMenuNotifications,
} from "./implementations/dms/page";
import {
  cancelPendingExtensionReport,
  startPendingExtensionReport,
  stopPendingExtensionReport,
} from "./page-extensions";
import { accountDeletionSteps } from "./pages/account";
import { MEMBER_ACTIONS } from "./pages/members";
import { registerDocsPreviewPage } from "./pages/public/preview";
import { deriveOAuthRelaySecret } from "./routes/oauth";
import { frontendModule } from "./frontend-module";
import {
  assertCurrencyCode,
  assertProductionSecrets,
  resolveClientBaseUrl,
} from "./config/startup-config";
import { allowClientOrigin } from "./config/client-origin-cors";
import {
  ensureDefaultTenantExists,
  holdExportScratch,
  holdLifecycleAdmissions,
  provisionDefaultTenant,
  registerExistingTenantInstances,
} from "./utils";

export * from "./config";

let cronTasks: ScheduledTask[] = [];
let staleExportsSweep: Promise<void> = Promise.resolve();
let stopReadingRowsBeforeWrites: () => void = () => undefined;
let defaultTenantProvisioning: Promise<void> | undefined;
let provisioningWait = new AbortController();
let stopUserErasures: (() => void) | undefined;
let formerMembersErasure: Promise<void> | undefined;
let formerMembersSearch = new AbortController();
let stopHoldingAdmissions: () => Promise<void> = () => Promise.resolve();
let releaseExportScratch: () => Promise<void> = () => Promise.resolve();

let globalRealtimeConfig: RealtimeConfig | undefined;
let mcp: typeof import("./mcp") | undefined;
let mockup: typeof import("./mockup") | undefined;
let stagingStudio: typeof import("./mockup/staging") | undefined;

export async function construct(config: Config): Promise<void> {
  const { dev, env, projectPath } = await GetRuntimeInfo();
  recordProjectPath(projectPath);

  assertCurrencyCode(config.currency);
  assertAuditConfig(config);
  applyAiConfig(config.ai, dev);
  applyConfig({
    ...config,
    clientBaseUrl: resolveClientBaseUrl(config.clientBaseUrl, dev),
  });
  if (!dev) assertProductionSecrets();
  globalRealtimeConfig = config.realtime;

  await setupFrontendBootstrap(dev);
  initDevReload(dev);

  registerTenantDeletedCleanup(observeTenantDeletion);
  registerAuditTrailExport();
  registerAuditTrailErasure();
  registerMemberErasure();
  registerInviteExtensionCleanup();
  registerWorkspaceNotifications();

  await implementInterfaces();
  RegisterPermissionsResolver(WORKSPACE_OWNER_SETTINGS_GRANT);
  await startBuilder(dev, env);
  await registerDmsFrontend(dev);

  if (isDocsPreviewEnabled(dev)) {
    registerDocsPreviewPage();
  }
  if (dev) {
    registerDevReloadRoute();
    mockup = await import("./mockup");
    mockup.startMockupEngine(
      undefined,
      isBuilderEnabled(dev) ? mockup.BUILDER_PAGES : undefined,
    );
    await (
      await import("./mcp")
    ).startMockupExport(mockup.defaultMockupsDir(), {
      draws: true,
      staging: isStudioDrawing(dev),
    });
  } else if (isStudioOnStaging(dev)) {
    stagingStudio = await import("./mockup/staging");
    stagingStudio.startStagingStudio();
  }

  mcp = await import("./mcp");
  await mcp.startMcp(dev);
}

async function setupFrontendBootstrap(dev: boolean): Promise<void> {
  initFrontendBootstrapSecret(dev);

  if (dev) {
    await publishDevBootstrapCredential();
    return;
  }

  if (!getFrontendConfig().bootstrapSecret?.trim()) {
    Logging.Warn(
      "[DMS] frontend.bootstrapSecret is not configured, so GET /dms/frontend and POST /dms/frontend/ready " +
        "are open to anyone who can reach this backend. Configure frontend.bootstrapSecret and set the same " +
        "value as DMS_BOOTSTRAP_SECRET on the frontend server.",
    );
  }
}

async function implementInterfaces(): Promise<void> {
  void ImplementInterface(
    await import("@antelopejs/interface-dms/ai"),
    await import("./implementations/dms/ai"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/html-render"),
    await import("./implementations/dms-html-render"),
  );

  void ImplementInterface(
    await import("@antelopejs/interface-dms/page"),
    await import("./implementations/dms/page"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/permissions"),
    await import("./implementations/dms/permissions"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/quick-actions"),
    await import("./implementations/dms/quick-actions"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/layout-banners"),
    await import("./implementations/dms/layout-banners"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/invite-extensions"),
    await import("./implementations/dms/invite-extensions"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/permissions-resolver"),
    await import("./implementations/dms/permissions-resolver"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/tenant-access"),
    await import("./implementations/dms/tenant-access"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/connection-access"),
    await import("./implementations/dms/connection-access"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/utils/saas-mode"),
    await import("./implementations/dms/saas-mode"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/attachments"),
    await import("./implementations/dms/attachments"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/realtime"),
    await import("./implementations/dms/realtime"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/uploads"),
    await import("./implementations/dms/uploads"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/guards"),
    await import("./implementations/dms/guards"),
  );

  void ImplementInterface(
    await import("@antelopejs/interface-dms/base/table-view"),
    await import("./implementations/dms-base/table-view"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/base/table-view/internal/distinct-values"),
    await import("./implementations/dms-base/distinct-values"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/base/data-types/internal/phone-number"),
    await import("./implementations/dms-base/phone-number"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/base/export-jobs"),
    await import("./implementations/dms-base/export-jobs"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/base/tenant-export-archive"),
    await import("./implementations/dms-base/tenant-export-archive"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/base/internal/composition-definitions"),
    await import("./implementations/dms-base/composition"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/client-base-url"),
    await import("./implementations/dms/client-base-url"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/api-base-url"),
    await import("./implementations/dms/api-base-url"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/audit-trail"),
    await import("./implementations/dms/audit-trail"),
  );
  void ImplementInterface(
    await import("@antelopejs/interface-dms/client-ip"),
    await import("./implementations/dms/client-ip"),
  );

  void ImplementInterface(
    await import("@antelopejs/interface-dms/auth"),
    await import("./implementations/dms-auth"),
  );

  void ImplementInterface(
    await import("@antelopejs/interface-dms/notifications"),
    await import("./implementations/dms-notifications"),
  );
}

/**
 * The registration `frontendModule` computes from the configuration, its
 * private options filled with the backend's secrets.
 */
async function registerDmsFrontend(dev: boolean): Promise<void> {
  const registration = frontendModule(getConfig(), { dev });
  if (!registration) return;
  await AddFrontendModule({
    ...registration,
    privateOptions: {
      htmlRender: {
        serviceSecret: getHtmlRenderConfig().serviceSecret ?? null,
      },
      oauth: {
        relaySecret: deriveOAuthRelaySecret(),
      },
    },
  });
}

/**
 * Drops the debounced notifications the registries schedule. Taking a page down
 * arms one, so the module's teardown has to run first or it re-arms behind us.
 */
function cancelDeferredNotifications(): void {
  cancelPendingMenuNotifications();
  cancelMissingCategoryCheck();
  cancelScheduledBroadcast();
  cancelPendingExtensionReport();
}

export function destroy(): void {
  mcp?.stopMcp();
  cancelDeferredNotifications();
  closeDevReloadStreams();
  mockup?.endMockupEngine();
  stagingStudio?.endStagingStudio();
}

function onModulesStarted(): void {
  connectTenantProvisioningSource();
  stopUserErasures ??= startUserErasures(accountDeletionSteps);
  if (!formerMembersErasure) {
    formerMembersSearch = new AbortController();
    formerMembersErasure = eraseFormerMembers(formerMembersSearch.signal).catch(
      (error: unknown) => {
        Logging.Error(
          "[DMS] could not look for the members deleted before:",
          error,
        );
      },
    );
  }
  if (defaultTenantProvisioning) return;
  provisioningWait = new AbortController();
  defaultTenantProvisioning = provisionDefaultTenant(
    provisioningWait.signal,
  ).finally(() => {
    defaultTenantProvisioning = undefined;
  });
}

export async function start(): Promise<void> {
  setCronsStopping(false);
  assertPermissionGuardsResolve();
  await allowClientOrigin();
  await configureRealtime(globalRealtimeConfig);
  await RegisterSchema(CORE_SCHEMA_NAME);
  await RegisterSchema(TENANT_SCHEMA_NAME);
  stopHoldingAdmissions = await holdLifecycleAdmissions();
  await ensureDefaultTenantExists();
  await announceSetupToken((await GetRuntimeInfo()).dev);
  await registerExistingTenantInstances();
  await grantAiReadToExistingRoles();
  await SettleHook(Hook.DATABASE_INITIALIZED);

  await getAutomationInterface();
  stopReadingRowsBeforeWrites = readRowsBeforeOptedInWrites();
  WriteObservers.register(recordObservedWrite);
  WriteObservers.register(forgetWrittenMembers);
  WriteObservers.register(forgetWrittenAccess);
  keepAccessFor(getAuthConfig().keepsAccessFor ?? 0);
  staleExportsSweep = runAsCron(
    SWEEP_STALE_EXPORTS_CRON_NAME,
    runSweepStaleExports,
  ).catch((error: unknown) => {
    logCronFailure(`Cron '${SWEEP_STALE_EXPORTS_CRON_NAME}' failed:`, error);
  });
  releaseExportScratch = holdExportScratch();
  cronTasks = registerDmsCrons();

  void runAsCron(CLEANUP_USER_INVITES_CRON_NAME, runCleanupUserInvites).catch(
    (error: unknown) => {
      logCronFailure(`Cron '${CLEANUP_USER_INVITES_CRON_NAME}' failed:`, error);
    },
  );
  await registerAutomationNodes(MEMBER_ACTIONS);
  await startModuleUpdateWatcher();
  startPendingExtensionReport();
  Events.ModulesStarted.register(onModulesStarted);
}

/**
 * Ends the streams browsers keep open, which the HTTP server would otherwise
 * wait for until its grace period runs out. The core calls it on every stop,
 * while the server refuses new connections, so none opens again.
 */
export async function drain(): Promise<void> {
  closeDevReloadStreams();
  mockup?.endMockupStreams();
  await closeAllSessions();
}

export async function stop(): Promise<void> {
  setCronsStopping(true);
  Events.ModulesStarted.unregister(onModulesStarted);
  stopUserErasures?.();
  stopUserErasures = undefined;
  WriteObservers.unregister(recordObservedWrite);
  WriteObservers.unregister(forgetWrittenMembers);
  WriteObservers.unregister(forgetWrittenAccess);
  keepAccessFor(0);
  stopReadingRowsBeforeWrites();
  await settleObservedWrites();
  formerMembersSearch.abort();
  await formerMembersErasure;
  formerMembersErasure = undefined;
  provisioningWait.abort();
  await defaultTenantProvisioning;
  await staleExportsSweep;
  await releaseExportScratch();
  await stopHoldingAdmissions();
  UnsettleHook(Hook.DATABASE_INITIALIZED);
  stopPendingExtensionReport();
  await stopModuleUpdateWatcher();
  await unregisterAutomationNodes();
  disconnectTenantProvisioningSource();
  try {
    const teardowns = await Promise.allSettled(
      cronTasks.map(async (task) => task.destroy()),
    );
    for (const teardown of teardowns) {
      if (teardown.status === "rejected") {
        Logging.Error("A cron task failed to stop", teardown.reason);
      }
    }
  } finally {
    cronTasks = [];
    await stopRealtime();
    cancelDeferredNotifications();
    closeDevReloadStreams();
    mockup?.stopMockupEngine();
    await (await import("./mcp")).stopMockupExport();
  }
}
