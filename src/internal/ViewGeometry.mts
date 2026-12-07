import type { Bounds } from '../interfaces/Bounds.mjs';
import type { Element } from '../interfaces/Element.mjs';
import type { Point } from '../interfaces/Point.mjs';
import type { ViewBendpoint, ViewConnection } from '../interfaces/View.mjs';

/** Looks up an element, relationship or view of the model by id. */
export type ConceptLookup = (id: string) => Element | undefined;

export type Box = Point & { width: number; height: number };

/**
 * A view connection, either as stored (`Child.sourceConnection`, with nested `sourceConnection`) or as `getView()`
 * returns it (`ViewConnection`, with `sourceConnections`). Only what the geometry reads.
 */
export interface GeometryConnection {
  id: string;
  source: string;
  target: string;
  bendpoints?: ViewBendpoint[];
  sourceConnection?: readonly GeometryConnection[];
  sourceConnections?: readonly GeometryConnection[];
}

/** A diagram child, either as stored (`Child`) or as `getView()` returns it (`ViewChild`). Only what the geometry reads. */
export interface GeometryChild {
  id: string;
  type: string;
  bounds: Bounds;
  archimateElement?: string;
  child?: readonly GeometryChild[];
  children?: readonly GeometryChild[];
  sourceConnection?: readonly GeometryConnection[];
  sourceConnections?: readonly GeometryConnection[];
}

const nestedChildren = (child: GeometryChild) => child.children ?? child.child ?? [];
const outgoing = (end: GeometryChild | GeometryConnection) => end.sourceConnections ?? end.sourceConnection ?? [];

/** Archi's default size of a diagram object that stores none (`-1`). */
export function defaultSize(child: Pick<GeometryChild, 'type'>, concept: Element | undefined): [number, number] {
  if (concept?.type === 'Junction') return [15, 15];
  switch (child.type) {
    case 'Group':
      return [400, 140];
    case 'Note':
      return [185, 80];
    default:
      return [120, 55];
  }
}

/** The size Archi draws a diagram child at: its stored size, or Archi's default where it stores none. */
export function drawnBox(child: GeometryChild, origin: Point, lookup: ConceptLookup): Box {
  const concept = child.archimateElement ? lookup(child.archimateElement) : undefined;
  const [defaultWidth, defaultHeight] = defaultSize(child, concept);
  return {
    x: origin.x + child.bounds.x,
    y: origin.y + child.bounds.y,
    width: child.bounds.width > 0 ? child.bounds.width : defaultWidth,
    height: child.bounds.height > 0 ? child.bounds.height : defaultHeight,
  };
}

/**
 * Positions on a view, absolute from its top left: where each diagram child is, and where Archi draws the bendpoints of
 * each connection. Archi stores bendpoint `i` of `n` as offsets from the reference points of both ends, and draws it
 * between the two, weighted `(i + 1) / (n + 1)` towards the target. The reference point of a diagram child is the
 * centre of its box in whole pixels, as Archi draws it. For a connection that ends on another connection, Archi
 * measures from the middle of that connection's drawn figure, label and arrow heads included, which a file does not
 * describe; the midpoint of its line is used instead.
 */
export class ViewGeometry<TConnection extends GeometryConnection = ViewConnection> {
  /** Absolute bounds of each diagram child, with Archi's default size where it stores none. */
  private readonly boxes = new Map<string, Box>();
  private readonly connectionsById = new Map<string, TConnection>();
  /** Midpoints of connections that other connections end on. */
  private readonly midpoints = new Map<string, Point>();

  /** `children` are the view's top-level children, stored or as `getView()` returns them; nested ones are read alike. */
  constructor(children: readonly GeometryChild[], lookup: ConceptLookup) {
    for (const child of children) this.addChild(child, { x: 0, y: 0 }, lookup);
  }

  /** Every connection of the view at any depth, connections that start on a connection after it. */
  get connections(): IterableIterator<TConnection> {
    return this.connectionsById.values();
  }

  connection(id: string): TConnection | undefined {
    return this.connectionsById.get(id);
  }

  /** The absolute bounds of a diagram child. */
  box(id: string): Box | undefined {
    return this.boxes.get(id);
  }

  /** The reference point of a connection's end: a diagram child's centre, or the midpoint of a connection's line. */
  centre(id: string, visiting = new Set<string>()): Point | undefined {
    const box = this.boxes.get(id);
    if (box) return { x: box.x + Math.trunc(box.width / 2), y: box.y + Math.trunc(box.height / 2) };
    const cached = this.midpoints.get(id);
    if (cached) return cached;
    const connection = this.connectionsById.get(id);
    if (!connection || visiting.has(id)) return undefined;
    visiting.add(id);
    const ends = this.ends(connection, visiting);
    if (!ends) return undefined;
    const midpoint = polylineMidpoint([ends.source, ...bendpointPositions(connection.bendpoints ?? [], ends), ends.target]);
    this.midpoints.set(id, midpoint);
    return midpoint;
  }

  /** Where Archi draws the bendpoints of a connection, or undefined when an end cannot be placed. */
  bendpointPositions(connection: GeometryConnection): Point[] | undefined {
    const ends = this.ends(connection);
    return ends && bendpointPositions(connection.bendpoints ?? [], ends);
  }

  /** The bendpoints Archi stores for a connection that bends at these absolute points, rounded to whole pixels. */
  toBendpoints(connection: GeometryConnection, points: readonly Point[]): ViewBendpoint[] | undefined {
    const ends = this.ends(connection);
    if (!ends) return undefined;
    const source = { x: Math.round(ends.source.x), y: Math.round(ends.source.y) };
    const target = { x: Math.round(ends.target.x), y: Math.round(ends.target.y) };
    return points.map(point => {
      const x = Math.round(point.x);
      const y = Math.round(point.y);
      return { startX: x - source.x, startY: y - source.y, endX: x - target.x, endY: y - target.y };
    });
  }

  private ends(connection: GeometryConnection, visiting?: Set<string>): { source: Point; target: Point } | undefined {
    const source = this.centre(connection.source, visiting);
    const target = this.centre(connection.target, visiting);
    return source && target ? { source, target } : undefined;
  }

  private addChild(child: GeometryChild, origin: Point, lookup: ConceptLookup): void {
    const box = drawnBox(child, origin, lookup);
    this.boxes.set(child.id, box);
    for (const connection of outgoing(child)) this.addConnection(connection as TConnection);
    for (const nested of nestedChildren(child)) this.addChild(nested, box, lookup);
  }

  private addConnection(connection: TConnection): void {
    this.connectionsById.set(connection.id, connection);
    for (const nested of outgoing(connection)) this.addConnection(nested as TConnection);
  }
}

function bendpointPositions(list: readonly ViewBendpoint[], { source, target }: { source: Point; target: Point }): Point[] {
  return list.map((b, i) => {
    const weight = (i + 1) / (list.length + 1);
    return {
      x: (1 - weight) * (source.x + b.startX) + weight * (target.x + b.endX),
      y: (1 - weight) * (source.y + b.startY) + weight * (target.y + b.endY),
    };
  });
}

function polylineMidpoint(points: Point[]): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] && lengths[i] > 0) {
      const t = remaining / lengths[i];
      return { x: points[i].x + t * (points[i + 1].x - points[i].x), y: points[i].y + t * (points[i + 1].y - points[i].y) };
    }
    remaining -= lengths[i];
  }
  return points[0];
}
