import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { LifecycleHolderModel } from "@antelopejs/interface-dms/db/internal/lifecycleHolder.model";
import { getProvisioningLeaseConfig } from "../config";

/**
 * Shows the other instances that this one runs, every `renewEveryMs`: the
 * deletion of a workspace retires the admissions of an instance only once it
 * stops showing it for `staleAfterMs`. A renewal that fails is logged.
 *
 * @returns Stops renewing, and resolves once no write is in flight
 */
export async function holdLifecycleAdmissions(): Promise<() => Promise<void>> {
  const { renewEveryMs, staleAfterMs } = getProvisioningLeaseConfig();
  const renew = () => GetModel(LifecycleHolderModel).renew(staleAfterMs);
  await renew();
  let renewal = Promise.resolve();
  const timer = setInterval(() => {
    renewal = renew().catch((error: unknown) => {
      Logging.Error(
        "[DMS] could not show that this instance runs; past the lease, a workspace deletion no longer waits for its writes:",
        error,
      );
    });
  }, renewEveryMs).unref();
  return async () => {
    clearInterval(timer);
    await renewal;
  };
}
