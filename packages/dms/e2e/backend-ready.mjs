import { resolutionFolders } from "./launch.mjs";
import { defaultTenantProvisioned } from "./mongo.mjs";
import { waitForBackend } from "./waits.mjs";

/**
 * Waits until a backend of the run answers and has provisioned its `default`
 * tenant in the run's MongoDB.
 *
 * @param {import("./run-state.mjs").RunState} state The run
 * @param {import("./run-state.mjs").BackendRecord} backend The backend
 * @returns {Promise<void>} Resolves once it is ready
 * @throws When it exits first, or is not ready in time, naming its log
 */
export function backendReady(state, backend) {
  return waitForBackend(backend, () =>
    defaultTenantProvisioned(
      state.mongoUrl,
      backend.database,
      resolutionFolders(state),
    ),
  );
}
