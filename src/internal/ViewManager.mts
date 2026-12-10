import type { View, ViewGroup, ViewDiagramObject, ViewConnection, ViewNote, ViewReference } from '../interfaces/View.mjs';
import type { Element } from '../interfaces/Element.mjs';
import type { Child } from '../interfaces/Child.mjs';
import type { SourceConnection } from '../interfaces/SourceConnection.mjs';
import type { Model } from '../interfaces/Model.mjs';
import type { Bounds } from '../interfaces/Bounds.mjs';
import { isArchimateViewType } from '../constants/archimate-mappings.mjs';
import { removeFromNestedFolders } from './NestedFolders.mjs';
import { deepCopy } from './Copy.mjs';
import { ModelIndex, viewChildIds } from './ModelIndex.mjs';
import { assertOptionalCode } from './Codes.mjs';
import { TextAlignment, Viewpoint } from '../constants/archi-codes.mjs';
import type { ConnectionStyle, DiagramObjectStyle } from '../interfaces/DiagramStyle.mjs';
import { applyConnectionStyle, applyDiagramObjectStyle } from './DiagramStyle.mjs';
import { toViewChild, toViewConnection } from './ViewChildMapper.mjs';
import { allSourceConnections, removeViewChildren, removeViewConnections } from './ViewRemoval.mjs';
import { copyView } from './ViewCopy.mjs';
import type { Folder } from '../interfaces/Folder.mjs';
import type { LegendOptions } from '../interfaces/LegendOptions.mjs';
import { checkLegendOptions, legendDefaults, legendFeature, mergeLegendOptions, readLegendOptions, writeLegendOptions } from './Legend.mjs';

/**
 * Diagram children that Archi lets contain others: ArchiMate diagram objects, groups, sketch stickies and canvas blocks.
 */
const containerTypes = new Set(['DiagramObject', 'Group', 'SketchModelSticky', 'CanvasModelBlock']);

/** The containers that can hold an ArchiMate element's diagram object: an ArchiMate diagram object or a group. */
const archimateContainerTypes = new Set(['DiagramObject', 'Group']);

/** The settings of `DiagramObjectStyle` that Archi does not offer on a legend, which draws its own text. */
const settingsNotOnLegend = new Set(['textAlignment', 'textPosition', 'borderType', 'imagePath', 'imagePosition', 'labelExpression']);

/** The keys of `LegendOptions`. */
const legendOptionNames = new Set(Object.keys(legendDefaults));

/** Where a new diagram child goes, and its id. */
type NewChildOptions = { parentId?: string; id?: string; index?: number };

/**
 * The position for a new child among `owner`'s children: `index`, or the end when it is undefined. Throws a RangeError
 * for an index outside 0 to the number of children, as `moveDiagramObject` does.
 */
function insertPosition(owner: Element | Child, index: number | undefined): number {
  const count = (owner.child ?? []).length;
  if (index === undefined) return count;
  if (!Number.isInteger(index) || index < 0 || index > count) {
    throw new RangeError(`index must be an integer from 0 to ${count}, got ${index}`);
  }
  return index;
}

function insertChild(owner: Element | Child, child: Child, position: number): void {
  (owner.child ??= []).splice(position, 0, child);
}

/** The style with the text left-aligned unless it sets `textAlignment`, as for a group or note Archi creates. */
function leftAlignedUnlessGiven(style: DiagramObjectStyle): DiagramObjectStyle {
  return { ...style, textAlignment: style.textAlignment === undefined ? TextAlignment.Left : style.textAlignment };
}

/** Throws a TypeError when the settings passed to an update method are not an object, as JavaScript callers can pass. */
function assertPatch(patch: unknown): void {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new TypeError(`settings must be an object, got ${patch === null ? 'null' : Array.isArray(patch) ? 'an array' : typeof patch}`);
  }
}

/** Throws when the view is not an ArchiMate view, the only kind Archi offers notes and legends on. */
function assertArchimateView(viewElement: Element, what: 'notes' | 'legends'): void {
  if (viewElement.type !== 'ArchimateDiagramModel') {
    throw new Error(`View ${viewElement.id} is a ${viewElement.type}; Archi has ${what} only on ArchiMate views`);
  }
}

/**
 * Creates, reads and edits views. Views are stored in the shape they have in the file (`Child`, with nested `child`,
 * `sourceConnection` and space-separated `targetConnections`), whether they were loaded or built here. The methods
 * return copies in the `View` shape, so change a view through these methods rather than through what they return.
 */
