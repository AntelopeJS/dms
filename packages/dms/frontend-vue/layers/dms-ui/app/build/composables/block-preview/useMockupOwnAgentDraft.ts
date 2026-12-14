const DRAFT_STATE_KEY = "dms-mockup-own-agent-draft";

interface OwnAgentDraft {
  name: string;
  prompt: string;
}

/**
 * The request a mockup created without the DMS assistant carries from the page
 * that created it to the viewer that opens on it, so the viewer lists it first
 * in its own-agent panel. Kept in app state, not in the address, since it holds
 * what the developer typed. `offer(name, prompt)` holds `prompt` for mockup
 * `name` in place of any earlier one. `take(name)` answers the request held for
 * `name` and clears it; it answers `undefined` and leaves what is held when
 * that was held for another mockup.
 */
export function useMockupOwnAgentDraft() {
  const draft = useDmsState<OwnAgentDraft | undefined>(
    DRAFT_STATE_KEY,
    () => undefined,
  );

  function offer(name: string, prompt: string): void {
    draft.value = { name, prompt };
  }

  function take(name: string): string | undefined {
    const held = draft.value;
    if (held?.name !== name) return undefined;
    draft.value = undefined;
    return held.prompt;
  }

  return { offer, take };
}
