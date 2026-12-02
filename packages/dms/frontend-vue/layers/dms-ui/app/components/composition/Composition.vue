<script lang="ts">
import { defineComponent } from "vue";
import { drawComposition } from "../../build/composition/drawComposition";

export default defineComponent({
  props: {
    tree: { type: null, required: true },
  },
  setup(props) {
    return () => drawComposition(props.tree, resolveDmsComponent);
  },
});
</script>
