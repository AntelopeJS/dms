import { nextTick } from "vue";

/** Awaits Vue reactive ticks followed by one macrotask timer turn. */
export async function flushTicks(ticks = 4): Promise<void> {
  for (let tick = 0; tick < ticks; tick += 1) await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Awaits alternating microtask and Vue `nextTick` turns. */
export async function settleMicrotasks(ticks = 5): Promise<void> {
  for (let tick = 0; tick < ticks; tick += 1) {
    await Promise.resolve();
    await nextTick();
  }
}
