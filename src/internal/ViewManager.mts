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

  /**
   * Adds a diagram object for a model element to a view, or into `options.parentId`: a group or an ArchiMate diagram
   * object in the view, at any depth, with `bounds` relative to it, at `options.index` among the parent's children
   * (default: the end) and with `options.id` (default: a generated id). Returns null when the view is not found; throws
   * when the element or the parent is not found, the parent cannot hold it, or the id or index is invalid.
   */
  addDiagramObject(
    viewId: string,
    elementId: string,
    bounds: Bounds,
    options?: DiagramObjectStyle & NewChildOptions
  ): ViewDiagramObject | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;

    const { parentId, id, index, ...style } = options ?? {};
    const owner = this.ownerFor(viewElement, parentId);
    const position = insertPosition(owner, index);
    const diagramObject = this.newDiagramObject(this.newId(id), elementId, bounds, style);
    insertChild(owner, diagramObject, position);
    this.index.addId(diagramObject.id);
    this.index.shown(elementId, viewElement.id);
    return toViewChild(diagramObject) as ViewDiagramObject;
  }

  /**
   * Creates a group in a view, or inside `options.parentId`: a group or an ArchiMate diagram object in the view, at any
   * depth, with `bounds` relative to it, as Archi allows, at `options.index` among the parent's children (default: the
   * end) and with `options.id` (default: a generated id). Like a group Archi creates, its text is left-aligned unless
   * `textAlignment` says otherwise. Returns null when the view is not found; throws when the parent is not found or
   * cannot hold a group, or the id or index is invalid.
   */
  addGroup(
    viewId: string,
    name: string,
    bounds: Bounds,
    options?: DiagramObjectStyle & NewChildOptions & { documentation?: string }
  ): ViewGroup | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;

    const { parentId, id, index, documentation, ...style } = options ?? {};
    const owner = this.ownerFor(viewElement, parentId);
    const position = insertPosition(owner, index);
    const group: Child = {
      id: this.newId(id),
      type: 'Group',
      name,
      bounds: { ...bounds },
      ...(documentation !== undefined && { documentation }),
    };
    applyDiagramObjectStyle(group, {
      ...style,
      textAlignment: style.textAlignment === undefined ? TextAlignment.Left : style.textAlignment,
    });
    insertChild(owner, group, position);
    this.index.addId(group.id);
    return toViewChild(group) as ViewGroup;
  }

  /**
   * Creates a note with `content` (none when empty) in an ArchiMate view, the only kind of view Archi offers notes on, or
   * inside `options.parentId`: a group or an ArchiMate diagram object in the view, at any depth, with `bounds` relative
   * to it, at `options.index` among the parent's children (default: the end) and with `options.id` (default: a generated
   * id). Like a note Archi creates, its text is left-aligned unless `textAlignment` says otherwise. Returns null when the
   * view is not found; throws when the view is not an ArchiMate view, the parent is not found or cannot hold a note, or
   * the id, index or a setting is invalid.
   */
  addNote(viewId: string, content: string, bounds: Bounds, options?: DiagramObjectStyle & NewChildOptions): ViewNote | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    if (viewElement.type !== 'ArchimateDiagramModel') {
      throw new Error(`View ${viewId} is a ${viewElement.type}; Archi has notes only on ArchiMate views`);
    }

    const { parentId, id, index, ...style } = options ?? {};
    const owner = this.ownerFor(viewElement, parentId);
    const position = insertPosition(owner, index);
    const note: Child = { id: this.newId(id), type: 'Note', bounds: { ...bounds }, ...(content !== '' && { content }) };
    applyDiagramObjectStyle(note, {
      ...style,
      textAlignment: style.textAlignment === undefined ? TextAlignment.Left : style.textAlignment,
    });
    insertChild(owner, note, position);
    this.index.addId(note.id);
    return toViewChild(note) as ViewNote;
  }

  /**
   * Creates a legend in an ArchiMate view, as a note named `options.name` (default "Legend") with the `legend` feature,
   * placed as `addNote` places a note. The legend settings left out take Archi's defaults. Returns null when the view is
   * not found; throws where `addNote` does, for an invalid legend setting, and for a setting of `DiagramObjectStyle`
   * that Archi does not offer on a legend.
   */
  addLegend(
    viewId: string,
    bounds: Bounds,
    options?: Partial<LegendOptions> & DiagramObjectStyle & NewChildOptions & { name?: string }
  ): ViewNote | null {
    const viewElement = this.findView(viewId);
    if (!viewElement) return null;
    if (viewElement.type !== 'ArchimateDiagramModel') {
      throw new Error(`View ${viewId} is a ${viewElement.type}; Archi has legends only on ArchiMate views`);
    }

    const { parentId, id, index, name, ...settings } = options ?? {};
    const entries = Object.entries(settings);
    const legend = Object.fromEntries(entries.filter(([key]) => legendOptionNames.has(key))) as Partial<LegendOptions>;
    const style = Object.fromEntries(entries.filter(([key]) => !legendOptionNames.has(key))) as DiagramObjectStyle;
    const refused = Object.keys(style).find(key => settingsNotOnLegend.has(key) && style[key as keyof DiagramObjectStyle] !== undefined);
    if (refused) throw new Error(`A legend has no ${refused}: Archi draws its text itself`);
    checkLegendOptions(legend);

    const owner = this.ownerFor(viewElement, parentId);
    const position = insertPosition(owner, index);
    const note: Child = {
      id: this.newId(id),
      type: 'Note',
      name: name ?? 'Legend',
      bounds: { ...bounds },
      features: new Map([[legendFeature, writeLegendOptions(mergeLegendOptions(legendDefaults, legend))]]),
    };
    applyDiagramObjectStyle(note, { ...style, textAlignment: TextAlignment.Left });
    insertChild(owner, note, position);
    this.index.addId(note.id);
    return toViewChild(note) as ViewNote;
  }

  /**
   * The settings of a legend at any depth in a view, with Archi's defaults for those its `legend` feature leaves out.
   * Returns null when the view or the object is not found, or the object is not a legend.
   */
  getLegendOptions(viewId: string, objectId: string): LegendOptions | null {
    const child = this.findInView(viewId, objectId);
    const value = child?.type === 'Note' ? child.features?.get(legendFeature) : undefined;
    return value === undefined ? null : readLegendOptions(value);
  }

  /**
   * Changes the settings of a legend at any depth in a view; the ones left out are not changed. Returns false when the
   * view or the object is not found; throws when the object is not a legend or a setting is invalid.
   */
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

  /**
   * Adds a reference to another view, `targetViewId`, to a view of any kind, or into `options.parentId`: any container
   * in the view (a group, an ArchiMate diagram object, a sketch sticky or a canvas block), as Archi allows, with
   * `bounds` relative to it, at `options.index` among the parent's children (default: the end) and with `options.id`
   * (default: a generated id). Returns null when the view is not found; throws when the target view is not found or is
   * the view itself, which Archi does not allow, the parent is not found or cannot hold it, or the id, index or a
   * setting is invalid.
   */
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
    const owner = this.ownerFor(viewElement, parentId, containerTypes);
    const position = insertPosition(owner, index);
    const reference: Child = { id: this.newId(id), type: 'DiagramModelReference', model: targetViewId, bounds: { ...bounds } };
    applyDiagramObjectStyle(reference, style);
    insertChild(owner, reference, position);
    this.index.addId(reference.id);
    return toViewChild(reference) as ViewReference;
  }

  /**
   * Creates a connection between two diagram objects in a view, or between an object and a connection (never two
   * connections on an ArchiMate view, which Archi refuses). With a relationship it is an ArchiMate connection, which
   * only an ArchiMate view can show. Without one it is the plain connection Archi draws between any objects: written
   * without xsi:type on an ArchiMate or sketch view, and as a `canvas:CanvasModelConnection` on a canvas. Its id is `options.id`, or a generated one.
   */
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

    if (relationshipId) {
      const relationship = this.findElementById(relationshipId);
      if (!relationship) {
        throw new Error(`Relationship with ID ${relationshipId} not found in model`);
      }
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

  /**
   * Changes the appearance and bounds of a diagram child of any kind. Every setting is checked before any is applied.
   */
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

  /**
   * Changes the appearance of a view connection at any depth. Every setting is checked before any is applied.
   */
  updateConnectionStyle(viewId: string, connectionId: string, style: ConnectionStyle): boolean {
    const viewElement = this.findView(viewId);
    if (!viewElement) return false;

    const connection = this.findConnection(this.childrenOf(viewElement), connectionId);
    if (!connection) return false;

    applyConnectionStyle(connection, style);
    return true;
  }

  /**
   * Removes a diagram child of any kind (diagram object, group, note, view reference, …) from a view, with the children
   * nested in it and every connection to or from any of them. With `options.keepChildren`, its children are kept and
   * moved to its parent instead (see `removeKeepingChildren`). Returns the ids of everything removed, empty when the view
   * or the child is not found.
   */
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

  /**
   * Removes several diagram children and connections from a view at once, removing the same as `removeDiagramObject`
   * and `removeConnection` for each id, in one pass over the view instead of one per id. Ids not found are skipped.
   * Returns the ids of everything removed, empty when the view or none of the ids is found.
   */
  removeFromView(viewId: string, ids: Iterable<string>, options?: { keepChildren?: boolean }): string[] {
    const viewElement = this.findView(viewId);
    if (!viewElement) return [];

    if (options?.keepChildren) {
      // One id after another, in the order given, as Archi deletes a selection while keeping children: a container
      // removed later in the list gets the children moved into it by an earlier one.
      const removedIds: string[] = [];
      for (const id of ids) {
        const removed = this.findChild(viewElement.child, id)
          ? this.removeKeepingChildren(viewElement, id)
          : removeViewConnections(viewElement, connection => connection.id === id);
        this.index.removeIds(removed);
        removedIds.push(...removed);
      }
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
    const { owner, index } = this.locateChild(viewElement, null, childId)!;
    const removed = owner.child![index];
    const { x, y } = removed.bounds;
    const children = removed.child ?? [];
    delete removed.child;
    for (const child of children) child.bounds = { ...child.bounds, x: child.bounds.x + x, y: child.bounds.y + y };
    owner.child!.push(...children);
    return removeViewChildren(viewElement, child => child === removed);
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

  private newDiagramObject(id: string, elementId: string, bounds: Bounds, style: DiagramObjectStyle): Child {
    // Verify the element exists in the model
    if (!this.findElementById(elementId)) {
      throw new Error(`Element with ID ${elementId} not found in model`);
    }
    const diagramObject: Child = {
      id,
      type: 'DiagramObject',
      archimateElement: elementId,
      bounds: { ...bounds },
    };
    applyDiagramObjectStyle(diagramObject, style);
    return diagramObject;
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

  private findElementById(elementId: string): Element | null {
    return this.index.element(elementId)?.element ?? null;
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
