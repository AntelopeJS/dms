<script setup lang="ts">
import { pageRequestUrl } from "../../../build/composables/page/pageUrlValues";
import { getCurrentInstance, h, render } from "vue";
import { useFormField } from "@nuxt/ui/composables/useFormField";
import UIcon from "@nuxt/ui/runtime/vue/components/Icon.vue";
import { useControlError } from "../../../composables/form/useControlError";
import { codeLanguageLabel } from "../../../build/utils/codeLanguages";
import type {
  CodeEditor,
  CodeEditorCompletion,
  CodeEditorPosition,
} from "../../../build/utils/codeEditor";

interface InputCodeProps {
  id?: string;
  language: string;
  lineNumbers?: boolean;
  minLines?: number;
  maxLines?: number;
  completionsUrl?: string;
  completions?: CodeEditorCompletion[];
  placeholder?: string;
  disabled?: boolean;
  /**
   * Fills the height its flex parent leaves it (a drawer's body, a stacked
   * `DmsFieldRow fill`) and scrolls inside it: `minLines` stays its floor
   * (the parent scrolls below it), `maxLines` is ignored.
   */
  fill?: boolean;
}

interface CompletionsResponse {
  items?: CodeEditorCompletion[];
}

const props = withDefaults(defineProps<InputCodeProps>(), {
  lineNumbers: true,
  minLines: 6,
  maxLines: 20,
  completionsUrl: undefined,
  completions: undefined,
  placeholder: undefined,
  id: undefined,
  fill: false,
});
const model = defineModel<string | null | undefined>();
const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const { report } = useControlError();

const { color, labelId, ariaAttrs, emitFormInput, emitFormBlur } =
  useFormField();
const isInvalid = computed(() => color.value === "error");

const LINE_HEIGHT_PX = 19;

const EDITOR_PADDING_PX = 16;
const INVALID_JSON = "$dms.field_errors.invalid_json";

const host = useTemplateRef<HTMLElement>("host");
const position = ref<CodeEditorPosition>({ line: 1, column: 1 });
const isReady = ref(false);
let editor: CodeEditor | null = null;
const appContext = getCurrentInstance()?.appContext ?? null;

const sizeStyle = computed(() => ({
  "--dms-code-min-height": `${props.minLines * LINE_HEIGHT_PX + EDITOR_PADDING_PX}px`,
  "--dms-code-max-height": `${props.maxLines * LINE_HEIGHT_PX + EDITOR_PADDING_PX}px`,
}));

const contentAttributes = computed<Record<string, string>>(() => {
  const attributes: Record<string, string> = {};
  if (props.id) attributes.id = props.id;
  const label = labelId.value ?? (props.id && `${props.id}-label`);
  if (label) attributes["aria-labelledby"] = label;
  const aria = ariaAttrs.value ?? {};
  if (aria["aria-invalid"]) attributes["aria-invalid"] = "true";
  if (aria["aria-describedby"]) {
    attributes["aria-describedby"] = String(aria["aria-describedby"]);
  }
  return attributes;
});

/** JSON that does not parse says so under the field, and blocks the submit. */
function checkSyntax(text: string): void {
  if (props.language !== "json") return;
  try {
    if (text.trim()) JSON.parse(text);
    report(undefined);
  } catch {
    report(INVALID_JSON);
  }
}

let fetched:
  { url: string; items: Promise<CodeEditorCompletion[]> } | undefined;

async function fetchCompletions(url: string): Promise<CodeEditorCompletion[]> {
  const response = await $authFetch<
    CodeEditorCompletion[] | CompletionsResponse
  >(url);
  return Array.isArray(response) ? response : (response.items ?? []);
}

/** The field's own completions, then the ones its URL answers, asked for once per address and again after a failure. */
async function loadCompletions(): Promise<CodeEditorCompletion[]> {
  const fixed = props.completions ?? [];
  const url = pageRequestUrl(props.completionsUrl);
  if (!url) return fixed;
  if (fetched?.url !== url) fetched = { url, items: fetchCompletions(url) };
  const asked = fetched;
  try {
    return [...fixed, ...(await asked.items)];
  } catch {
    if (fetched === asked) fetched = undefined;
    return fixed;
  }
}

