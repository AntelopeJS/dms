import { shallowRef } from "vue";
import { vi } from "vitest";

vi.stubGlobal("shallowRef", shallowRef);