export class ViewManager {
  private model: Model;
  private generateUniqueId: () => string;
  /** Lookups by id, shared with the Archimate that owns the model; the methods below keep it current. */
  private index: ModelIndex;

  constructor(model: Model, generateUniqueId: () => string, index: ModelIndex) {
    this.model = model;
    this.generateUniqueId = generateUniqueId;
    this.index = index;
  }

  /**
   * Creates an empty ArchiMate view at the top level of the Views folder, with an optional viewpoint, background and
   * documentation, and returns it.
   */
  createView(
    name: string,
    options?: {
      viewpoint?: string;
      background?: number;
      documentation?: string;
    }
  ): View {
    assertOptionalCode('viewpoint', options?.viewpoint, Viewpoint);
    // No child list until something is added, as a view without children loads
    const element: Element = { id: this.generateUniqueId(), name, type: 'ArchimateDiagramModel' };
    if (options?.viewpoint !== undefined) element.viewpoint = options.viewpoint;
    if (options?.background !== undefined) element.background = options.background;
    if (options?.documentation !== undefined) element.documentation = options.documentation;

    if (!this.model.diagrams.elements) {
      this.model.diagrams.elements = [];
    }
    this.model.diagrams.elements.push(element);
    this.index.added('diagrams', element);

    return this.elementToView(element);
  }

  /**
   * Retrieves a view by ID
   */
  getView(viewId: string): View | null {
    const viewElement = this.findView(viewId);
    return viewElement ? this.elementToView(viewElement) : null;
  }

  /**
   * Lists all views in the model (ArchiMate, sketch and canvas), optionally only those of one type
   */
  listViews(options?: { type?: View['type'] }): View[] {
    if (options?.type !== undefined && !isArchimateViewType(options.type)) {
      throw new Error(`Unknown view type "${options.type}".`);
    }
    if (!this.model.diagrams.elements) return [];

    return this.model.diagrams.elements
      .filter(el => isArchimateViewType(el.type) && (options?.type === undefined || el.type === options.type))
      .map(el => this.elementToView(el));
  }

  /** `Archimate.addDiagramObject`, where it is documented. */
  addDiagramObject(
    viewId: string,
    elementId: string,
    bounds: Bounds,
    options?: DiagramObjectStyle & NewChildOptions
  ): ViewDiagramObject | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;

