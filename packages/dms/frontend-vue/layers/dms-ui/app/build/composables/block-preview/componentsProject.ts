import type { InjectionKey, Ref } from "vue";
import type {
  CompositionPlace,
  MockupSketch,
} from "../../utils/mockupAtomUsage";
import type {
  MockupUses,
  ProjectComposition,
} from "../../utils/projectCompositions";
import type { MockupPlace } from "./useMockupGoTo";

/**
 * What the project lane of the Components canvas reads: the project's named
 * compositions, where the open mockup uses each and which other mockups
 * do, which one is selected, the
 * mockup's sketches, and a way to each place.
 */
export interface ComponentsProject {
  compositions: Readonly<Ref<readonly ProjectComposition[]>>;
  placesOf: (name: string) => CompositionPlace[];
  /** The other mockups that use a composition, the open one left out. */
  elsewhereOf: (name: string) => MockupUses[];
  /** How many places of every mockup use a composition. */
  usedOf: (composition: ProjectComposition) => number;
  selected: Readonly<Ref<string | undefined>>;
  select: (name: string) => void;
  sketches: Readonly<Ref<readonly MockupSketch[]>>;
  goTo: (place: MockupPlace) => void;
}

/** Where the Components mode provides its {@link ComponentsProject} to the cards of its project lane. */
export const COMPONENTS_PROJECT: InjectionKey<ComponentsProject> = Symbol(
  "dms-components-project",
);
