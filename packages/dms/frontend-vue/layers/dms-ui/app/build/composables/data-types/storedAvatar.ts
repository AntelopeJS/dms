import { defineComponent, h, watch } from "vue";
import UAvatar from "@nuxt/ui/components/Avatar.vue";
import { useFileReadUrls } from "../../../composables/useFileReadUrls";

/** The avatar of a stored image, drawn through its read URL; the initials of `alt` until it is read. */
export const StoredAvatar = defineComponent({
  props: {
    fileKey: { type: String, required: true },
    alt: { type: String, required: true },
  },
  setup(props) {
    const { getUrl, resolve } = useFileReadUrls();
    watch(
      () => props.fileKey,
      (key) => resolve(key),
      { immediate: true },
    );
    return () =>
      h(UAvatar, {
        src: getUrl(props.fileKey),
        alt: props.alt,
        size: Size.tiny,
      });
  },
});
