import { detach } from "#dms-ui/app/entries/composables/detach";
import {
  isStudioPath,
  STUDIO_PATH,
} from "#dms-ui/app/entries/utils/mockupLinks";

export const MOCKUPS_ACTION_ID = "dms-mockups";

/**
 * The header's STUDIO button, which opens the Studio and shows engaged on any
 * of its pages, shown to whoever the site layout lets open the Studio's list:
 * the platform owner alone in development, and every member whose role holds
 * See and comment the mockups on a staging that serves the Studio. A server
 * that serves no Studio has no such page, so the button stays hidden.
 */
export default defineDmsPlugin(() => {
  const router = useDmsRouter();
  const route = useDmsRoute();
  registerHeaderAction({
    id: MOCKUPS_ACTION_ID,
    icon: "i-lucide-layout-template",
    text: "Studio",
    label: "$mockups.header.open",
    order: 90,
    isVisible: () => {
      const studio = findPageRoute(STUDIO_PATH);
      return (
        studio?.pattern === STUDIO_PATH && studio.metadata.hasAccess === true
      );
    },
    isActive: () => isStudioPath(route.path),
    onSelect: () => detach(router.push(STUDIO_PATH)),
  });
});
