import { describe, expect, it } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import { archimateToSchema } from '../src/internal/SchemaAccess.mjs';
import type { ViewChild } from '../src/interfaces/ViewChild.mjs';
import { collectById, loadFile } from './helpers.mjs';

const connectionToConnection = 'tests/fixtures/roundtrip/connection-to-connection.archimate';
const nestedDiagramObjects = 'tests/fixtures/roundtrip/nested-diagram-objects.archimate';

describe('removeDiagramObject', () => {
  it('should remove the object, its nested objects and their connections, and keep the elements and relationships', async () => {
    const archimate = await loadFile(nestedDiagramObjects);

    const removed = archimate.removeDiagramObject('id-nested-view', 'id-portal-object');

    expect(removed[0]).toBe('id-portal-object');
    expect(new Set(removed)).toEqual(
      new Set(['id-portal-object', 'id-api-object', 'id-deep-portal-object', 'id-api-to-db', 'id-note-to-api', 'id-note-to-connection'])
    );
    expect(archimate.validateModel()).toEqual([]);
    expect(archimate.getElement('id-portal')).not.toBeNull();
    expect(archimate.getElement('id-api')).not.toBeNull();
    expect(archimate.getRelationship('id-rel-api-db')).not.toBeNull();

    const saved = collectById(archimateToSchema(archimate));
    for (const id of removed) expect(saved.has(id)).toBe(false);
    expect(saved.get('id-db-object')?.['@_targetConnections']).toBe('id-note-to-db');
    // The note keeps its one remaining connection, in the array it was loaded in.
    expect(saved.get('id-note')?.sourceConnection).toMatchObject([{ '@_id': 'id-note-to-db' }]);
  });

  it('should remove a group with everything in it', async () => {
    const archimate = await loadFile(nestedDiagramObjects);

    expect(new Set(archimate.removeDiagramObject('id-nested-view', 'id-group'))).toEqual(
      new Set(['id-group', 'id-group-api-object', 'id-group-portal-object'])
    );
    expect(archimate.validateModel()).toEqual([]);
    expect(archimate.hasId('id-group-api-object')).toBe(false);
  });

  it('should remove an object nested at any depth and only that one of the objects showing its element', async () => {
    const archimate = await loadFile(nestedDiagramObjects);

    expect(archimate.removeDiagramObject('id-nested-view', 'id-nested-portal-object')).toEqual([
      'id-nested-portal-object',
      'id-server-to-portal',
    ]);

    expect(archimate.validateModel()).toEqual([]);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.get('id-server-object')).not.toHaveProperty('child');
    expect(saved.get('id-server-object')).not.toHaveProperty('sourceConnection');
    expect(saved.has('id-portal-object')).toBe(true);
    expect(saved.has('id-deep-portal-object')).toBe(true);
  });

  it('should remove a note and the connections drawn from it', async () => {
    const archimate = await loadFile(nestedDiagramObjects);

    expect(archimate.removeDiagramObject('id-nested-view', 'id-note')).toEqual([
      'id-note',
      'id-note-to-api',
      'id-note-to-connection',
      'id-note-to-db',
    ]);

    expect(archimate.validateModel()).toEqual([]);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.get('id-api-object')).not.toHaveProperty('@_targetConnections');
    expect(saved.get('id-api-to-db')).not.toHaveProperty('@_targetConnections');
    expect(saved.get('id-db-object')?.['@_targetConnections']).toBe('id-api-to-db');
  });

  it('should remove connections attached to a connection of the removed object', async () => {
    const archimate = await loadFile(connectionToConnection);

    expect(new Set(archimate.removeDiagramObject('id-c2c-view', 'id-cashier-object'))).toEqual(
      new Set(['id-cashier-object', 'id-assignment-connection', 'id-assignment-association-connection', 'id-contract-connection'])
    );

    expect(archimate.validateModel()).toEqual([]);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.get('id-clerk-object')).not.toHaveProperty('sourceConnection');
    expect(saved.get('id-contract-object')).not.toHaveProperty('sourceConnection');
    expect(saved.get('id-contract-object')).not.toHaveProperty('@_targetConnections');
    expect(archimate.listRelationships()).toHaveLength(3);
  });

  it('should remove a diagram object added in code, with its connection', () => {
    const archimate = new Archimate();
    const a = archimate.upsertElement({ name: 'A', type: 'BusinessActor' });
    const b = archimate.upsertElement({ name: 'B', type: 'BusinessRole' });
    const relationship = archimate.upsertRelationship({ type: 'AssignmentRelationship', source: a.id, target: b.id });
    const view = archimate.createView('View');
    const aObject = archimate.addDiagramObject(view.id, a.id, { x: 0, y: 0, width: 120, height: 55 })!;
    const bObject = archimate.addDiagramObject(view.id, b.id, { x: 200, y: 0, width: 120, height: 55 })!;
    const connection = archimate.addConnection(view.id, aObject.id, bObject.id, relationship.id)!;

    expect(archimate.removeDiagramObject(view.id, bObject.id)).toEqual([bObject.id, connection.id]);

    const children = archimate.getView(view.id)!.children;
    expect(children.map(child => child.id)).toEqual([aObject.id]);
    expect(children[0].sourceConnections).toEqual([]);
    expect(archimate.getElement(b.id)).not.toBeNull();
    expect(archimate.getRelationship(relationship.id)).not.toBeNull();
    expect(archimate.validateModel()).toEqual([]);
    expect(Archimate.fromXml(archimate.toXml()).getView(view.id)!.children).toHaveLength(1);
  });

  it('should return an empty array for an unknown view or id, or the id of a connection', async () => {
    const archimate = await loadFile(nestedDiagramObjects);
    const before = archimate.toXml();

    expect(archimate.removeDiagramObject('id-missing', 'id-portal-object')).toEqual([]);
    expect(archimate.removeDiagramObject('id-portal', 'id-portal-object')).toEqual([]);
    expect(archimate.removeDiagramObject('id-nested-view', 'id-missing')).toEqual([]);
    expect(archimate.removeDiagramObject('id-nested-view', 'id-api-to-db')).toEqual([]);
    expect(archimate.toXml()).toBe(before);
  });
});

