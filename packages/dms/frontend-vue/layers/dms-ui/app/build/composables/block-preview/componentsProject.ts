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
 * mockup's sketches, a way to each place, the conversion of a sketch into
 * a reusable component, and the hand-off of one to compose to the agent.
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
  /** Opens the conversion of the sketch at the spec's `pointer` into a reusable component. */
  convert: (pointer: string) => void;
  /** Asks the agent to compose the component `name` a sketch of the open mockup was converted into. */
  compose: (name: string) => void;
}

/** Where the Design system tab provides its {@link ComponentsProject} to the cards of its project lane. */
export const COMPONENTS_PROJECT: InjectionKey<ComponentsProject> = Symbol(
  "dms-components-project",
);
