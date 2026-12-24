<script setup lang="ts">
import design from "virtual:dms-design";
import { emailLogoUrl, emailStyles } from "./index";

const DARK_SCHEME_MEDIA = "(prefers-color-scheme: dark)";

const props = withDefaults(
  defineProps<{
    /** Shown as the email's heading; no heading when omitted. */
    title?: string;
    /** Language of the document. */
    lang?: string;
    /** Inbox preview text, hidden in the message body. */
    preheader?: string;
    /** Draws the separator between the content and the `footer` slot. */
    divider?: boolean;
    /** Alternative text of the logo; an empty string for a decorative one. */
    logoAlt?: string;
    /**
     * Leaves the logo out unless a mail client can load it: an absolute
     * public http(s) URL, not an SVG; in a local preview of the design
     * system, also a private host or an inlined image (see `emailLogoUrl`).
     */
    publicLogoOnly?: boolean;
  }>(),
  { lang: "en", divider: true, logoAlt: "Logo", publicLogoOnly: false },
);

const appConfig = useDmsAppConfig();
const runtimeConfig = useDmsRuntimeConfig();

const logo = appConfig.branding?.logo;
const clientBaseUrl = runtimeConfig.public.dms?.clientBaseUrl ?? "";

function logoSource(path: string | undefined): string {
  if (props.publicLogoOnly)
    return emailLogoUrl(path, clientBaseUrl, design.preview);
  return path?.startsWith("/") ? `${clientBaseUrl}${path}` : (path ?? "");
}

const logoUrl = logoSource(logo?.email?.light || logo?.default?.light);

const darkCandidate = logoSource(logo?.email?.dark);
const darkLogoUrl = darkCandidate === logoUrl ? "" : darkCandidate;
</script>

<template>
  <EHtml :lang="lang">
    <EHead>
      <slot name="head" />
    </EHead>
    <EBody :style="emailStyles.main">
      <EPreview v-if="preheader">{{ preheader }}</EPreview>
      <EContainer :style="emailStyles.container">
        <ESection :style="emailStyles.card">
          <ESection v-if="logoUrl" :style="emailStyles.logo">
            <picture v-if="darkLogoUrl">
              <source :media="DARK_SCHEME_MEDIA" :srcset="darkLogoUrl" />
              <EImg
                :src="logoUrl"
                :alt="logoAlt"
                :style="emailStyles.logoImage"
              />
            </picture>
            <EImg
              v-else
              :src="logoUrl"
              :alt="logoAlt"
              :style="emailStyles.logoImage"
            />
          </ESection>

          <EHeading v-if="title" as="h1" :style="emailStyles.heading">
            {{ title }}
          </EHeading>

          <slot />

          <EHr v-if="divider" :style="emailStyles.divider" />

          <slot name="footer" />
        </ESection>
      </EContainer>
    </EBody>
  </EHtml>
</template>