    const { parentId, id, index, ...style } = options ?? {};
    this.assertElement(elementId);
    const diagramObject = this.placeChild(
      viewElement,
      { type: 'DiagramObject', archimateElement: elementId, bounds: { ...bounds } },
      { parentId, id, index },
      style
    );
    this.index.shown(elementId, viewElement.id);
    return toViewChild(diagramObject) as ViewDiagramObject;
  }

  /** `Archimate.addGroup`, where it is documented. */
  addGroup(
    viewId: string,
    name: string,
    bounds: Bounds,
    options?: DiagramObjectStyle & NewChildOptions & { documentation?: string }
  ): ViewGroup | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;

    const { parentId, id, index, documentation, ...style } = options ?? {};
    const group = this.placeChild(
      viewElement,
      { type: 'Group', name, bounds: { ...bounds }, ...(documentation !== undefined && { documentation }) },
      { parentId, id, index },
      leftAlignedUnlessGiven(style)
    );
    return toViewChild(group) as ViewGroup;
  }

  /** `Archimate.addNote`, where it is documented. */
  addNote(viewId: string, content: string, bounds: Bounds, options?: DiagramObjectStyle & NewChildOptions): ViewNote | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    assertArchimateView(viewElement, 'notes');

    const { parentId, id, index, ...style } = options ?? {};
    const note = this.placeChild(
      viewElement,
      { type: 'Note', bounds: { ...bounds }, ...(content !== '' && { content }) },
      { parentId, id, index },
      leftAlignedUnlessGiven(style)
    );
    return toViewChild(note) as ViewNote;
  }

  /** `Archimate.addLegend`, where it is documented. */
  addLegend(
    viewId: string,
    bounds: Bounds,
    options?: Partial<LegendOptions> & DiagramObjectStyle & NewChildOptions & { name?: string }
  ): ViewNote | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    assertArchimateView(viewElement, 'legends');

    const { parentId, id, index, name, ...settings } = options ?? {};
    const entries = Object.entries(settings);
    const legend = Object.fromEntries(entries.filter(([key]) => legendOptionNames.has(key))) as Partial<LegendOptions>;
    const style = Object.fromEntries(entries.filter(([key]) => !legendOptionNames.has(key))) as DiagramObjectStyle;
    const refused = Object.keys(style).find(key => settingsNotOnLegend.has(key) && style[key as keyof DiagramObjectStyle] !== undefined);
    if (refused) throw new Error(`A legend has no ${refused}: Archi draws its text itself`);
    checkLegendOptions(legend);

    const note = this.placeChild(
      viewElement,
      {
        type: 'Note',
        name: name ?? 'Legend',
        bounds: { ...bounds },
        features: new Map([[legendFeature, writeLegendOptions(mergeLegendOptions(legendDefaults, legend))]]),
      },
      { parentId, id, index },
      { ...style, textAlignment: TextAlignment.Left }
    );
    return toViewChild(note) as ViewNote;
  }

  /** `Archimate.getLegendOptions`, where it is documented. */
  getLegendOptions(viewId: string, objectId: string): LegendOptions | null {
    const child = this.findInView(viewId, objectId);
    const value = child?.type === 'Note' ? child.features?.get(legendFeature) : undefined;
    return value === undefined ? null : readLegendOptions(value);
  }

  /** `Archimate.setLegendOptions`, where it is documented. */
  setLegendOptions(viewId: string, objectId: string, options: Partial<LegendOptions>): boolean {
    const legend = this.findInView(viewId, objectId);
    if (!legend) return false;
    const value = legend.type === 'Note' ? legend.features?.get(legendFeature) : undefined;
    if (value === undefined) throw new Error(`Diagram object ${objectId} is not a legend`);
    checkLegendOptions(options);
    legend.features!.set(legendFeature, writeLegendOptions(mergeLegendOptions(readLegendOptions(value), options)));
    return true;
  }

  /** A diagram child at any depth in a view, or null when the view or the child is not found. */
  private findInView(viewId: string, objectId: string): Child | null {
    const viewElement = this.findView(viewId);
    return viewElement && this.findChild(this.childrenOf(viewElement), objectId);
  }

  /** `Archimate.addViewReference`, where it is documented. */
  addViewReference(
    viewId: string,
    targetViewId: string,
    bounds: Bounds,
    options?: DiagramObjectStyle & NewChildOptions
  ): ViewReference | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    if (targetViewId === viewElement.id) throw new Error(`View ${viewId} cannot reference itself`);
    if (!this.findView(targetViewId)) throw new Error(`View with ID ${targetViewId} not found in model`);

    const { parentId, id, index, ...style } = options ?? {};
    const reference = this.placeChild(
      viewElement,
      { type: 'DiagramModelReference', model: targetViewId, bounds: { ...bounds } },
      { parentId, id, index },
      style,
      containerTypes
    );
    return toViewChild(reference) as ViewReference;
  }

  /** `Archimate.addConnection`, where it is documented. */
  addConnection(
    viewId: string,
    sourceObjectId: string,
    targetObjectId: string,
    relationshipId?: string,
    options?: ConnectionStyle & { id?: string }
  ): ViewConnection | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    if (relationshipId !== undefined && viewElement.type !== 'ArchimateDiagramModel') {
      throw new Error(`View ${viewId} is a ${viewElement.type}; only an ArchiMate view can show a relationship`);
    }

    const children = this.childrenOf(viewElement);
    const source = this.findEnd(children, sourceObjectId);
    const target = this.findEnd(children, targetObjectId);

    if (!source || !target) {
      throw new Error('Source or target diagram object or connection not found in view');
    }
    // Archi does not let an ArchiMate view draw a connection from one connection to another.
    if (source.isConnection && target.isConnection && viewElement.type === 'ArchimateDiagramModel') {
      throw new Error(`A connection cannot go from connection ${sourceObjectId} to connection ${targetObjectId} on an ArchiMate view`);
    }

    if (relationshipId !== undefined) {
      const entry = this.index.element(relationshipId);
      if (!entry) throw new Error(`Relationship with ID ${relationshipId} not found in model`);
      if (entry.folderKey !== 'relations') {
        throw new Error(`${relationshipId} is a ${entry.element.type}, not a relationship; a connection can only show a relationship`);
      }
      const relationship = entry.element;
      // The connection's ends must show the relationship's ends, as Archi requires.
      if (source.concept !== relationship.source) {
        throw new Error(
          `Source object ${sourceObjectId} does not show the source ${relationship.source} of relationship ${relationshipId}`
        );
      }
      if (target.concept !== relationship.target) {
        throw new Error(
          `Target object ${targetObjectId} does not show the target ${relationship.target} of relationship ${relationshipId}`
        );
      }
    }

    const { id, ...style } = options ?? {};
    const connection: SourceConnection = {
      id: this.newId(id),
      ...connectionType(viewElement.type, relationshipId),
      source: sourceObjectId,
      target: targetObjectId,
      ...(relationshipId !== undefined && { archimateRelationship: relationshipId }),
    };
    applyConnectionStyle(connection, style);

    // A connection that starts on a connection is stored inside it, as Archi writes it.
    source.end.sourceConnection = [...(source.end.sourceConnection ?? []), connection];
    target.end.targetConnections = [...(target.end.targetConnections ?? []), connection.id];
    this.index.addId(connection.id);
    this.index.shown(relationshipId, viewElement.id);

    return toViewConnection(connection);
  }

  /** `Archimate.updateDiagramObjectStyle`, where it is documented. */
  updateDiagramObjectStyle(viewId: string, objectId: string, style: DiagramObjectStyle & { bounds?: Bounds }): boolean {
    const viewElement = this.findView(viewId);
    if (!viewElement) return false;

    const diagramObject = this.findChild(this.childrenOf(viewElement), objectId);
    if (!diagramObject) return false;

    const { bounds, ...rest } = style;
    applyDiagramObjectStyle(diagramObject, rest);
    if (bounds) diagramObject.bounds = { ...bounds };
    return true;
  }

  /** `Archimate.updateGroup`, where it is documented. */
  updateGroup(viewId: string, groupId: string, patch: { name?: string; documentation?: string | null }): boolean {
    assertPatch(patch);
    const group = this.findInView(viewId, groupId);
    if (!group) return false;
    if (group.type !== 'Group') throw new Error(`Diagram object ${groupId} is a ${group.type}, not a group`);
    const { name, documentation } = patch;
    if (name !== undefined && typeof name !== 'string') throw new TypeError(`name must be a string, got ${typeof name}`);
    if (documentation !== undefined && documentation !== null && typeof documentation !== 'string') {
      throw new TypeError(`documentation must be a string or null, got ${typeof documentation}`);
    }

    if (name !== undefined) group.name = name;
    if (documentation === null || documentation === '') delete group.documentation;
    else if (documentation !== undefined) group.documentation = documentation;
    return true;
  }

  /** `Archimate.updateNote`, where it is documented. */
  updateNote(viewId: string, noteId: string, patch: { content?: string }): boolean {
    assertPatch(patch);
    const note = this.findInView(viewId, noteId);
    if (!note) return false;
    if (note.type !== 'Note') throw new Error(`Diagram object ${noteId} is a ${note.type}, not a note`);
    if (note.features?.has(legendFeature))
      throw new Error(`Diagram object ${noteId} is a legend, which has no content: Archi draws its text itself`);
    const { content } = patch;
    if (content === undefined) return true;
    if (typeof content !== 'string') throw new TypeError(`content must be a string, got ${typeof content}`);

    if (content === '') delete note.content;
    else note.content = content;
    return true;
  }

  /** `Archimate.updateConnectionStyle`, where it is documented. */
  updateConnectionStyle(viewId: string, connectionId: string, style: ConnectionStyle): boolean {
    const viewElement = this.findView(viewId);
    if (!viewElement) return false;

    const connection = this.findConnection(this.childrenOf(viewElement), connectionId);
    if (!connection) return false;

    applyConnectionStyle(connection, style);
    return true;
  }

  /** `Archimate.removeDiagramObject`, where it is documented. */
  removeDiagramObject(viewId: string, diagramObjectId: string, options?: { keepChildren?: boolean }): string[] {
    const viewElement = this.findView(viewId);
    if (!viewElement || !this.findChild(viewElement.child ?? [], diagramObjectId)) return [];

    const removedIds = options?.keepChildren
      ? this.removeKeepingChildren(viewElement, diagramObjectId)
      : removeViewChildren(viewElement, child => child.id === diagramObjectId);
    this.index.removeIds(removedIds);
    return [...removedIds];
  }

  /**
   * Removes a connection from a view, with the connections attached to it. Returns the ids of the removed connections,
   * empty when the view or the connection is not found.
   */
  removeConnection(viewId: string, connectionId: string): string[] {
    const viewElement = this.findView(viewId);
    if (!viewElement || !this.hasConnection(viewElement.child ?? [], connectionId)) return [];

    const removedIds = removeViewConnections(viewElement, connection => connection.id === connectionId);
    this.index.removeIds(removedIds);
    return [...removedIds];
  }

  /** `Archimate.removeFromView`, where it is documented. */
  removeFromView(viewId: string, ids: Iterable<string>, options?: { keepChildren?: boolean }): string[] {
    const viewElement = this.findView(viewId);
    if (!viewElement) return [];

    if (options?.keepChildren) {
      // The children are moved out one id after another, in the order given, as Archi deletes a selection while keeping
      // children: a container removed later in the list gets the children moved into it by an earlier one. Then one
      // pass over the view removes them all with their connections.
      const removedChildren = new Set<Child>();
      const connectionIds = new Set<string>();
      for (const id of ids) {
        const removed = this.moveOutChildren(viewElement, id);
        if (removed) removedChildren.add(removed);
        else connectionIds.add(id);
      }
      const removedIds = [
        ...(removedChildren.size > 0 ? removeViewChildren(viewElement, child => removedChildren.has(child)) : []),
        ...(connectionIds.size > 0 ? removeViewConnections(viewElement, connection => connectionIds.has(connection.id)) : []),
      ];
      this.index.removeIds(removedIds);
      return removedIds;
    }

    const idSet = new Set(ids);
    const removedIds = [
      ...removeViewChildren(viewElement, child => idSet.has(child.id)),
      ...removeViewConnections(viewElement, connection => idSet.has(connection.id)),
    ];
    this.index.removeIds(removedIds);
    return removedIds;
  }

  /**
   * Moves a diagram child of any kind to another parent in the same view: a container, or the view itself when
   * `parentId` is null. It goes at `options.index` among the parent's other children (default: the end), with `bounds`
   * relative to the new parent, and keeps its id, children, style and connections. Returns where it was, so a second
   * call puts it back exactly; null when the view, child or parent is not found, or the parent cannot contain it.
   * Throws a RangeError for an index outside 0 to the number of the parent's other children.
   */
  moveDiagramObject(
    viewId: string,
    diagramObjectId: string,
    parentId: string | null,
    bounds: Bounds,
    options?: { index?: number }
  ): { parentId: string | null; index: number } | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    const from = this.locateChild(viewElement, null, diagramObjectId);
    if (!from) return null;
    const moved = (from.owner.child ?? [])[from.index];

    let newOwner: Element | Child = viewElement;
    if (parentId !== null) {
      const parent = this.findChild(viewElement.child ?? [], parentId);
      // The parent must be a container, and not the moved child or anything nested in it.
      if (!parent || !containerTypes.has(parent.type) || parent === moved || this.findChild(moved.child, parentId)) return null;
      newOwner = parent;
    }

    const otherChildren = (newOwner.child ?? []).length - (newOwner === from.owner ? 1 : 0);
    const index = options?.index ?? otherChildren;
    if (!Number.isInteger(index) || index < 0 || index > otherChildren) {
      throw new RangeError(`index must be an integer from 0 to ${otherChildren}, got ${index}`);
    }

    const rest = (from.owner.child ?? []).filter((_, i) => i !== from.index);
    // A container left without children has no child list, as when it is loaded
    if (rest.length > 0) from.owner.child = rest;
    else delete from.owner.child;
    const siblings = newOwner.child ?? [];
    siblings.splice(index, 0, moved);
    newOwner.child = siblings;
    moved.bounds = { ...bounds };
    return { parentId: from.ownerId, index: from.index };
  }

  /**
   * Copies a view with everything drawn on it, as Archi's Duplicate does. The copy and every object in it get new ids,
   * and it refers to the same elements and relationships. It is added at the end of the original's folder, named
   * `options.name` or "<name> (copy)". Returns the copy, or null when there is no view with that id.
   */
  duplicateView(viewId: string, options?: { name?: string }): View | null {
    const original = this.findView(viewId);
    if (!original) return null;

    const reserved: string[] = [];
    const copy = copyView(original, () => {
      const id = this.generateUniqueId();
      // Reserve each id, so the ones generated for the rest of the copy differ from it.
      this.index.addId(id);
      reserved.push(id);
      return id;
    });
    copy.name = options?.name ?? `${original.name} (copy)`;

    this.model.diagrams.elements!.push(copy);
    const folder = findNestedFolder(this.model.diagrams.folders || [], viewId);
    if (folder) folder.elementIds = [...folder.elementIds!, copy.id];
    // The reserved ids are counted again, with the copy's place, when it is recorded as added.
    this.index.removeIds(reserved);
    this.index.added('diagrams', copy);
    return this.elementToView(copy);
  }

  /**
   * Removes a view from the model and from the nested folder that lists it.
   */
  deleteView(viewId: string): boolean {
    if (!this.model.diagrams.elements) return false;

    const index = this.model.diagrams.elements.findIndex(el => el.id === viewId);
    if (index === -1) return false;

    const [view] = this.model.diagrams.elements.splice(index, 1);
    removeFromNestedFolders(this.model.diagrams.folders || [], new Set([viewId]));
    this.index.removed([view], viewChildIds(view.child ?? []));
    return true;
  }

  // Private helper methods

  private findView(viewId: string): Element | null {
    const entry = this.index.element(viewId);
    return entry?.folderKey === 'diagrams' && isArchimateViewType(entry.element.type) ? entry.element : null;
  }

  /**
   * The view's top-level children, to read. A view without children has no child list, as when it is loaded.
   */
  private childrenOf(viewElement: Element): Child[] {
    return viewElement.child ?? [];
  }

  /**
   * Where a new diagram child goes: the view, or the child `parentId` when it is one of `types`. By default these are
   * the group and the ArchiMate diagram object, the containers Archi lets hold a group or an ArchiMate diagram object.
   * Throws when there is no such parent in the view.
   */
  private ownerFor(viewElement: Element, parentId: string | undefined, types = archimateContainerTypes): Element | Child {
    if (parentId === undefined) return viewElement;
    const parent = this.findChild(this.childrenOf(viewElement), parentId);
    if (!parent || !types.has(parent.type)) {
      const noun = types === archimateContainerTypes ? 'Group or diagram object' : 'Container';
      throw new Error(`${noun} with ID ${parentId} not found in view`);
    }
    return parent;
  }

  /**
   * Removes the diagram child `childId` but not its children, as Archi's "Delete from View (keep children)" does: they
   * move to the end of its parent's children (the view for a top-level child), in their order, with their position
   * shifted by the removed child's, so they stay where they were drawn. They keep their own children and connections;
   * only the removed child's connections, and those attached to them, go. Returns the ids of everything removed, the
   * child first.
   */
  private removeKeepingChildren(viewElement: Element, childId: string): Set<string> {
    const removed = this.moveOutChildren(viewElement, childId)!;
    return removeViewChildren(viewElement, child => child === removed);
  }

  /**
   * Moves the children of the diagram child `childId` to the end of its parent's children, shifted so they stay where
   * they were drawn, and returns the child, now without children, for the caller to remove. Null when the view has no
   * such child.
   */
  private moveOutChildren(viewElement: Element, childId: string): Child | null {
    const location = this.locateChild(viewElement, null, childId);
    if (!location) return null;
    const { owner, index } = location;
    const removed = owner.child![index];
    const { x, y } = removed.bounds;
    const children = removed.child ?? [];
    delete removed.child;
    for (const child of children) child.bounds = { ...child.bounds, x: child.bounds.x + x, y: child.bounds.y + y };
    owner.child!.push(...children);
    return removed;
  }

  /**
   * The id for a new diagram child or connection: the one given, or a generated one. Throws when the given id is empty
   * or already used in the model.
   */
  private newId(id: string | undefined): string {
    if (id === undefined) return this.generateUniqueId();
    if (!id || this.index.hasId(id)) throw new Error(`Id "${id}" is empty or already used in the model.`);
    return id;
  }

  /**
   * Finds a diagram child at any depth.
   */
  private findChild(children: Child[] | undefined, childId: string): Child | null {
    for (const child of children ?? []) {
      if (child.id === childId) return child;
      const found = this.findChild(child.child, childId);
      if (found) return found;
    }
    return null;
  }

  /**
   * Finds a diagram child at any depth below `owner` (a view or a diagram child): the object holding it in its `child`
   * list, that object's id (null for the view) and the child's index in that list.
   */
  private locateChild(
    owner: Element | Child,
    ownerId: string | null,
    childId: string
  ): { owner: Element | Child; ownerId: string | null; index: number } | null {
    const children = owner.child ?? [];
    const index = children.findIndex(child => child.id === childId);
    if (index >= 0) return { owner, ownerId, index };
    for (const child of children) {
      const found = this.locateChild(child, child.id, childId);
      if (found) return found;
    }
    return null;
  }

  /**
   * The connection with this id that starts on a child at any depth, or on a connection starting there.
   */
  private findConnection(children: Child[] | undefined, connectionId: string): SourceConnection | null {
    for (const child of children ?? []) {
      const connection = allSourceConnections(child).find(c => c.id === connectionId) ?? this.findConnection(child.child, connectionId);
      if (connection) return connection;
    }
    return null;
  }

  /**
   * A connection end at any depth: a diagram child or a view connection, with the element or relationship it shows.
   */
  private findEnd(
    children: Child[],
    id: string
  ): { end: Child | SourceConnection; concept: string | undefined; isConnection: boolean } | null {
    const child = this.findChild(children, id);
    if (child) return { end: child, concept: child.archimateElement, isConnection: false };
    const connection = this.findConnection(children, id);
    return connection ? { end: connection, concept: connection.archimateRelationship, isConnection: true } : null;
  }

  private hasConnection(children: Child[] | undefined, connectionId: string): boolean {
    return this.findConnection(children, connectionId) !== null;
  }

  /** Throws when the id is not an element of the model, which a diagram object can show. */
  private assertElement(elementId: string): void {
    const entry = this.index.element(elementId);
    if (!entry) throw new Error(`Element with ID ${elementId} not found in model`);
    if (entry.folderKey === 'relations' || entry.folderKey === 'diagrams') {
      throw new Error(`${elementId} is a ${entry.element.type}, not an element; a diagram object can only show an element`);
    }
  }

  /**
   * Adds a new diagram child to the view, or into `place.parentId` when it is one of `containers`, at `place.index`
   * among its siblings and with the id `place.id` or a generated one, with the appearance settings of `style`. Every
   * check runs before anything is changed. Returns the stored child.
   */
  private placeChild(
    viewElement: Element,
    child: Omit<Child, 'id'>,
    place: NewChildOptions,
    style: DiagramObjectStyle,
    containers = archimateContainerTypes
  ): Child {
    const owner = this.ownerFor(viewElement, place.parentId, containers);
    const position = insertPosition(owner, place.index);
    const stored: Child = { id: this.newId(place.id), ...child };
    applyDiagramObjectStyle(stored, style);
    insertChild(owner, stored, position);
    this.index.addId(stored.id);
    return stored;
  }

  private elementToView(element: Element): View {
    const { type } = element;
    if (!isArchimateViewType(type)) {
      throw new Error(`Element ${element.id} has type ${type}, which is not a view type`);
    }
    const view: View = {
      id: element.id,
      name: element.name,
      type,
      documentation: element.documentation,
      children: (element.child ?? []).map(toViewChild),
    };
    if (element.properties !== undefined) view.properties = element.properties.map(property => ({ ...property }));
    if (element.viewpoint !== undefined) view.viewpoint = element.viewpoint;
    if (element.background !== undefined) view.background = element.background;
    if (element.connectionRouterType !== undefined) view.connectionRouterType = element.connectionRouterType;
    if (element.features !== undefined) view.features = new Map(element.features);
    if (element.unrecognized !== undefined) view.unrecognized = deepCopy(element.unrecognized);
    return view;
  }
}

/**
 * The nested folder, at any depth, that lists the element.
 */
function findNestedFolder(folders: Folder[], elementId: string): Folder | undefined {
  for (const folder of folders) {
    if (folder.elementIds?.includes(elementId)) return folder;
    const found = findNestedFolder(folder.folders || [], elementId);
    if (found) return found;
  }
  return undefined;
}

/**
 * The type of a new view connection, as Archi creates it. One that shows a relationship is `archimate:Connection`.
 * Archi writes a plain one on an ArchiMate or sketch view without xsi:type; tsarchi reads that as `Connection` with
 * `implicitType`. A canvas has its own `canvas:CanvasModelConnection`.
 */
function connectionType(viewType: string, relationshipId: string | undefined): Pick<SourceConnection, 'type' | 'implicitType'> {
  if (relationshipId !== undefined) return { type: 'Connection' };
  if (viewType === 'CanvasModel') return { type: 'CanvasModelConnection' };
  return { type: 'Connection', implicitType: true };
}
