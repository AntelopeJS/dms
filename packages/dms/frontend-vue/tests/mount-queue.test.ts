import { describe, expect, it } from "vitest";
import { createMountQueue } from "../layers/dms-ui/app/entries/utils/mountQueue";

function manualIdle() {
  const tasks: Array<() => void> = [];
  return {
    schedule: (task: () => void) => {
      tasks.push(task);
      return () => {
        const at = tasks.indexOf(task);
        if (at >= 0) tasks.splice(at, 1);
      };
    },
    tick: () => tasks.shift()?.(),
    pending: () => tasks.length,
  };
}

describe("the mount queue of the live previews", () => {
  it("mounts one preview per idle period, in the order they were asked (fails when every preview mounts in the same frame)", () => {
    const idle = manualIdle();
    const queue = createMountQueue(idle.schedule);
    const mounted: string[] = [];
    for (const name of ["table", "chart", "kpi"])
      queue.request(() => mounted.push(name));

    expect(mounted).toEqual([]);
    idle.tick();
    expect(mounted).toEqual(["table"]);
    idle.tick();
    idle.tick();
    expect(mounted).toEqual(["table", "chart", "kpi"]);
    expect(idle.pending()).toBe(0);
  });

  it("drops a request taken back before its turn, and asks for no idle period once nothing waits (fails when a card scrolled away still mounts, or the queue keeps waking the browser)", () => {
    const idle = manualIdle();
    const queue = createMountQueue(idle.schedule);
    const mounted: string[] = [];
    const cancelTable = queue.request(() => mounted.push("table"));
    queue.request(() => mounted.push("chart"));

    cancelTable();
    idle.tick();
    expect(mounted).toEqual(["chart"]);

    const cancelKpi = queue.request(() => mounted.push("kpi"));
    cancelKpi();
    expect(idle.pending()).toBe(0);
  });
});
