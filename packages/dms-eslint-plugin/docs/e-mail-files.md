---
title: "E-mail lint"
description: How the design-system lint reads a file that renders an e-mail, where a mail client drops CSS variables, so a step is written as its concrete value.
mode: reference
---

A mail client drops CSS variables, and an e-mail defines no `--spacing`, so a declaration that names `calc(var(--spacing) * 3)` or `var(--text-md)` breaks in the inbox. In a file that renders an e-mail the rules read the declarations in e-mail mode. A class does not change: a Tailwind class inside vue-email's `ETailwind` compiles to concrete values already.

`settings.dms.email` decides when it is `true` or `false` for the file. Otherwise a file is an e-mail when any of these holds:

- A folder of its path under the working directory is named `email`, `emails`, `e-mail`, `mail-template` or `email-template` (or the plural), as in the DMS layer's `app/emails/`. `components/emails-list/` is not one, and neither is a folder above the working directory or one below a `pages`, `components` or `layouts` folder, so `app/pages/settings/email/` is a dashboard page about e-mail.
- Its file name, before the extension, has a dot-separated part that is `email`, `e-mail`, `mail-template` or `email-template`, alone or followed by `-renderer`, `-render`, `-layout`, `-builder`, `-html`, `-preview`, `-body` or `-wrapper`: `email-renderer.ts`, `email.vue`, `welcome.email.vue`. The name is lowercase and whole, so a dashboard's `emailInput.vue`, `EmailField.vue` and `email-input.vue` stay out. A file the names miss takes `settings.dms.email`.
- It imports `vue-email` or `@vue-email/…`.
- A `.vue` template uses a vue-email component such as `<EHtml>`, `<EButton>` or `<e-text>`.

A module marks the e-mail files that no folder or import gives away with a flat-config object. Flat config merges `settings`, so it keeps `settings.dms.variables`:

```js [eslint.config.mjs]
export default antelopeNuxtConfig().append(dms.configs.recommended, {
  files: ["server/mail/**"],
  settings: { dms: { email: true } },
});
```

In an e-mail file:

- The spacing, text, typography, radius and shadow rules accept the concrete value of a step and never ask for a variable: `padding: 12px 24px`, `font-size: 13px` or `0.8125rem`, `font-weight: 600`, `line-height: 1.5` or `20px`, `letter-spacing: 0.025em`, `border-radius: 8px`. A value off the scale is still reported, and the message names the nearest step's value, as in `Use 14px (text-sm) instead of 'font-size: 15px'`. Spacing is a whole number of px, and a radius is compared to two decimals, so `10.67px` is the `lg` radius step.
- `box-shadow` takes the geometry of a shadow step, whatever its colour: `0 1px 2px rgba(0,0,0,.06)` is `shadow-sm`. `EMAIL_SHADOW_STEPS` of the [vocabulary](../README.md#the-vocabulary) holds the steps, which the lint compares with the light shadow tokens of the DMS default. A halo of a `shadow-halo` step's width passes. Any other `box-shadow` is reported, with the steps written out. `text-shadow` has no step in an e-mail.
- `dms/no-unknown-variable` reports every variable the file reads, also one the design, the settings or the file itself names. The message names the value to write, such as `13px` for `--text-md` or `8px` for `calc(var(--spacing) * 2)`.
- `dms/no-hard-colour` still reports a colour written in the file, and names the light colours of the design that `virtual:dms-design/resolved` gives instead of a theme variable.
