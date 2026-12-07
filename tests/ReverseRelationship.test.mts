import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import { ConnectionTextPosition } from '../src/constants/archi-codes.mjs';
import { loadFile } from './helpers.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };
const fixture = 'tests/fixtures/roundtrip/connection-to-connection.archimate';

function model() {
  const archimate = new Archimate();
  archimate.upsertElement({ id: 'a', name: 'A', type: ArchimateType.ApplicationComponent });
  archimate.upsertElement({ id: 'b', name: 'B', type: ArchimateType.ApplicationComponent });
  archimate.upsertElement({ id: 'c', name: 'C', type: ArchimateType.ApplicationComponent });
  archimate.upsertRelationship({ id: 'flow', type: ArchimateType.FlowRelationship, source: 'a', target: 'b' });
  const viewId = archimate.createView('View').id;
  const objectA = archimate.addDiagramObject(viewId, 'a', bounds)!.id;
  const objectB = archimate.addDiagramObject(viewId, 'b', { ...bounds, x: 300 })!.id;
  const objectC = archimate.addDiagramObject(viewId, 'c', { ...bounds, x: 600 })!.id;
  const group = archimate.addGroup(viewId, 'Group', { ...bounds, y: 300 })!.id;
  const connection = archimate.addConnection(viewId, objectA, objectB, 'flow')!.id;
  return { archimate, viewId, objectA, objectB, objectC, group, connection };
}

/** The stored diagram child with the given id, at the top level of the view. */
function child(archimate: Archimate, viewId: string, id: string) {
  return archimate.getElement(viewId)!.child!.find(candidate => candidate.id === id)!;
}

describe('reverseRelationship', () => {
  it('swaps source and target, and reverses the view connections that show the relationship', () => {
    const { archimate, viewId, objectA, objectB, connection } = model();

    expect(archimate.reverseRelationship('flow')).toMatchObject({ id: 'flow', source: 'b', target: 'a' });

    expect(archimate.getRelationship('flow')).toMatchObject({ source: 'b', target: 'a' });
    expect(archimate.findRelationshipsForElement('b', 'source').map(r => r.id)).toEqual(['flow']);
    expect(child(archimate, viewId, objectA).sourceConnection).toBeUndefined();
    expect(child(archimate, viewId, objectA).targetConnections).toEqual([connection]);
    expect(child(archimate, viewId, objectB).sourceConnection).toEqual([
      expect.objectContaining({ id: connection, source: objectB, target: objectA, archimateRelationship: 'flow' }),
    ]);
    expect(child(archimate, viewId, objectB).targetConnections).toBeUndefined();
    expect(archimate.validateModel()).toEqual([]);
  });

  it('keeps the route and label of the connection', () => {
    const { archimate, viewId, objectA, objectB, connection } = model();
    const view = archimate.getElement(viewId)!;
    const stored = view.child!.find(candidate => candidate.id === objectA)!.sourceConnection![0];
    stored.bendpoints = [
      { startX: 10, startY: 0, endX: -290, endY: 0 },
      { startX: 20, startY: 50, endX: -280, endY: 50 },
    ];
    stored.textPosition = ConnectionTextPosition.Source;
    archimate.updateElement(viewId, { child: view.child });

    archimate.reverseRelationship('flow');

    const reversed = child(archimate, viewId, objectB).sourceConnection![0];
    expect(reversed.id).toBe(connection);
    expect(reversed.bendpoints).toEqual([
      { startX: -280, startY: 50, endX: 20, endY: 50 },
      { startX: -290, startY: 0, endX: 10, endY: 0 },
    ]);
    expect(reversed.textPosition).toBe(ConnectionTextPosition.Target);
  });

  it('saves a file that loads again with the reversed connections', () => {
    const { archimate, viewId, objectB, connection } = model();
    archimate.reverseRelationship('flow');

    const reloaded = Archimate.fromXml(archimate.toXml());

    expect(reloaded.validateModel()).toEqual([]);
    expect(child(reloaded, viewId, objectB).sourceConnection?.map(c => c.id)).toEqual([connection]);
  });

  it('moves connections attached to the reversed connection with it', async () => {
    const archimate = await loadFile(fixture);

    // The association from the assignment's connection to the contract moves onto the contract's object.
    expect(archimate.reverseRelationship('id-assignment-association')).toMatchObject({ source: 'id-contract', target: 'id-assignment' });
    expect(archimate.validateModel()).toEqual([]);
    // And back: it starts on the assignment's connection again, which lists it no more as a target connection.
    archimate.reverseRelationship('id-assignment-association');
    archimate.reverseRelationship('id-contract-association');
    expect(archimate.validateModel()).toEqual([]);
    const assignmentConnection = child(archimate, 'id-c2c-view', 'id-clerk-object').sourceConnection![0];
    expect(assignmentConnection.id).toBe('id-assignment-connection');
    expect(assignmentConnection.targetConnections).toBeUndefined();
    expect(Archimate.fromXml(archimate.toXml()).validateModel()).toEqual([]);
  });

  it('throws, leaving the model unchanged, when the reversed relationship is not allowed', async () => {
    const archimate = await loadFile(fixture);
    const before = archimate.toXml();

    expect(() => archimate.reverseRelationship('id-assignment')).toThrow(
      'Relationship "id-assignment" of type AssignmentRelationship is not allowed from BusinessRole "id-cashier" to BusinessActor "id-clerk".'
    );
    expect(archimate.toXml()).toBe(before);
  });

  it('returns null for an id that is not a relationship', () => {
    const { archimate, viewId } = model();

    expect(archimate.reverseRelationship('missing')).toBeNull();
    expect(archimate.reverseRelationship('a')).toBeNull();
    expect(archimate.reverseRelationship(viewId)).toBeNull();
  });
});

