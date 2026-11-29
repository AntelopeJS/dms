<script setup lang="ts">
import EmptyLayoutBrand from "../build/components/layout/EmptyLayoutBrand.vue";
import Footer from "../build/components/layout/LayoutFooter.vue";

defineOptions({
  inheritAttrs: false,
});

const DARK_CLASS = "dark";

const colorModePreference = useColorModePreference();

function toggleColorMode(): void {
  const isDark = document.documentElement.classList.contains(DARK_CLASS);
  colorModePreference.value = isDark ? "light" : "dark";
}
</script>

<template>
  <!-- v2 .au-stage: the canvas behind the card. -->
  <div
    class="bg-muted relative isolate flex min-h-screen flex-col overflow-hidden"
  >
    <EmptyLayoutBrand @toggle-color-mode="toggleColorMode" />

    <!-- Named so a module's overlay can measure the region a page occupies,
         the same way DefaultLayout marks its container. -->
    <main class="flex-1 px-3 pb-8 sm:px-5 sm:pb-10" data-dms-page-content>
      <slot />
    </main>

    <Footer />
  </div>
</template>
