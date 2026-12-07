import type { CommandPaletteGroup, CommandPaletteItem } from "@nuxt/ui";

/** @internal */
export const ASSISTANT_ASK_GROUP_ID = "dms-assistant-ask";
/** @internal */
export const ASSISTANT_PROMPT_GROUP_ID = "dms-assistant-prompt";
/** @internal */
export const ASSISTANT_SUGGESTIONS_GROUP_ID = "dms-assistant-suggestions";
/**
 * The hint shown on the item that Tab also reaches.
 * @internal
 */
export const ASSISTANT_MODE_KEY = "Tab";

const ASSISTANT_ITEM_CLASS = [
  "data-highlighted:before:bg-(--dms-assistant-tint)",
  "[&_[data-slot=itemLeadingIcon]]:border-(--dms-assistant-line)",
  "[&_[data-slot=itemLeadingIcon]]:bg-(--dms-assistant-tint)",
  "[&_[data-slot=itemLeadingIcon]]:text-(--ui-assistant)",
].join(" ");

/**
 * A suggestion with its label and prompt resolved for display.
 * @internal
 */
export interface ResolvedAssistantSuggestion {
  label: string;
  prompt: string;
  icon: string;
}

/**
 * What the search-mode "Ask the assistant" group needs.
 * @internal
 */
export interface AssistantAskGroupOptions {
  /** Group header: the assistant's resolved label. */
  label: string;
  icon: string;
  askLabel: (query: string) => string;
  onAsk: (query: string) => void;
}

/**
 * What the assistant-mode groups need.
 * @internal
 */
export interface AssistantModeGroupsOptions {
  icon: string;
  promptLabel: string;
  suggestionsLabel: string;
  sendLabel: (prompt: string) => string;
  suggestions: ResolvedAssistantSuggestion[];
  onSubmit: (prompt: string) => void;
}

function assistantItem(
  label: string,
  icon: string,
  onChoose: () => void,
): CommandPaletteItem {
  return {
    label,
    icon,
    class: ASSISTANT_ITEM_CLASS,

    onSelect: (event: Event) => {
      event.preventDefault();
      onChoose();
    },
  };
}

/**
 * Appends the "Ask the assistant “query”" group after the search groups once
 * the query is non-empty. The group ignores the palette's filter, so the item
 * stays listed whatever matched, and is the only, highlighted item when
 * nothing did: Enter then asks.
 *
 * @internal
 */
export function appendAssistantAskGroup(
  groups: CommandPaletteGroup[],
  query: string,
  options: AssistantAskGroupOptions,
): CommandPaletteGroup[] {
  if (!query) return groups;

  const item = assistantItem(options.askLabel(query), options.icon, () =>
    options.onAsk(query),
  );
  const askGroup: CommandPaletteGroup = {
    id: ASSISTANT_ASK_GROUP_ID,
    label: options.label,
    ignoreFilter: true,
    items: [{ ...item, kbds: [ASSISTANT_MODE_KEY] }],
  };

  return [...groups, askGroup];
}

function promptGroup(
  prompt: string,
  options: AssistantModeGroupsOptions,
): CommandPaletteGroup[] {
  if (!prompt) return [];

  const item = assistantItem(options.sendLabel(prompt), options.icon, () =>
    options.onSubmit(prompt),
  );
  return [
    {
      id: ASSISTANT_PROMPT_GROUP_ID,
      label: options.promptLabel,
      ignoreFilter: true,
      items: [item],
    },
  ];
}

function suggestionsGroup(
  options: AssistantModeGroupsOptions,
): CommandPaletteGroup[] {
  if (!options.suggestions.length) return [];

  return [
    {
      id: ASSISTANT_SUGGESTIONS_GROUP_ID,
      label: options.suggestionsLabel,
      ignoreFilter: true,
      items: options.suggestions.map((suggestion) =>
        assistantItem(suggestion.label, suggestion.icon, () =>
          options.onSubmit(suggestion.prompt),
        ),
      ),
    },
  ];
}

/**
 * The groups of assistant mode: the typed prompt first, so Enter on the
 * highlighted first item sends it, then the suggestions, which stay listed
 * while the user types and are reached with the arrow keys.
 *
 * @internal
 */
export function buildAssistantModeGroups(
  prompt: string,
  options: AssistantModeGroupsOptions,
): CommandPaletteGroup[] {
  return [...promptGroup(prompt, options), ...suggestionsGroup(options)];
}
