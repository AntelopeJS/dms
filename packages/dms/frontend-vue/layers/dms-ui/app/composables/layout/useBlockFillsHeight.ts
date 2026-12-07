import { inject, provide, ref, type InjectionKey, type Ref } from "vue";

const BLOCK_FILLS_HEIGHT_KEY: InjectionKey<Readonly<Ref<boolean>>> = Symbol(
  "dms:block-fills-height",
);

/**
 * Tells the block rendered below that it takes the height its parent gives
 * it (the last block of a page that fills the panel).
 */
export const provideBlockFillsHeight = (fills: Readonly<Ref<boolean>>) => {
  provide(BLOCK_FILLS_HEIGHT_KEY, fills);
};

/**
 * Whether the parent of the block gives it the height left. `false` where no
 * parent provides it, and in a block nested in a block that does.
 */
export const useBlockFillsHeight = (): Readonly<Ref<boolean>> =>
  inject(BLOCK_FILLS_HEIGHT_KEY, () => ref(false), true);
