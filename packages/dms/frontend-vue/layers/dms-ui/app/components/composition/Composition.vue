<script lang="ts">
import { defineComponent } from "vue";
import { z } from "zod";
import {
  drawComposition,
  drawUnresolvedUse,
} from "../../build/composition/drawComposition";

export default defineComponent({
  props: {
    tree: { type: null, default: undefined },
    uses: { type: String, default: undefined },
  },
  setup(props) {
    const json = z.json().catch(null);
    return () =>
      props.tree === undefined && props.uses !== undefined
        ? drawUnresolvedUse(props.uses)
        : drawComposition(json.parse(props.tree), resolveDmsComponent);
  },
});
</script>
