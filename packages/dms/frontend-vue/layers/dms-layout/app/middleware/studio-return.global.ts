import { recordStudioEntry } from "#dms-ui/app/entries/composables/layout/studioReturn";

export default defineDmsMiddleware((to, from) => {
  recordStudioEntry(to, from);
});
