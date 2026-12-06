/**
 * What a delete removes, worked out without changing the model by `deleteImpact` and `deleteFolderImpact`. Folders,
 * elements, relationships and views are listed in model order.
 */
export interface DeleteImpact {
  /** The nested folders deleted: the folder and every folder below it. Empty unless a folder is deleted. */
  folders: string[];
  /** The elements deleted, and those in the Views folder that are not views. */
  elements: string[];
  /** The relationships deleted: those asked for and every relationship attached to a deleted one, transitively. */
  relationships: string[];
  /** The views deleted. */
  views: string[];
  /**
   * The diagram children and connections removed from the views that remain, per view: the diagram objects of
   * deleted elements, references to deleted views and connections of deleted relationships, with everything nested
   * in them and every connection to or from anything removed. Only views that lose something are listed.
   */
  viewObjects: { viewId: string; ids: string[] }[];
}
