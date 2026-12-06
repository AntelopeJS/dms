import type { ProcedureOrigin } from "@antelopejs/interface-dms-automation";

const AUTOMATION_INTERFACE_PACKAGE = "@antelopejs/interface-dms-automation";

/** The module of the optional automation interface package. */
export type AutomationInterface =
  typeof import("@antelopejs/interface-dms-automation");

interface ModuleLoadError extends Error {
  code?: string;
}

let automationInterfacePromise:
  | Promise<AutomationInterface | undefined>
  | undefined;
let loadedAutomationInterface: AutomationInterface | undefined;

function isMissingAutomationInterface(error: ModuleLoadError): boolean {
  const firstLine = error.message.split("\n", 1)[0] ?? "";
  return (
    ["MODULE_NOT_FOUND", "ERR_MODULE_NOT_FOUND"].includes(error.code ?? "") &&
    (firstLine === `Cannot find module '${AUTOMATION_INTERFACE_PACKAGE}'` ||
      firstLine.startsWith(
        `Cannot find package '${AUTOMATION_INTERFACE_PACKAGE}' imported from `,
      ))
  );
}

async function loadAutomationInterface(): Promise<
  AutomationInterface | undefined
> {
  try {
    loadedAutomationInterface =
      await import("@antelopejs/interface-dms-automation");
    return loadedAutomationInterface;
  } catch (error) {
    if (error instanceof Error && isMissingAutomationInterface(error))
      return undefined;
    throw error;
  }
}

/**
 * The optional automation interface package, loaded once, or `undefined` when
 * the project does not install it.
 */
export function getAutomationInterface(): Promise<
  AutomationInterface | undefined
> {
  automationInterfacePromise ??= loadAutomationInterface();
  return automationInterfacePromise;
}

/**
 * The run whose step executes in the caller's async chain, read
 * synchronously: `undefined` outside a step, while the interface is not
 * loaded yet, and when the package is not installed.
 */
export function currentProcedureOrigin(): ProcedureOrigin | undefined {
  return loadedAutomationInterface?.GetProcedureOrigin();
}
