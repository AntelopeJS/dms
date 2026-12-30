import {
  compareByOrder,
  upsertOrderedEntry,
} from "#dms-core/app/entries/utils/orderedRegistry";

export interface AuthLink {
  id: string;
  page: string;
  label: string;
  to: string;
  order: number;
}

const links = ref<AuthLink[]>([]);

export function registerAuthLink(link: AuthLink): void {
  links.value = upsertOrderedEntry(links.value, link);
}

export function useAuthLinks(page: string) {
  const sortedLinks = computed<AuthLink[]>(() =>
    links.value.filter((link) => link.page === page).sort(compareByOrder),
  );
  return { links: sortedLinks };
}