const iconElements = new Set<HTMLElement>();

function renderIcon(icon: string): HTMLElement {
  const element = document.createElement("span");
  iconElements.add(element);
  element.className = "inline-flex shrink-0 text-dimmed";
  const vnode = h(UIcon, { name: icon, class: "size-4" });
  vnode.appContext = appContext;
  render(vnode, element);
  return element;
}

let isSettingValue = false;

function onChange(text: string): void {
  checkSyntax(text);
  if (isSettingValue) return;
  model.value = text;
  emitFormInput();
}

/** Shows a value the form sets, which nobody typed: it is not sent back. */
function showValue(value: string | null | undefined): void {
  isSettingValue = true;
  editor?.setValue(value ?? "");
  isSettingValue = false;
}

onMounted(async () => {
  const { createCodeEditor } = await import("../../../build/utils/codeEditor");
  if (!host.value) return;
  editor = createCodeEditor({
    parent: host.value,
    value: model.value ?? "",
    language: props.language,
    lineNumbers: props.lineNumbers,
    placeholder: props.placeholder,
    readOnly: props.disabled,
    contentAttributes: contentAttributes.value,
    completions:
      props.completions?.length || props.completionsUrl
        ? loadCompletions
        : undefined,
    renderIcon,
    completionFooter: t("dms.form.code.completion_footer"),
    onChange,
    onPosition: (next) => (position.value = next),
  });
  isReady.value = true;
});

watch(model, showValue);
watch(
  () => props.disabled,
  (disabled) => editor?.setReadOnly(!!disabled),
);
watch(contentAttributes, (attributes) =>
  editor?.setContentAttributes(attributes),
);
onBeforeUnmount(() => {
  editor?.destroy();
  for (const element of iconElements) render(null, element);
  iconElements.clear();
});
</script>

<template>
  <!-- Filling, the root clips without scrolling (`overflow-clip`): its
    minimum stays its content's, the editor's floor, and the parent scrolls
    below it. The editor's area holds no size of its own (`contain-size`): a
    long text scrolls in it instead of growing the root. -->
  <div
    class="border-accented border-thin rounded-md focus-within:ring-2"
    :class="[
      isInvalid
        ? 'border-error focus-within:ring-error/25'
        : 'focus-within:border-primary focus-within:ring-primary/25',
      fill ? 'flex flex-1 flex-col overflow-clip' : 'overflow-hidden',
    ]"
    :style="sizeStyle"
    @focusout="emitFormBlur"
  >
    <!-- Until the editor loads (and on the server), the code shows as is,
      at the editor's size: nothing moves when it takes over. -->
    <pre
      v-if="!isReady"
      class="text-highlighted min-h-(--dms-code-min-height) overflow-auto px-3 py-2 font-mono text-xs whitespace-pre-wrap"
      :class="fill && 'flex-1 contain-size'"
      >{{ model }}</pre>
    <!-- Important: CodeMirror's unlayered `.cm-content { min-height: 100% }`
      outranks a utility, and `min-lines` would never apply. -->
    <div
      ref="host"
      data-dms-code-host
      class="[&_.cm-content]:min-h-(--dms-code-min-height)! [&_.cm-scroller]:overflow-auto"
      :class="
        fill
          ? [
              'flex flex-col contain-size [&_.cm-editor]:min-h-0 [&_.cm-editor]:flex-1 [&_.cm-scroller]:min-h-0 [&_.cm-scroller]:flex-1',
              isReady && 'min-h-(--dms-code-min-height) flex-1',
            ]
          : '[&_.cm-scroller]:max-h-(--dms-code-max-height)'
      "
    />
    <div
      class="border-default text-dimmed text-2xs border-t-thin font-label flex items-center gap-3 bg-(--dms-bg-muted) px-3 py-1"
    >
      <span
        v-if="isReady && (props.completions?.length || props.completionsUrl)"
      >
        <UKbd value="ctrl" size="sm" />
        <UKbd value="Space" size="sm" />
        {{ t("dms.form.code.complete") }}
      </span>
      <span class="ms-auto">
        {{ codeLanguageLabel(props.language) }} ·
        {{ t("dms.form.code.position", position) }}
      </span>
    </div>
  </div>
</template>
