import type { PresenceEditActor } from "../../components/table-view/PresenceEditModal.vue";
import { publicComponent } from "../../build/registry/publicComponent";

export function usePresenceEditWarning() {
  const overlay = useOverlay();

  async function warnBeforeEdit(
    editors: PresenceEditActor[],
  ): Promise<boolean> {
    const modal = overlay.create(publicComponent("DmsPresenceEditModal"), {
      destroyOnClose: true,
      props: { editors },
    });

    const result: unknown = await modal.open();
    return result === true;
  }

  return { warnBeforeEdit };
}
