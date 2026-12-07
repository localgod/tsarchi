import type { Child } from '../interfaces/Child.mjs';
import type { DeleteImpact } from '../interfaces/DeleteImpact.mjs';
import type { Element } from '../interfaces/Element.mjs';
import type { FolderKey, Model } from '../interfaces/Model.mjs';
import { isArchimateViewType } from '../constants/archimate-mappings.mjs';
import { deepCopy } from './Copy.mjs';
import type { ModelIndex } from './ModelIndex.mjs';
import { viewsShowing } from './ModelLookups.mjs';
import { removeViewChildren, removeViewConnections } from './ViewRemoval.mjs';

/** Whether a diagram child at any depth matches. */
const containsChild = (children: readonly Child[], matches: (child: Child) => boolean): boolean =>
  children.some(child => matches(child) || containsChild(child.child ?? [], matches));

/**
 * What deleting the elements, relationships and views with these ids removes, without changing the model: the same as
 * the deletes remove, including the relationships attached to a deleted one, transitively, and per remaining view the
 * diagram children and connections that go. The views that change are changed on copies, by the same functions the
 * deletes use. `folders` are the ids of the folders deleted with them, listed as given.
 */
export function deleteImpactOf(model: Model, index: ModelIndex, deleted: ReadonlySet<string>, folders: string[]): DeleteImpact {
  const relationshipIds = new Set<string>();
  const pending = [...deleted];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (index.element(id)?.folderKey === 'relations') relationshipIds.add(id);
    for (const relationship of index.relationshipsOf(id)) {
      if (relationshipIds.has(relationship.id)) continue;
      relationshipIds.add(relationship.id);
      pending.push(relationship.id);
    }
  }

  const elements: string[] = [];
  const views: string[] = [];
  for (const folderKey of Object.keys(model) as FolderKey[]) {
    if (folderKey === 'relations') continue;
    for (const element of model[folderKey].elements || []) {
      if (!deleted.has(element.id)) continue;
      (folderKey === 'diagrams' && isArchimateViewType(element.type) ? views : elements).push(element.id);
    }
  }
  const relationships = (model.relations.elements || []).filter(r => relationshipIds.has(r.id)).map(r => r.id);

  const elementIds = new Set(elements);
  const viewIds = new Set(views);
  const isDeletedReference = (child: Child) =>
    child.type === 'DiagramModelReference' && child.model !== undefined && viewIds.has(child.model);
  // Diagram objects and connections are only in the views the index lists; a reference to a deleted view can be in
  // any view, so those are looked for without copying them. Only the views that change are copied.
  const candidates = new Set(viewsShowing(index, [...elementIds, ...relationshipIds]));
  const viewObjects: DeleteImpact['viewObjects'] = [];
  for (const view of model.diagrams.elements || []) {
    if (viewIds.has(view.id)) continue;
    if (!candidates.has(view) && !(viewIds.size > 0 && containsChild(view.child ?? [], isDeletedReference))) continue;
    const copy: Element = { ...view, child: deepCopy(view.child ?? []) };
    const ids = new Set(
      removeViewConnections(
        copy,
        connection => connection.archimateRelationship !== undefined && relationshipIds.has(connection.archimateRelationship)
      )
    );
    const removedChildren = removeViewChildren(
      copy,
      child =>
        (child.type === 'DiagramObject' && child.archimateElement !== undefined && elementIds.has(child.archimateElement)) ||
        isDeletedReference(child)
    );
    for (const id of removedChildren) ids.add(id);
    if (ids.size > 0) viewObjects.push({ viewId: view.id, ids: [...ids] });
  }
  return { folders, elements, relationships, views, viewObjects };
}
