import { onMounted, ref, watch, type Ref } from "vue";

/** `sessionStorage` key of whether the own-agent panel was hidden in this browser session. */
export const OWN_AGENT_DISMISSED_KEY = "dms-mockup-own-agent-dismissed";

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(OWN_AGENT_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

function storeDismissed(): void {
  try {
    sessionStorage.setItem(OWN_AGENT_DISMISSED_KEY, "true");
  } catch {
    return;
  }
}

/** What the viewer reads of the own-agent panel. */
export interface MockupOwnAgent {
  isOpen: Readonly<Ref<boolean>>;
  /** Opens the panel, or hides it, which keeps it hidden for the rest of the browser session. */
  toggle: () => void;
  /** Hides the panel for the rest of the browser session. */
  close: () => void;
}

/**
 * Whether the viewer shows the own-agent panel. Without an assistant it opens
 * by default, unless it was hidden earlier in the session; with one, it opens
 * when the developer asks. A panel that only opened by default closes when an
 * assistant starts in the tab. Opens once mounted, since the session's storage
 * is the browser's.
 */
export function useMockupOwnAgent(options: {
  hasAssistant: Readonly<Ref<boolean>>;
}): MockupOwnAgent {
  const { hasAssistant } = options;
  const isOpen = ref(false);
  let isOpenedByDefault = false;

  onMounted(() => {
    isOpenedByDefault = !hasAssistant.value && !readDismissed();
    isOpen.value = isOpenedByDefault;
  });
  watch(hasAssistant, (has) => {
    if (has && isOpenedByDefault) {
      isOpenedByDefault = false;
      isOpen.value = false;
    }
  });

  function close(): void {
    isOpenedByDefault = false;
    isOpen.value = false;
    storeDismissed();
  }

  return {
    isOpen,
    close,
    toggle: () => {
      if (isOpen.value) close();
      else {
        isOpenedByDefault = false;
        isOpen.value = true;
      }
    },
  };
}
