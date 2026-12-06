import type { ActionType } from "@antelopejs/interface-dms-automation";
import { ACTIONS } from "./actions";
import { getAutomationInterface } from "./automation-interface";
import { AutomationRegistrationLifecycle } from "./registration-lifecycle";
import {
  connectAutomationEventSources,
  disconnectAutomationEventSources,
} from "./sources";
import { TRIGGERS } from "./triggers";

export * from "./events";

type AutomationInterface =
  typeof import("@antelopejs/interface-dms-automation");

let registeredActions: ActionType[] = [];
const automationLifecycle = new AutomationRegistrationLifecycle();

/**
 * Declares the DMS automation node types when the optional automation
 * interface package is installed, with the actions higher tiers define.
 */
export async function registerAutomationNodes(
  extraActions: readonly ActionType[] = [],
): Promise<void> {
  const automationInterface = await getAutomationInterface();
  if (!automationInterface || !automationLifecycle.beginRegistration()) return;

  registeredActions = [...ACTIONS, ...extraActions];
  try {
    connectAutomationEventSources();
    for (const trigger of TRIGGERS) {
      automationInterface.RegisterTriggerType(trigger);
    }
    for (const action of registeredActions) {
      automationInterface.RegisterActionType(action);
    }
  } catch (error) {
    automationLifecycle.cleanup(() =>
      cleanupAutomationNodes(automationInterface),
    );
    throw error;
  }
}

export async function unregisterAutomationNodes(): Promise<void> {
  const automationInterface = await getAutomationInterface();
  if (!automationInterface || !automationLifecycle.isCleanupPending) return;

  const errors = automationLifecycle.cleanup(() =>
    cleanupAutomationNodes(automationInterface),
  );
  if (errors.length > 0) {
    throw new AggregateError(
      errors,
      "Failed to unregister DMS automation nodes",
    );
  }
}

function cleanupAutomationNodes(
  automationInterface: AutomationInterface,
): unknown[] {
  const errors: unknown[] = [];
  for (const trigger of TRIGGERS) {
    try {
      automationInterface.UnregisterTriggerType(trigger.id);
    } catch (error) {
      errors.push(error);
    }
  }
  for (const action of registeredActions) {
    try {
      automationInterface.UnregisterActionType(action.id);
    } catch (error) {
      errors.push(error);
    }
  }
  try {
    disconnectAutomationEventSources();
  } catch (error) {
    errors.push(error);
  }
  return errors;
}
export * from "./action-support";
export * from "./actions";
export * from "./i18n";
export * from "./loop-guard";
export * from "./member-events";
export * from "./origin";
export * from "./registration-lifecycle";
export * from "./send-notification";
export * from "./sources";
export * from "./tenant-deletion";
export * from "./tenants";
export * from "./triggers";
export * from "./users";
