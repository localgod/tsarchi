import type { Child } from '../interfaces/Child.mjs';
import type { Element } from '../interfaces/Element.mjs';
import type { FolderKey, Model } from '../interfaces/Model.mjs';
import type { Profile } from '../interfaces/Profile.mjs';
import type { Relationship } from '../interfaces/Relationship.mjs';
import type { ArchimateModelType, ArchimateRelationshipType } from '../constants/archimate-mappings.mjs';
import { allowedRelationshipTypes, elementTypeToFolderKey } from '../constants/archimate-mappings.mjs';
import type { ModelIndex } from './ModelIndex.mjs';
import { inModelOrder, matrixRelationshipTypes, viewsShowing } from './ModelLookups.mjs';
import { removeFromNestedFolders } from './NestedFolders.mjs';

/** Relationship fields only one relationship type has, with that type. A type change drops them from the others. */
const relationshipTypeFields = [
  ['accessType', 'AccessRelationship'],
  ['strength', 'InfluenceRelationship'],
  ['directed', 'AssociationRelationship'],
] as const satisfies readonly (readonly [keyof Element, ArchimateRelationshipType])[];

/** What a type change changes, worked out before anything is changed. */
export interface TypeChangePlan {
  type: ArchimateModelType;
  /** The stored concepts whose type changes, in model order. */
  concepts: Element[];
  /** The stored relationships that become Associations, in model order. */
  associations: Element[];
  /** The profile ids removed, by concept id, in model order. */
  profiles: Map<string, string[]>;
  /** The diagram objects whose figure is reset, by view, in model order. */
  figures: Map<Element, Child[]>;
}

/**
 * Why a relationship's type is not allowed between its ends, as `upsertRelationship` checks it, with the lookups to
 * see the concepts by; null when it is allowed.
 */
export type RelationshipTypeCheck = (
  relationship: { id: string; type: string },
  source: Element,
  target: Element,
  lookup: (id: string) => Element | undefined,
  relationshipsOf: (id: string) => Relationship[]
) => { message: string } | null;

/**
 * Why an element or relationship cannot change to this type, or null when it can. Archi does not change the type of
 * a Junction, or any concept into one, and keeps elements and relationships apart.
 */
export function typeChangeIssue(element: Element, folderKey: FolderKey, type: string): string | null {
  if (folderKey === 'diagrams') return `"${element.id}" is a view: only elements and relationships change type.`;
  if (element.type === 'Junction') return `Junction "${element.id}" cannot change its type.`;
  if (type === 'Junction') return `Element "${element.id}" cannot become a Junction.`;
  const isRelationship = folderKey === 'relations';
  if (isRelationship !== (elementTypeToFolderKey.get(type as ArchimateModelType) === 'relations')) {
    return `${isRelationship ? 'Relationship' : 'Element'} "${element.id}" cannot change to ${type}: elements and relationships cannot change into each other.`;
  }
  return null;
}

/**
 * Changes the types of a model's elements and relationships as Archi does, fixing what the new type breaks. A plan
 * works out every change first; applying it changes the model.
 */
export class TypeChange {
  constructor(
    private readonly model: Model,
    private readonly index: ModelIndex,
    private readonly profiles: readonly Profile[]
  ) {}

  /** The stored concepts `changeType` changes, in model order. Throws when one cannot change to the type. */
  concepts(ids: Iterable<string>, type: string): Element[] {
    const folderKey = elementTypeToFolderKey.get(type as ArchimateModelType);
    if (!folderKey || folderKey === 'diagrams') throw new Error(`Unknown element or relationship type "${type}".`);
    const concepts = new Set<Element>();
    for (const id of ids) {
      const entry = this.index.element(id);
      if (!entry || entry.element.type === type) continue;
      const issue = typeChangeIssue(entry.element, entry.folderKey, type);
      if (issue) throw new Error(issue);
      concepts.add(entry.element);
    }
    return inModelOrder(this.model, concepts);
  }

