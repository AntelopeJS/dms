/** Options of the relation pickers `dms-input-relation` and `dms-input-cascader`. @packageDocumentation */
import type { ComponentInfoSerialized } from "../component";
import type { FormPropsSerialized } from "./form-types";
import type {
  FormContainerPageTexts,
  TableViewTabFilter,
} from "./table-view/options";

/**
 * Narrows a relation picker to the related rows matching another field of
 * the same form: the related table's `field` must equal the form's current
 * value of `from` (a ticket's site among its customer's sites).
 */
export interface RelationFilterBy {
  /**
   * Field of the related table to match. It must be filterable there
   * (`filterable: true` or `@Filter`): the search route honors only the
   * filters the related controller declares.
   */
  field: string;
  /** Id of the form field whose value the related `field` must equal. */
  from: string;
}

/** Options of a searchable picker of related rows, which `RelationType` builds. */
export interface RelationOptions {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /**
   * GET route listing the related rows as `{ results, total }`: the `select`
   * endpoint of the related data controller. The picker adds the text typed as
   * `search`. Takes the page URL tokens; the picker lists nothing while one has
   * no value.
   */
  searchUrl: string;
  /**
   * Lists only the related rows matching another field of the form. The
   * picker searches again when that field changes and clears a pick made
   * for its previous value. While it is empty, every row is offered.
   */
  filterBy?: RelationFilterBy;
  /**
   * Lists only the related rows meeting a fixed condition, sent like a tab's
   * filter (`filter_<accessorKey>=<mode>:<value>`). Ignored outside a form
   * (a filter's picker).
   */
  filter?: TableViewTabFilter;
  /** Several rows can be picked, and the value is the list of their values. */
  multiple?: boolean;
  /**
   * Picking the selected row again clears the value. On by default; ignored
   * with `multiple`, where a second pick always takes a row off the list.
   */
  deselectable?: boolean;
  /** Which field of a related row fills each part of the picker. */
  keyMapping?: {
    /** Field shown as the row's name. The picker reads `label` without it. */
    label?: string;
    /** Field stored as the value. The picker reads `value` without it. */
    value?: string;
    /**
     * Field holding the row's picture, an image URL or a stored image. Rows
     * show no picture without it.
     */
    avatar?: string;
    /**
     * Field that makes a row impossible to pick when it is truthy. The picker
     * reads `disabled` without it.
     */
    disabled?: string;
  };
  /**
   * The form the "Add new entry" entry opens to create a related row. The
   * entry shows only when this form has a `submitUrl` and the user holds one
   * of `addPermissionIds`.
   */
  addForm?: ComponentInfoSerialized<FormPropsSerialized>;
  /**
   * The `add` permission of each TableView mounted on the related
   * controller: the inline add form posts to their shared `new` route, which
   * any one of them grants. Without any, only a user holding every permission
   * (`*`) is offered the form.
   */
  addPermissionIds?: string[];
  /**
   * Title and description of the drawer the "add" entry opens.
   * `$`-prefixed: i18n keys. The title defaults to "New entry".
   */
  addFormTexts?: FormContainerPageTexts;
}

/**
 * Which field of a row fills each part of a cascader. The rows come as a flat
 * list, and the frontend rebuilds the tree from `value` and `parent`.
 */
export interface CascaderRelationKeyMapping {
  /** Field shown as the row's name, alone and in the path of its children. */
  label: string;
  /** Field stored as the value. */
  value: string;
  /**
   * Field holding the `value` of the parent row. A row with no parent, or whose
   * parent is not in the list, is a root.
   */
  parent: string;
  /**
   * Field that makes a row, and every row under it, impossible to pick when it
   * is truthy.
   */
  disabled?: string;
}

/**
 * Options of a picker over a table that references itself, shown as a tree,
 * which `CascaderRelationType` builds.
 */
export interface CascaderRelationOptions {
  /** i18n key with `$`, or a literal. "Select an item" without it. */
  placeholder?: string;
  /**
   * GET route listing the rows as `{ results, total }`: the `select` endpoint
   * of the related data controller. The picker reads the first 1,000 rows and
   * says so when there are more. Takes the page URL tokens; nothing is listed
   * while one has no value.
   */
  searchUrl: string;
  /** Several rows can be picked, and the value is the list of their values. */
  multiple?: boolean;
  /**
   * Picking the selected row again clears the value. On by default; ignored
   * with `multiple`, where a second pick always takes a row off the list.
   */
  deselectable?: boolean;
  keyMapping: CascaderRelationKeyMapping;
  /** Levels listed, a root being level 1. Deeper rows are left out. */
  maxDepth?: number;
  /** Only a row with no row listed under it can be picked. */
  leafOnly?: boolean;
}
