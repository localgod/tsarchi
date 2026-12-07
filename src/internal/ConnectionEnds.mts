import type { Element } from '../interfaces/Element.mjs';
import type { Child } from '../interfaces/Child.mjs';
import type { SourceConnection } from '../interfaces/SourceConnection.mjs';
import { ConnectionTextPosition } from '../constants/archi-codes.mjs';
import { flattenConnections } from './ViewRemoval.mjs';

/** A diagram child or view connection, which view connections can start or end on. */
type ConnectionEnd = Child | SourceConnection;

/** Every diagram child and view connection of a view, by id, and the connections showing a relationship. */
function collectEnds(
  viewElement: Element,
  relationshipId: string
): { ends: Map<string, ConnectionEnd>; showing: { owner: ConnectionEnd; connection: SourceConnection }[] } {
  const ends = new Map<string, ConnectionEnd>();
  const showing: { owner: ConnectionEnd; connection: SourceConnection }[] = [];
  const visitConnections = (owner: ConnectionEnd) => {
    for (const connection of owner.sourceConnection ?? []) {
      ends.set(connection.id, connection);
      if (connection.archimateRelationship === relationshipId) showing.push({ owner, connection });
      visitConnections(connection);
    }
  };
  const visitChildren = (children: Child[]) => {
    for (const child of children) {
      ends.set(child.id, child);
      visitConnections(child);
      visitChildren(child.child ?? []);
    }
  };
  visitChildren(viewElement.child ?? []);
  return { ends, showing };
}

/** The concept a diagram child or view connection shows, if any. */
function shownConcept(end: ConnectionEnd | undefined): string | undefined {
  if (!end) return undefined;
  return 'archimateElement' in end ? end.archimateElement : (end as SourceConnection).archimateRelationship;
}

/**
 * The first view connection in a view that shows the relationship, but whose source or target object shows a concept
 * other than `source` or `target`. Ends that show no concept (notes, groups, plain connections) are not checked.
 */
export function mismatchedConnection(
  viewElement: Element,
  relationshipId: string,
  source: string,
  target: string
): { connection: SourceConnection; end: 'source' | 'target'; shown: string } | undefined {
  const { ends, showing } = collectEnds(viewElement, relationshipId);
  for (const { connection } of showing) {
    for (const [end, concept] of [
      ['source', source],
      ['target', target],
    ] as const) {
      const shown = shownConcept(ends.get(connection[end]));
      if (shown !== undefined && shown !== concept) return { connection, end, shown };
    }
  }
  return undefined;
}

/**
 * Reverses the view connections in a view that show the relationship, after the relationship's source and target were
 * swapped: each connection moves to its target object, which becomes its source, and its old source lists it as a
 * target connection instead. The line keeps its route and label: bendpoints run the other way, and a name drawn at the
 * source end is drawn at the target end. A connection whose target is missing from the view is left as it is. Throws,
 * without changing the view, when a connection would have to move onto a connection attached to it.
 * @param checkOnly Whether to only check that the connections can be reversed, leaving the view unchanged.
 */
export function reverseConnections(viewElement: Element, relationshipId: string, checkOnly = false): void {
  const { ends, showing } = collectEnds(viewElement, relationshipId);
  const moves = showing.flatMap(({ owner, connection }) => {
    const newOwner = ends.get(connection.target);
    if (!newOwner) return [];
    if (flattenConnections([connection]).includes(newOwner as SourceConnection)) {
      throw new Error(`View connection ${connection.id} ends on a connection attached to it and cannot be reversed`);
    }
    return [{ owner, newOwner, oldSource: ends.get(connection.source), connection }];
  });
  if (checkOnly) return;

  for (const { owner, newOwner, oldSource, connection } of moves) {
    const kept = (owner.sourceConnection ?? []).filter(candidate => candidate !== connection);
    if (kept.length > 0) owner.sourceConnection = kept;
    else delete owner.sourceConnection;
    newOwner.sourceConnection = [...(newOwner.sourceConnection ?? []), connection];

    const targetConnections = (newOwner.targetConnections ?? []).filter(id => id !== connection.id);
    if (targetConnections.length > 0) newOwner.targetConnections = targetConnections;
    else delete newOwner.targetConnections;
    if (oldSource) oldSource.targetConnections = [...(oldSource.targetConnections ?? []), connection.id];

    [connection.source, connection.target] = [connection.target, connection.source];
    // A bendpoint is stored as offsets from both ends, so the same points are listed from the other end.
    if (connection.bendpoints) {
      connection.bendpoints = connection.bendpoints
        .map(({ startX, startY, endX, endY }) => ({ startX: endX, startY: endY, endX: startX, endY: startY }))
        .reverse();
    }
    if (connection.textPosition === ConnectionTextPosition.Source) connection.textPosition = ConnectionTextPosition.Target;
    else if (connection.textPosition === ConnectionTextPosition.Target) connection.textPosition = ConnectionTextPosition.Source;
  }
}
