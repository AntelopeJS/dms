<script lang="ts">
import { defineComponent } from "vue";
import { z } from "zod";
import { drawComposition } from "../../build/composition/drawComposition";

export default defineComponent({
  props: {
    tree: { type: null, required: true },
  },
  setup(props) {
    const json = z.json().catch(null);
    return () => drawComposition(json.parse(props.tree), resolveDmsComponent);
  },
});
</script>
