import type { InjectionKey } from "vue";

/**
 * Whether the DmsSectionPanel around the content is framed now. A block that brings its own
 * card (a Form) reads it to drop that card and lay its rows out like the
 * section's field rows instead of nesting a second frame.
 */
export const DMS_SECTION_SURFACE_KEY: InjectionKey<() => boolean> = Symbol(
  "dms:section-surface",
);
