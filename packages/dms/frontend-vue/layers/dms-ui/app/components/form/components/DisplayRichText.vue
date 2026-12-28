<script setup lang="ts">
import DOMPurify from "isomorphic-dompurify";
import { h } from "vue";
import { sanitizedNodes } from "../../../build/utils/sanitizedNodes";

interface DisplayRichTextProps {
  modelValue?: string;
}

/**
 * The elements a record's rich text may hold: those the editor writes
 * (TipTap's StarterKit, as `RichText.vue` configures it) and the content
 * markup an import or the API may bring (inline emphasis, an image, a table,
 * a figure). Form controls, embedded content, `svg`, `math` and `style` are
 * not here, so none reaches the page.
 */
const ALLOWED_TAGS =
  "p h1 h2 h3 h4 h5 h6 strong em s u code pre blockquote ul ol li br hr a b i del ins mark small sub sup span div figure figcaption img table caption colgroup col thead tbody tfoot tr th td".split(
    " ",
  );

/**
 * The attributes those elements keep: a link's address, title and target, an
 * ordered list's first number and marker, an image's source and size, a
 * cell's spans and scope, and the `style` the hook below pares to
 * `text-align`. No `class`, `id`, `name`, `data-*` or `aria-*` survives.
 */
const ALLOWED_ATTR =
  "href target rel title start type style src alt width height colspan rowspan scope".split(
    " ",
  );

const TEXT_ALIGN = /^text-align:\s*(?:left|right|center|justify);?$/;
const LINK_REL = "noopener noreferrer nofollow";

/** Keeps the alignment as the only style, and gives a link with a target its `rel`. */
function keepEditorAttributes(
  fragment: DocumentFragment | null,
): DocumentFragment | null {
  if (!fragment) return fragment;
  for (const element of fragment.querySelectorAll("[style]")) {
    if (!TEXT_ALIGN.test(element.getAttribute("style")?.trim() ?? "")) {
      element.removeAttribute("style");
    }
  }
  for (const link of fragment.querySelectorAll("a[target]")) {
    link.setAttribute("rel", LINK_REL);
  }
  return fragment;
}

const props = defineProps<DisplayRichTextProps>();
const { t } = useI18n();

const RICH_TEXT_PROSE_CLASSES =
  "prose prose-neutral dark:prose-invert max-w-none text-sm [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:mb-4 [&_h1]:mt-6 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:mb-3 [&_h2]:mt-5 [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:mb-2 [&_h3]:mt-4 [&_p]:leading-relaxed [&_a]:text-primary [&_a]:underline [&_ul]:list-disc [&_ul]:ml-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:ml-6 [&_ol]:mb-3 [&_li]:mb-1 [&_blockquote]:border-l-[calc(var(--border-width-thin)*4)] [&_blockquote]:border-default [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-muted [&_blockquote]:my-4";

const sanitizedFragment = computed(() =>
  keepEditorAttributes(
    DOMPurify.sanitize(props.modelValue ?? "", {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    }),
  ),
);

const isEmpty = computed(() => {
  const fragment = sanitizedFragment.value;
  if (!props.modelValue || !fragment) return true;
  return !fragment.querySelector("img, hr") && !fragment.textContent?.trim();
});

const renderRichText = () =>
  h(
    "div",
    { class: RICH_TEXT_PROSE_CLASSES },
    sanitizedFragment.value ? sanitizedNodes(sanitizedFragment.value) : [],
  );
</script>

<template>
  <span v-if="isEmpty" class="text-dimmed text-sm">
    {{ t("dms.form.empty_value") }}
  </span>
  <component :is="renderRichText()" v-else />
</template>
