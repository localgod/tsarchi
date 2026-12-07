import type { Element } from '../interfaces/Element.mjs';
import type { FolderKey, Model } from '../interfaces/Model.mjs';
import type { ModelIndex } from './ModelIndex.mjs';
import { relationshipMatrixKeys } from './relationships-matrix.mjs';

/** Relationship types the relationships matrix has rules for. */
export const matrixRelationshipTypes: ReadonlySet<string> = new Set(Object.values(relationshipMatrixKeys));

/** The elements, relationships and views in the set, in model order. */
export function inModelOrder(model: Model, elements: ReadonlySet<Element>): Element[] {
  if (elements.size === 0) return [];
  return (Object.keys(model) as FolderKey[]).flatMap(folderKey =>
    (model[folderKey].elements || []).filter(element => elements.has(element))
  );
}

/** The stored views that may show any of the elements or relationships, by the index: each once, in no set order. */
export function viewsShowing(index: ModelIndex, conceptIds: Iterable<string>): Element[] {
  const views = new Set<Element>();
  for (const conceptId of conceptIds) {
    for (const viewId of index.viewsShowing(conceptId)) {
      const entry = index.element(viewId);
      if (entry?.folderKey === 'diagrams') views.add(entry.element);
    }
  }
  return [...views];
}
