/** A mouse event whose `view` is the window, which d3 listens on while a drag lasts and which jsdom's constructor refuses. */
function mouse(type: string, button: number, at: number, buttons = 0) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button,
    buttons,
    clientX: at,
    clientY: at,
  });
  Object.defineProperty(event, "view", { value: window });
  return event;
}

/** A drag of `button` on `target`: down on it, then moves and up on the window, as d3 reads it. It lets go of the click d3 swallows after a drag for one task. */
export async function drag(
  target: HTMLElement,
  button: number,
  from: number,
  by: number,
) {
  target.dispatchEvent(mouse("mousedown", button, from, 1 << button));
  window.dispatchEvent(mouse("mousemove", button, from + by / 2));
  window.dispatchEvent(mouse("mousemove", button, from + by));
  window.dispatchEvent(mouse("mouseup", button, from + by));
  await new Promise((resolve) => setTimeout(resolve, 0));
}
