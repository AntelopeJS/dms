<script setup lang="ts">
import RolePermissionLeaf from "./RolePermissionLeaf.vue";
import {
  childrenElementId,
  countSelected,
  hasChildren,
  type PermissionRowContext,
} from "./role-permissions";
import type { RolePermissionNode } from "./role-types";

interface RolePermissionBranchProps {
  /** The rows of this level: the children of an open area or row. */
  nodes: RolePermissionNode[];
  /** Nesting below the area, for `aria-level`. */
  level: number;
  context: PermissionRowContext;
}

const props = defineProps<RolePermissionBranchProps>();

function isExpanded(node: RolePermissionNode): boolean {
  return props.context.expanded.has(node.id);
}
</script>

<template>
  <!-- One level of the nested permission tree. A node with children is a
       collapsible row, closed until opened; its children are rendered only
       while it is open, behind an indentation guide (halved on phones, where
       eight levels of 24px left the deepest rows no room). -->
  <template v-for="node in props.nodes" :key="node.id">
    <div
      role="treeitem"
      :aria-level="props.level"
      :aria-expanded="hasChildren(node) ? isExpanded(node) : undefined"
    >
      <RolePermissionLeaf
        :node="node"
        :state="props.context.stateOf(node)"
        :change="props.context.changeOf(node.id)"
        :requires="props.context.requiresOf(node)"
        :auto-added-hint="props.context.autoAddedHintOf(node.id)"
        :disabled="props.context.isDisabled(node)"
        :disabled-hint="props.context.disabledHint"
        :count="
          hasChildren(node)
            ? countSelected(
                props.context.index,
                node.id,
                props.context.selection,
              )
            : undefined
        "
        :expanded="isExpanded(node)"
        :controls="hasChildren(node) ? childrenElementId(node.id) : undefined"
        :hidden-warnings="
          hasChildren(node) ? props.context.warningsBelowOf(node) : undefined
        "
        :expandable="hasChildren(node)"
        :gutter="!hasChildren(node)"
        @toggle="(checked) => props.context.toggle(node.id, checked)"
        @toggle-expanded="props.context.toggleExpanded(node.id)"
      />
      <div
        v-if="hasChildren(node) && isExpanded(node)"
        :id="childrenElementId(node.id)"
        role="group"
        class="border-default border-s-thin ms-4.25 ps-1.5 @max-md/editor:ms-2.25 @max-md/editor:ps-0.5"
      >
        <RolePermissionBranch
          :nodes="node.children ?? []"
          :level="props.level + 1"
          :context="props.context"
        />
      </div>
    </div>
  </template>
</template>
