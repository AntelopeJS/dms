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
    /** The custom component a mockup's Composition is built by on the real page: read by page_verify, never drawn. */
    builtBy: { type: Object, default: undefined },
  },
  setup(props) {
    return () =>
      props.tree === undefined && props.uses !== undefined
        ? drawUnresolvedUse(props.uses)
        : drawComposition(props.tree, resolveDmsComponent);
  },
});
</script>
