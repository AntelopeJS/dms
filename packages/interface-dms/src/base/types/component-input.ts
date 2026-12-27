import type { Component } from "../../component";

/**
 * Component or 'noInput' literal, which stands for a compare mode that takes no
 * value (`is_empty`). `FilterComponent` is its serialized form.
 */
export type ComponentOrNoInput<T = undefined> = Component<T> | "noInput";
