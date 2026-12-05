<script lang="ts">
import { defineComponent } from "vue";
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
    return () =>
      props.tree === undefined && props.uses !== undefined
        ? drawUnresolvedUse(props.uses)
        : drawComposition(props.tree, resolveDmsComponent);
  },
});
</script>
