import { detach } from "#dms-ui/app/entries/composables/detach";
import {
  isStudioPath,
  STUDIO_PATH,
} from "#dms-ui/app/entries/utils/mockupLinks";

export const MOCKUPS_ACTION_ID = "dms-mockups";

/** Whether the site layout lets the viewer open the staging Studio's list, as it does for a member whose role holds its permission. The development Studio's list, owner only, is not it. */
function canOpenStudio(): boolean {
  const studio = findPageRoute(STUDIO_PATH);
  return (
    studio?.pattern === STUDIO_PATH &&
    studio.metadata.hasAccess === true &&
    studio.metadata.ownerOnly !== true
  );
}

/**
 * The header's STUDIO button, which opens the Studio and shows engaged on any
 * of its pages: in development for the platform owner alone, and in a
 * production build for whoever the site layout lets open the Studio's list,
 * every member whose role holds See and comment the mockups on a staging
 * that serves the Studio. A server that serves no Studio has no such page,
 * and a development backend serves the owner-only one, so the button stays
 * hidden on both.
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
    isVisible: () => (import.meta.env.DEV ? isOwner.value : canOpenStudio()),
    isActive: () => isStudioPath(route.path),
    onSelect: () => detach(router.push(STUDIO_PATH)),
  });
});
