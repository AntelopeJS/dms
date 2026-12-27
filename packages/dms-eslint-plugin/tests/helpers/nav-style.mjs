/**
 * @typedef {import("eslint").RuleTester.ValidTestCase} ValidCase
 * @typedef {import("eslint").RuleTester.InvalidTestCase} InvalidCase
 */

/**
 * @param {string} token
 * @returns {string} The message for a colour of the active item outside the nav variables.
 */
export const active = (token) =>
  `'${token}' colours the active menu item outside its variables: read the nav's --dms-nav-active-bg, -bg-hover, -text and -border (--dms-nav-bar-active-* in the horizontal bar), which a design system's nav.active and the sidebar's scheme set.`;

/**
 * @param {string} token
 * @returns {string} The message for a background of the sidebar's own.
 */
export const background = (token) =>
  `'${token}' sets the sidebar's own background: put the dms-sidebar class on it, which paints --dms-sidebar-bg, so a design system's dms.sidebar.bg sets it.`;

/**
 * @param {string} name
 * @returns {string} The message for a component that declares a variable of the design.
 */
export const declared = (name) =>
  `'${name}' is a variable of the design system: a component never declares it. Set it with a token of the design (dms.sidebar.*, or components.sidebar and components.nav), so every design system draws it.`;

/**
 * @param {string} name
 * @param {string} code
 * @param {string} [filename]
 * @returns {ValidCase} A script that passes.
 */
export const passes = (name, code, filename = "theme.ts") => ({
  name,
  filename,
  code,
});

/**
 * @param {string} name
 * @param {string} code
 * @param {string[]} messages
 * @param {string} [filename]
 * @returns {InvalidCase} A script that reports `messages`, in order.
 */
export const fails = (name, code, messages, filename = "theme.ts") => ({
  name,
  filename,
  code,
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} key The theme the compound variant belongs to.
 * @param {string} classes
 * @returns {string} A theme whose active compound variant draws `classes`.
 */
export const compound = (key, classes) =>
  `export default { ${key}: { compoundVariants: [{ active: true, class: { link: "${classes}" } }] } };`;