  /**
   * What changing these stored concepts to `type` changes. With `checkRelationship`, a relationship whose new type is
   * not allowed between its ends throws; the other relationships changed at the same time are seen with the new type.
   */
  plan(concepts: Element[], type: ArchimateModelType, checkRelationship?: RelationshipTypeCheck): TypeChangePlan {
    const changed = new Set(concepts.map(concept => concept.id));
    const lookup = (id: string): Element | undefined => {
      const element = this.index.element(id)?.element;
      return element && changed.has(id) ? { ...element, type } : element;
    };
    const relationshipsOf = (id: string): Relationship[] =>
      this.index
        .relationshipsOf(id)
        .map(relationship => (changed.has(relationship.id) ? ({ ...relationship, type } as Relationship) : relationship));

    if (checkRelationship) {
      for (const concept of concepts) {
        if (elementTypeToFolderKey.get(concept.type) !== 'relations') continue;
        const source = this.endpoint(concept.source!);
        const target = this.endpoint(concept.target!);
        if (!source || !target) {
          throw new Error(`Relationship "${concept.id}" cannot change its type: its ${source ? 'target' : 'source'} is not in the model.`);
        }
        const issue = checkRelationship({ id: concept.id, type }, lookup(source.id)!, lookup(target.id)!, lookup, relationshipsOf);
        if (issue) throw new Error(issue.message);
      }
    }

    const associations = new Set<Element>();
    for (const concept of concepts) {
      for (const relationship of this.index.relationshipsOf(concept.id)) {
        if (changed.has(relationship.id) || !matrixRelationshipTypes.has(relationship.type)) continue;
        const source = lookup(relationship.source);
        const target = lookup(relationship.target);
        const allowed = source && target ? allowedRelationshipTypes(source.type, target.type) : null;
        if (allowed && !allowed.includes(relationship.type)) associations.add(relationship);
      }
    }

    const profileTypes = new Map(this.profiles.map(profile => [profile.id, profile.conceptType]));
    const profiles = new Map<string, string[]>();
    const sortedAssociations = inModelOrder(this.model, associations);
    const associationIds = new Set(sortedAssociations.map(relationship => relationship.id));
    for (const concept of inModelOrder(this.model, new Set([...concepts, ...associations]))) {
      const newType = associationIds.has(concept.id) ? 'AssociationRelationship' : type;
      const removed = (concept.profiles ?? []).filter(id => {
        const conceptType = profileTypes.get(id);
        return conceptType !== undefined && conceptType !== newType;
      });
      if (removed.length > 0) profiles.set(concept.id, removed);
    }

    const elementIds = new Set(concepts.filter(concept => elementTypeToFolderKey.get(concept.type) !== 'relations').map(c => c.id));
    const figures = new Map<Element, Child[]>();
    const views = elementIds.size > 0 ? inModelOrder(this.model, new Set(viewsShowing(this.index, elementIds))) : [];
    for (const view of views) {
      const found: Child[] = [];
      const visit = (children: Child[]): void => {
        for (const child of children) {
          if (child.type === 'DiagramObject' && child.figure !== undefined && elementIds.has(child.archimateElement!)) found.push(child);
          visit(child.child ?? []);
        }
      };
      visit(view.child ?? []);
      if (found.length > 0) figures.set(view, found);
    }
    return { type, concepts, associations: sortedAssociations, profiles, figures };
  }

  /**
   * Applies a planned type change. Fields named in `keep` (those an `updateElement` patch sets) are left as they are.
   * Returns the stored changed concepts.
   */
  apply(plan: TypeChangePlan, keep: ReadonlySet<string> = new Set()): Element[] {
    const changed = plan.concepts.map(concept => this.setStoredType(concept.id, plan.type, plan.profiles.get(concept.id), keep));
    for (const relationship of plan.associations) {
      this.setStoredType(relationship.id, 'AssociationRelationship', plan.profiles.get(relationship.id), new Set());
    }
    for (const children of plan.figures.values()) for (const child of children) delete child.figure;
    return changed;
  }

  /** The element or relationship with this id, which a relationship can start or end on; views are not. */
  private endpoint(id: string): Element | undefined {
    const element = this.index.element(id)?.element;
    return element && elementTypeToFolderKey.get(element.type) !== 'diagrams' ? element : undefined;
  }

  /**
   * Gives a stored concept its new type, moving it to the type's folder when it is not in it, and removes the profiles
   * and the relationship fields the type does not have.
   */
  private setStoredType(id: string, type: ArchimateModelType, profiles: string[] | undefined, keep: ReadonlySet<string>): Element {
    const entry = this.index.element(id)!;
    const element = entry.element;
    const folder = this.model[entry.folderKey];
    if (profiles && !keep.has('profiles')) {
      const kept = (element.profiles ?? []).filter(profileId => !profiles.includes(profileId));
      if (kept.length > 0) element.profiles = kept;
      else delete element.profiles;
    }
    if (entry.folderKey === 'relations') {
      for (const [field, owner] of relationshipTypeFields) if (owner !== type && !keep.has(field)) delete element[field];
    }
    element.type = type;
    const folderKey = elementTypeToFolderKey.get(type)!;
    if (folderKey !== entry.folderKey) {
      folder.elements!.splice(folder.elements!.indexOf(element), 1);
      removeFromNestedFolders(folder.folders || [], new Set([id]));
      const nextFolder = this.model[folderKey];
      if (!nextFolder.elements) nextFolder.elements = [];
      nextFolder.elements.push(element);
    }
    this.index.replaced(entry.folderKey, folderKey, element);
    return element;
  }
}