describe('removeConnection', () => {
  it('should remove a connection with the connections nested in and attached to it, and keep the relationships', async () => {
    const archimate = await loadFile(connectionToConnection);

    expect(archimate.removeConnection('id-c2c-view', 'id-assignment-connection')).toEqual([
      'id-assignment-connection',
      'id-assignment-association-connection',
      'id-contract-connection',
    ]);

    expect(archimate.validateModel()).toEqual([]);
    expect(archimate.listRelationships()).toHaveLength(3);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.get('id-clerk-object')).not.toHaveProperty('sourceConnection');
    expect(saved.get('id-contract-object')).not.toHaveProperty('sourceConnection');
    expect(saved.get('id-cashier-object')).not.toHaveProperty('@_targetConnections');
    expect(saved.get('id-contract-object')).not.toHaveProperty('@_targetConnections');
    expect(archimate.hasId('id-assignment-connection')).toBe(false);
  });

  it('should remove a connection nested in a connection and keep its parent', async () => {
    const archimate = await loadFile(connectionToConnection);

    expect(archimate.removeConnection('id-c2c-view', 'id-assignment-association-connection')).toEqual([
      'id-assignment-association-connection',
    ]);

    expect(archimate.validateModel()).toEqual([]);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.has('id-assignment-connection')).toBe(true);
    expect(saved.get('id-assignment-connection')).not.toHaveProperty('sourceConnection');
    expect(saved.get('id-contract-object')).not.toHaveProperty('@_targetConnections');
  });

  it('should remove a connection drawn onto a connection and keep the one it ends on', async () => {
    const archimate = await loadFile(nestedDiagramObjects);

    expect(archimate.removeConnection('id-nested-view', 'id-note-to-connection')).toEqual(['id-note-to-connection']);

    expect(archimate.validateModel()).toEqual([]);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.get('id-api-to-db')).not.toHaveProperty('@_targetConnections');
    expect(saved.get('id-note')?.sourceConnection).toHaveLength(2);
  });

  it('should keep the other ids in a space-separated targetConnections', async () => {
    const archimate = await loadFile(nestedDiagramObjects);

    expect(archimate.removeConnection('id-nested-view', 'id-note-to-db')).toEqual(['id-note-to-db']);

    const saved = collectById(archimateToSchema(archimate));
    expect(saved.get('id-db-object')?.['@_targetConnections']).toBe('id-api-to-db');
  });

  it('should return an empty array for an unknown view or id, or the id of a diagram object', async () => {
    const archimate = await loadFile(connectionToConnection);
    const before = archimate.toXml();

    expect(archimate.removeConnection('id-missing', 'id-assignment-connection')).toEqual([]);
    expect(archimate.removeConnection('id-c2c-view', 'id-missing')).toEqual([]);
    expect(archimate.removeConnection('id-c2c-view', 'id-clerk-object')).toEqual([]);
    expect(archimate.toXml()).toBe(before);
  });
});

