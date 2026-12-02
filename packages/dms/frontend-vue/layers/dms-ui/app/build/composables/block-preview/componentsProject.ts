import type { InjectionKey, Ref } from "vue";
import type { MockupSketch } from "../../utils/mockupAtomUsage";
import type { MockupPlace } from "./useMockupGoTo";

/** What the project lane of the Components canvas reads: the mockup's sketches, and a way to each. */
export interface ComponentsProject {
  sketches: Readonly<Ref<readonly MockupSketch[]>>;
  goTo: (place: MockupPlace) => void;
}

/** Where the Components mode provides its {@link ComponentsProject} to the cards of its project lane. */
export const COMPONENTS_PROJECT: InjectionKey<ComponentsProject> = Symbol(
  "dms-components-project",
);
