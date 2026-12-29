/**
 * Stubs `document.execCommand` (with `navigator.clipboard` empty so
 * `@vueuse/core` falls back to the textarea path) and returns the copied texts.
 */
export function stubCopy() {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {},
  });
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: (command: string) => {
      const selection = document.querySelector<HTMLTextAreaElement>("textarea");
      if (command === "copy" && selection) copied.push(selection.value);
      return true;
    },
  });
  return {
    copied,
    restore: () => {
      Reflect.deleteProperty(navigator, "clipboard");
      Reflect.deleteProperty(document, "execCommand");
    },
  };
}