describe('removeFromView', () => {
  it('should remove diagram children and connections together, as the single-id methods do one by one', async () => {
    const batch = await loadFile(nestedDiagramObjects);
    const oneByOne = await loadFile(nestedDiagramObjects);

    const removed = batch.removeFromView('id-nested-view', ['id-group', 'id-note-to-connection', 'id-nested-portal-object']);

    expect(new Set(removed)).toEqual(
      new Set([
        'id-group',
        'id-group-api-object',
        'id-group-portal-object',
        'id-nested-portal-object',
        'id-server-to-portal',
        'id-note-to-connection',
      ])
    );
    oneByOne.removeDiagramObject('id-nested-view', 'id-group');
    oneByOne.removeConnection('id-nested-view', 'id-note-to-connection');
    oneByOne.removeDiagramObject('id-nested-view', 'id-nested-portal-object');
    expect(batch.toXml()).toBe(oneByOne.toXml());
    expect(batch.validateModel()).toEqual([]);
    expect(batch.listRelationships()).toHaveLength(2);
  });

  it('should skip ids removed along with another id in the list, and ids not found', async () => {
    const archimate = await loadFile(connectionToConnection);

    const removed = archimate.removeFromView('id-c2c-view', [
      'id-cashier-object',
      'id-contract-connection',
      'id-assignment-connection',
      'id-missing',
      'id-cashier-object',
    ]);

    expect(new Set(removed)).toEqual(
      new Set(['id-cashier-object', 'id-assignment-connection', 'id-assignment-association-connection', 'id-contract-connection'])
    );
    expect(removed).toHaveLength(4);
    expect(archimate.validateModel()).toEqual([]);
    expect(archimate.hasId('id-contract-connection')).toBe(false);
  });

  it('should take any iterable of ids', async () => {
    const archimate = await loadFile(connectionToConnection);

    expect(archimate.removeFromView('id-c2c-view', new Set(['id-assignment-association-connection']))).toEqual([
      'id-assignment-association-connection',
    ]);
  });

  it('should return an empty array and leave the model unchanged for an unknown view, no ids or only unknown ids', async () => {
    const archimate = await loadFile(connectionToConnection);
    const before = archimate.toXml();

    expect(archimate.removeFromView('id-missing', ['id-clerk-object'])).toEqual([]);
    expect(archimate.removeFromView('id-clerk', ['id-clerk-object'])).toEqual([]);
    expect(archimate.removeFromView('id-c2c-view', [])).toEqual([]);
    expect(archimate.removeFromView('id-c2c-view', ['id-missing', 'id-clerk'])).toEqual([]);
    expect(archimate.toXml()).toBe(before);
  });
});

/** Absolute position of every diagram child in a view, by id. */
function absolutePositions(archimate: Archimate, viewId: string): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const visit = (children: ViewChild[], origin: { x: number; y: number }): void => {
    for (const child of children) {
      const position = { x: origin.x + child.bounds.x, y: origin.y + child.bounds.y };
      positions.set(child.id, position);
      visit(child.children, position);
    }
  };
  visit(archimate.getView(viewId)!.children, { x: 0, y: 0 });
  return positions;
}

/**
 * A view with a group holding an object for App (with an object for Db nested in it) and one for Node. A group outside
 * (`note`) is connected to the group and to App's object; App's object is connected to the group's connection, to Node's
 * object by a relationship, and Node's object to the group.
 */
