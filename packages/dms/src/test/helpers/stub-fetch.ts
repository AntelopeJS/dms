import type { JsonValue } from "@antelopejs/interface-dms/base/types";

export function stubJsonFetch(answers: Record<string, JsonValue>): void {
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    const match = Object.entries(answers).find(([path]) => url.includes(path));
    return match ? Response.json(match[1]) : Response.json({}, { status: 500 });
  };
}
