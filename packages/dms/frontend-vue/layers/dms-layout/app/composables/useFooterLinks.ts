import {
  compareByOrder,
  upsertOrderedEntry,
} from "#dms-core/app/entries/utils/orderedRegistry";

export interface FooterLink {
  id: string;
  label: string;
  to: string;
  order: number;
}

/**
 * The Antelope links every footer starts with. A layer replaces one by
 * registering an entry under the same id, or removes it with
 * `unregisterFooterLink`.
 */
const DEFAULT_FOOTER_LINKS: FooterLink[] = [
  {
    id: "dms:documentation",
    label: "empty_layout.footer.documentation",
    to: "https://dms.antelopejs.com/docs/",
    order: 10,
  },
  {
    id: "dms:website",
    label: "empty_layout.footer.website",
    to: "https://dms.antelopejs.com/",
    order: 20,
  },
];

const links = ref<FooterLink[]>([...DEFAULT_FOOTER_LINKS]);

export function registerFooterLink(link: FooterLink): void {
  links.value = upsertOrderedEntry(links.value, link);
}

/**
 * Removes a link from the footer, one of the Antelope defaults
 * (`dms:documentation`, `dms:website`) or another layer's. An id never
 * registered is ignored.
 */
export function unregisterFooterLink(id: string): void {
  links.value = links.value.filter((entry) => entry.id !== id);
}

export function useFooterLinks() {
  const sortedLinks = computed<FooterLink[]>(() =>
    [...links.value].sort(compareByOrder),
  );
  return { links: sortedLinks };
}