function keepChildrenView() {
  const archimate = new Archimate();
  archimate.upsertElement({ id: 'app', type: 'ApplicationComponent', name: 'App' });
  archimate.upsertElement({ id: 'db', type: 'DataObject', name: 'Db' });
  archimate.upsertElement({ id: 'node', type: 'Node', name: 'Node' });
  archimate.upsertRelationship({ id: 'serves', type: 'ServingRelationship', name: '', source: 'app', target: 'node' });
  const viewId = archimate.createView('View').id;
  const note = archimate.addGroup(viewId, 'Outside', { x: 600, y: 50, width: 185, height: 80 })!.id;
  const group = archimate.addGroup(viewId, 'Group', { x: 100, y: 50, width: 400, height: 300 })!.id;
  const app = archimate.addDiagramObject(viewId, 'app', { x: 20, y: 30, width: 160, height: 120 }, { parentId: group })!.id;
  const db = archimate.addDiagramObject(viewId, 'db', { x: 10, y: 40, width: 120, height: 55 }, { parentId: app })!.id;
  const node = archimate.addDiagramObject(viewId, 'node', { x: 220, y: 30, width: 120, height: 55 }, { parentId: group })!.id;
  const noteToGroup = archimate.addConnection(viewId, note, group)!.id;
  const noteToApp = archimate.addConnection(viewId, note, app)!.id;
  const appToNoteToGroup = archimate.addConnection(viewId, app, noteToGroup)!.id;
  const appToNode = archimate.addConnection(viewId, app, node, 'serves')!.id;
  const nodeToGroup = archimate.addConnection(viewId, node, group)!.id;
  archimate.setConnectionRoute(viewId, appToNode, [{ x: 300, y: 300 }]);
  return { archimate, viewId, note, group, app, db, node, noteToGroup, noteToApp, appToNoteToGroup, appToNode, nodeToGroup };
}

