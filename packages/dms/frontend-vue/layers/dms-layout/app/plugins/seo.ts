import { watch } from "vue";
import { isPreviewPath } from "#dms-core/app/entries/utils/previewFrame";

/**
 * Titles and describes every page after the system's name and description,
 * read from the system state. A `/dms-preview` frame keeps its page's own
 * title: an embedded frame shows none, so it reads no system state.
 */
export default defineDmsPlugin(async () => {
  if (isPreviewPath(useDmsRoute().path)) return;
  const { metaTitle, metaDescription, refresh } = useSystemState();

  useSeoMeta({
    titleTemplate(title) {
      return title ? `${title} | ${metaTitle.value}` : metaTitle.value;
    },
    description: metaDescription,
    ogTitle: metaTitle,
    ogDescription: metaDescription,
    twitterTitle: metaTitle,
    twitterDescription: metaDescription,
    twitterCard: "summary_large_image",
  });

  useHead({
    titleTemplate(title) {
      return title ? `${title} | ${metaTitle.value}` : metaTitle.value;
    },
    meta: [
      {
        name: "description",
        content: metaDescription,
      },
    ],
  });

  if (typeof window !== "undefined")
    watch(metaTitle, async (title) => {
      if (!title) await refresh();
    });

  if (!metaTitle.value) await refresh();
});
