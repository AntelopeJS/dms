/** The most characters a sketch's `html` or `css` may hold, room for inline `data:` images. */
export const SKETCH_MAX_SOURCE = 512 * 1024;

export const SKETCH_MIN_HEIGHT = 80;
export const SKETCH_MAX_HEIGHT = 3000;
/** The tallest a sidebar widget sketch may be. */
export const SIDEBAR_WIDGET_MAX_HEIGHT = 1200;
/** The tallest a top bar popover or a dock card sketch may be: a small card, not a page section. */
export const CHROME_SKETCH_MAX_HEIGHT = 600;
export const SKETCH_MAX_CAPTION = 200;
/** A state's name: a lowercase letter, then lowercase letters, digits and `-`, 32 characters at most. */
export const SKETCH_STATE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
/** The shortest a custom layout's header, aside or footer sketch may be: a bar, not a card. */
export const LAYOUT_REGION_MIN_HEIGHT = 32;

/** What a sketch's `height` means, for a sketch node, a custom page and a sidebar widget. */
export const SKETCH_HEIGHT_DESCRIPTION = `The frame's height in pixels until the viewer has measured the markup, and the height viewport units (vh, height:100%) resolve against. The viewer then fits the frame to the markup of the state it shows, up to ${SKETCH_MAX_HEIGHT} px, past which the frame scrolls. Size it for the default state.`;
