import { watch } from "vue";
import { isPreviewFrame } from "#dms-core/app/entries/utils/previewFrame";
import { isString } from "#dms-core/app/utils/type-check";
import { STUDIO_PATH } from "#dms-ui/app/entries/utils/mockupLinks";
import {
  CREATED_FEED_ENDPOINT,
  type CreatedMockup,
  type CreatedStream,
  openCreatedStream,
  reactionTo,
} from "./created-mockups";

const TOAST_ICON = "i-ph-frame-corners-light";

/**
 * Dev only, platform owner only: a mockup that gets created opens by itself
 * when the owner is on the Mockups page, which is where "New mockup" starts the
 * assistant, and is offered in a toast anywhere else. A preview frame opens
 * no stream (see `isPreviewFrame`).
 */
export default defineDmsPlugin(() => {
  const baseURL = useDmsRuntimeConfig().public.dms?.baseURL?.replace(
    /\/+$/,
    "",
  );
  if (!baseURL || isPreviewFrame()) return;
  const route = useDmsRoute();
  const isOwner = useIsOwner();
  const router = useDmsRouter();
  const toast = useToast();
  const realtime = useUserRealtime();
  const { t } = getAppTranslation();

  async function handle(created: CreatedMockup): Promise<void> {
    const viewing = route.query.name;
    const reaction = reactionTo(
      created,
      route.path,
      STUDIO_PATH,
      isString(viewing) ? viewing : undefined,
    );
    if (reaction.kind === "none") return;
    if (reaction.kind === "navigate") {
      await router.push(reaction.path);
      return;
    }
    toast.add({
      icon: TOAST_ICON,
      title: t("mockups.created.title", { title: reaction.title }),
      actions: [
        {
          label: t("mockups.created.open"),
          onClick: () => void router.push(reaction.path),
        },
      ],
    });
  }

  let stream: CreatedStream | undefined;
  watch(
    isOwner,
    (owner) => {
      stream?.close();
      stream = owner
        ? openCreatedStream(
            realtime,
            `${baseURL}${CREATED_FEED_ENDPOINT}`,
            (created) => void handle(created),
          )
        : undefined;
    },
    { immediate: true },
  );

  if (import.meta.hot) import.meta.hot.dispose(() => stream?.close());
});
