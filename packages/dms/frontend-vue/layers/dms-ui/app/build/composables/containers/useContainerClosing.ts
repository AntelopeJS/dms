import type { Ref } from "vue";
import type { ContainerInstance } from "../../../composables/containers/types";
import { DMS_CONTAINER_KEY } from "./context";

type CloseResult = Parameters<ContainerInstance["close"]>[0];

interface ContainerClosingOptions {
  containerId: () => string;
  isOpen: Ref<boolean>;
  onClose: (result?: CloseResult) => void;
}

/**
 * Shared closing, leave-guard, route-watch, and Suspense loading lifecycle for
 * `DynamicDrawer` and `DynamicModal`.
 */
export function useContainerClosing(options: ContainerClosingOptions) {
  provide("dmsFormContainer", true);

  const { executeGuards, clearGuards } = useLeaveGuard();
  const isContentLoading = ref(true);
  let closePromise: Promise<void> | null = null;

  async function tryClose() {
    if (isContentLoading.value) return;
    if (closePromise) return;

    const id = options.containerId();
    closePromise = (async () => {
      const canClose = await executeGuards(id);
      if (!canClose) return;
      clearGuards(id);
      options.isOpen.value = false;
      options.onClose();
    })();

    await closePromise;
    closePromise = null;
  }

  provide(DMS_CONTAINER_KEY, {
    id: options.containerId(),
    close: tryClose,
    isOpen: options.isOpen,
  });

  const route = useDmsRoute();
  watch(
    () => route.path,
    () => {
      clearGuards(options.containerId());
      options.isOpen.value = false;
      options.onClose();
    },
  );

  function handleSuccess(result?: CloseResult) {
    clearGuards(options.containerId());
    options.isOpen.value = false;
    options.onClose(result);
  }

  function onContentPending() {
    isContentLoading.value = true;
  }

  function onContentResolve() {
    isContentLoading.value = false;
  }

  return {
    isContentLoading,
    tryClose,
    handleSuccess,
    onContentPending,
    onContentResolve,
  };
}
