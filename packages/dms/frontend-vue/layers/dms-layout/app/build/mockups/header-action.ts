import { detach } from "#dms-ui/app/entries/composables/detach";
import {
  isStudioPath,
  STUDIO_PATH,
} from "#dms-ui/app/entries/utils/mockupLinks";

export const MOCKUPS_ACTION_ID = "dms-mockups";

/**
 * Dev only: the header's STUDIO button, which opens the Studio and shows
 * engaged on any of its pages, shown to the platform owner alone.
 */
export default defineDmsPlugin(() => {
  const isOwner = useIsOwner();
  const router = useDmsRouter();
  const route = useDmsRoute();
  registerHeaderAction({
    id: MOCKUPS_ACTION_ID,
    icon: "i-lucide-layout-template",
    text: "Studio",
    label: "$mockups.header.open",
    order: 90,
    isVisible: () => isOwner.value,
    isActive: () => isStudioPath(route.path),
    onSelect: () => detach(router.push(STUDIO_PATH)),
  });
});