describe('removing a diagram object but keeping its children', () => {
  it('moves the children to the parent where they were drawn, keeping their connections, as Archi does', () => {
    const v = keepChildrenView();
    const before = absolutePositions(v.archimate, v.viewId);
    const route = v.archimate.getConnectionRoute(v.viewId, v.appToNode);

    const removed = v.archimate.removeDiagramObject(v.viewId, v.group, { keepChildren: true });

    // Only the group and its own connections go, with the connection attached to one of them.
    expect(removed[0]).toBe(v.group);
    expect(new Set(removed)).toEqual(new Set([v.group, v.noteToGroup, v.nodeToGroup, v.appToNoteToGroup]));
    const view = v.archimate.getView(v.viewId)!;
    // The children go to the end of the parent's children, in their order.
    expect(view.children.map(child => child.id)).toEqual([v.note, v.app, v.node]);
    expect(view.children[1].bounds).toEqual({ x: 120, y: 80, width: 160, height: 120 });
    expect(view.children[2].bounds).toEqual({ x: 320, y: 80, width: 120, height: 55 });
    // A grandchild stays in its parent, with the same relative bounds.
    expect(view.children[1].children.map(child => [child.id, child.bounds])).toEqual([[v.db, { x: 10, y: 40, width: 120, height: 55 }]]);
    const after = absolutePositions(v.archimate, v.viewId);
    for (const id of [v.note, v.app, v.db, v.node]) expect(after.get(id)).toEqual(before.get(id));

    expect(view.children[0].sourceConnections.map(connection => connection.id)).toEqual([v.noteToApp]);
    expect(view.children[1].sourceConnections.map(connection => connection.id)).toEqual([v.appToNode]);
    expect(view.children[1].targetConnections).toEqual([v.noteToApp]);
    expect(view.children[2].sourceConnections).toEqual([]);
    expect(view.children[2].targetConnections).toEqual([v.appToNode]);
    expect(v.archimate.getConnectionRoute(v.viewId, v.appToNode)).toEqual(route);

    for (const id of removed) expect(v.archimate.hasId(id)).toBe(false);
    expect(v.archimate.validateModel()).toEqual([]);
    const loaded = Archimate.fromXml(v.archimate.toXml());
    expect(loaded.getView(v.viewId)).toEqual(view);
  });

  it('moves the children of a nested object into its parent, not to the view', () => {
    const v = keepChildrenView();
    const before = absolutePositions(v.archimate, v.viewId);

    const removed = v.archimate.removeDiagramObject(v.viewId, v.app, { keepChildren: true });

    expect(new Set(removed)).toEqual(new Set([v.app, v.noteToApp, v.appToNoteToGroup, v.appToNode]));
    const group = v.archimate.getView(v.viewId)!.children[1];
    expect(group.children.map(child => child.id)).toEqual([v.node, v.db]);
    expect(group.children[1].bounds).toEqual({ x: 30, y: 70, width: 120, height: 55 });
    expect(absolutePositions(v.archimate, v.viewId).get(v.db)).toEqual(before.get(v.db));
    expect(v.archimate.validateModel()).toEqual([]);
  });

  it('removes an object without children as without keepChildren', () => {
    const v = keepChildrenView();
    const expected = v.archimate.getView(v.viewId)!;
    expected.children[1].children[0].children = [];

    expect(v.archimate.removeDiagramObject(v.viewId, v.db, { keepChildren: true })).toEqual([v.db]);
    expect(v.archimate.getView(v.viewId)).toEqual(expected);
  });

  it('returns an empty list and changes nothing for a child or view that is not found', () => {
    const v = keepChildrenView();
    const view = v.archimate.getView(v.viewId);

    expect(v.archimate.removeDiagramObject(v.viewId, 'id-missing', { keepChildren: true })).toEqual([]);
    expect(v.archimate.removeDiagramObject(v.viewId, v.appToNode, { keepChildren: true })).toEqual([]);
    expect(v.archimate.removeDiagramObject('id-missing', v.group, { keepChildren: true })).toEqual([]);
    expect(v.archimate.getView(v.viewId)).toEqual(view);
  });

  it('removeFromView removes the ids one after another, so nested containers both give up their children', () => {
    const v = keepChildrenView();
    const before = absolutePositions(v.archimate, v.viewId);

    const removed = v.archimate.removeFromView(v.viewId, [v.group, v.app, v.noteToApp, v.noteToGroup, 'id-missing'], {
      keepChildren: true,
    });

    expect(removed.slice(0, 1)).toEqual([v.group]);
    expect(new Set(removed)).toEqual(new Set([v.group, v.noteToGroup, v.nodeToGroup, v.appToNoteToGroup, v.app, v.appToNode, v.noteToApp]));
    expect(removed).toHaveLength(7);
    const view = v.archimate.getView(v.viewId)!;
    expect(view.children.map(child => child.id)).toEqual([v.note, v.node, v.db]);
    expect(absolutePositions(v.archimate, v.viewId).get(v.db)).toEqual(before.get(v.db));
    expect(view.children.flatMap(child => child.sourceConnections)).toEqual([]);
    expect(v.archimate.validateModel()).toEqual([]);
  });
});

describe('removeFromView with keepChildren', () => {
  it('removes nested containers in order, keeping their children where they were drawn', () => {
    const archimate = new Archimate();
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
    const viewId = archimate.createView('View').id;
    const outer = archimate.addGroup(viewId, 'Outer', { x: 10, y: 10, width: 400, height: 300 })!.id;
    const inner = archimate.addGroup(viewId, 'Inner', { x: 20, y: 20, width: 300, height: 200 }, { parentId: outer })!.id;
    const shape = archimate.addDiagramObject(viewId, 'actor', { x: 5, y: 5, width: 120, height: 55 }, { parentId: inner })!.id;
    const note = archimate.addNote(viewId, 'Note', { x: 500, y: 10, width: 185, height: 80 })!.id;
    const toInner = archimate.addConnection(viewId, note, inner)!.id;
    const toShape = archimate.addConnection(viewId, note, shape)!.id;

    const removed = archimate.removeFromView(viewId, [outer, inner], { keepChildren: true });

    expect(new Set(removed)).toEqual(new Set([outer, inner, toInner]));
    const children = archimate.getView(viewId)!.children;
    expect(children.map(child => child.id)).toEqual([note, shape]);
    expect(children[1].bounds).toEqual({ x: 35, y: 35, width: 120, height: 55 });
    expect(children[0].sourceConnections.map(connection => connection.id)).toEqual([toShape]);
    expect(archimate.validateModel().filter(issue => issue.severity === 'error')).toEqual([]);
  });
});