describe('changing the source or target of a relationship shown in a view', () => {
  it('updateElement and upsertRelationship reject an end that a view connection does not show, leaving the model unchanged', () => {
    const { archimate, connection } = model();
    const before = archimate.toXml();
    const message = `Relationship "flow" cannot change its target to "c": view connection "${connection}" in view`;

    expect(() => archimate.updateElement('flow', { target: 'c' })).toThrow(message);
    expect(() => archimate.upsertRelationship({ id: 'flow', type: ArchimateType.FlowRelationship, source: 'a', target: 'c' })).toThrow(
      message
    );
    expect(archimate.checkRelationship({ id: 'flow', type: ArchimateType.FlowRelationship, source: 'a', target: 'c' })).toEqual({
      code: 'view-connection-relationship-mismatch',
      message: expect.stringContaining(`shows it from an object that shows "b". Remove the connection first.`),
    });
    expect(archimate.toXml()).toBe(before);
  });

  it('points a swap of source and target to reverseRelationship', () => {
    const { archimate } = model();

    expect(() => archimate.updateElement('flow', { source: 'b', target: 'a' })).toThrow(
      'Use reverseRelationship to swap source and target.'
    );
    expect(() => archimate.upsertRelationship({ id: 'flow', type: ArchimateType.FlowRelationship, source: 'b', target: 'a' })).toThrow(
      'Use reverseRelationship to swap source and target.'
    );
  });

  it('accepts a change once the connection is removed, and changes that keep the ends', () => {
    const { archimate, viewId, connection } = model();

    expect(archimate.updateElement('flow', { name: 'Data', source: 'a' })).toMatchObject({ name: 'Data' });
    expect(archimate.upsertRelationship({ id: 'flow', type: ArchimateType.FlowRelationship, source: 'a', target: 'b' })).not.toBeNull();
    archimate.removeConnection(viewId, connection);
    expect(archimate.updateElement('flow', { target: 'c' })).toMatchObject({ target: 'c' });
    expect(archimate.validateModel()).toEqual([]);
  });

  it('does not check ends that show no concept', () => {
    const { archimate, viewId, objectA, group } = model();
    // A loaded file may draw the connection to a group, which shows no concept.
    const view = archimate.getElement(viewId)!;
    const stored = view.child!.find(candidate => candidate.id === objectA)!.sourceConnection![0];
    stored.target = group;
    archimate.updateElement(viewId, { child: view.child });

    expect(archimate.updateElement('flow', { target: 'c' })).toMatchObject({ target: 'c' });
  });
});
