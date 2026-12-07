import { describe, it, expect, beforeEach } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import type { ViewChild } from '../src/interfaces/ViewChild.mjs';
import type { ViewConnection } from '../src/interfaces/View.mjs';
import { loadFile } from './helpers.mjs';

function allChildren(children: ViewChild[]): ViewChild[] {
  return children.flatMap(child => [child, ...allChildren(child.children)]);
}

function allConnections(children: ViewChild[]): ViewConnection[] {
  const nested = (connections: ViewConnection[]): ViewConnection[] => connections.flatMap(c => [c, ...nested(c.sourceConnections)]);
  return allChildren(children).flatMap(child => nested(child.sourceConnections));
}

describe('connection routes', () => {
  let archimate: Archimate;
  let viewId: string;
  let actorId: string;
  let roleId: string;
  let connectionId: string;

  beforeEach(() => {
    archimate = new Archimate();
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
    archimate.upsertElement({ id: 'role', name: 'Role', type: ArchimateType.BusinessRole });
    archimate.upsertRelationship({ id: 'assigned', type: ArchimateType.AssignmentRelationship, source: 'actor', target: 'role' });
    viewId = archimate.createView('Routes').id;
    // The actor's centre is (60, 27), its height being odd; the role sits in a group at (300, 100), so its centre is (360, 227).
    actorId = archimate.addDiagramObject(viewId, 'actor', { x: 0, y: 0, width: 120, height: 55 })!.id;
    const groupId = archimate.addGroup(viewId, 'Group', { x: 300, y: 100, width: 400, height: 300 })!.id;
    roleId = archimate.addDiagramObject(viewId, 'role', { x: 0, y: 100, width: 120, height: 55 }, { parentId: groupId })!.id;
    connectionId = archimate.addConnection(viewId, actorId, roleId, 'assigned')!.id;
  });

  const connection = () => allConnections(archimate.getView(viewId)!.children).find(c => c.id === connectionId)!;

  it('stores absolute points as offsets from the whole-pixel centres of both ends, nested ones included', () => {
    expect(
      archimate.setConnectionRoute(viewId, connectionId, [
        { x: 60, y: 227 },
        { x: 200, y: 227 },
      ])
    ).toBe(true);

    expect(connection().bendpoints).toEqual([
      { startX: 0, startY: 200, endX: -300, endY: 0 },
      { startX: 140, startY: 200, endX: -160, endY: 0 },
    ]);
    expect(archimate.getConnectionRoute(viewId, connectionId)).toEqual([
      { x: 60, y: 227 },
      { x: 200, y: 227 },
    ]);
  });

  it('rounds points to whole pixels, and keeps the route through a save and load', () => {
    archimate.setConnectionRoute(viewId, connectionId, [{ x: 100.4, y: 149.6 }]);
    expect(connection().bendpoints).toEqual([{ startX: 40, startY: 123, endX: -260, endY: -77 }]);

    const loaded = Archimate.fromXml(archimate.toXml());
    expect(loaded.getConnectionRoute(viewId, connectionId)).toEqual([{ x: 100, y: 150 }]);
  });

  it('removes the bendpoints given an empty route', () => {
    archimate.setConnectionRoute(viewId, connectionId, [{ x: 60, y: 227 }]);
    expect(archimate.setConnectionRoute(viewId, connectionId, [])).toBe(true);
    expect(connection().bendpoints).toBeUndefined();
    expect(archimate.toXml()).not.toContain('<bendpoint');
    expect(archimate.getConnectionRoute(viewId, connectionId)).toEqual([]);
  });

  it('measures from Archi default size for a diagram object that stores none', () => {
    archimate.upsertElement({ id: 'junction', name: 'Junction', type: ArchimateType.Junction });
    const junctionId = archimate.addDiagramObject(viewId, 'junction', { x: 500, y: 0, width: -1, height: -1 })!.id;
    archimate.upsertRelationship({ id: 'flow', type: ArchimateType.AssignmentRelationship, source: 'actor', target: 'junction' });
    const id = archimate.addConnection(viewId, actorId, junctionId, 'flow')!.id;

    archimate.setConnectionRoute(viewId, id, [{ x: 507, y: 27 }]);
    // The junction is drawn 15 by 15, so its centre is (507, 7).
    expect(allConnections(archimate.getView(viewId)!.children).find(c => c.id === id)!.bendpoints).toEqual([
      { startX: 447, startY: 0, endX: 0, endY: 20 },
    ]);
  });

  it('places the end of a connection that ends on another connection at the midpoint of its line', () => {
    archimate.upsertElement({ id: 'note-target', name: 'Other', type: ArchimateType.BusinessActor });
    const noteId = archimate.addDiagramObject(viewId, 'note-target', { x: 0, y: 400, width: 120, height: 55 })!.id;
    const plain = archimate.addConnection(viewId, noteId, connectionId)!;
    // The line from (60, 27) to (360, 227) has its midpoint at (210, 127); the other object's centre is (60, 427).
    archimate.setConnectionRoute(viewId, plain.id, [{ x: 210, y: 427 }]);
    expect(allConnections(archimate.getView(viewId)!.children).find(c => c.id === plain.id)!.bendpoints).toEqual([
      { startX: 150, startY: 0, endX: 0, endY: 300 },
    ]);
    expect(archimate.getConnectionRoute(viewId, plain.id)).toEqual([{ x: 210, y: 427 }]);
  });

  it('refuses a point that is not two finite numbers, changing nothing', () => {
    archimate.setConnectionRoute(viewId, connectionId, [{ x: 60, y: 227 }]);
    expect(() =>
      archimate.setConnectionRoute(viewId, connectionId, [
        { x: 1, y: 2 },
        { x: Number.NaN, y: 0 },
      ])
    ).toThrow('Invalid point 1 {"x":null,"y":0}; expected { x, y } with finite numbers.');
    expect(() => archimate.setConnectionRoute(viewId, connectionId, [null as never])).toThrow('Invalid point 0 null');
    expect(archimate.getConnectionRoute(viewId, connectionId)).toEqual([{ x: 60, y: 227 }]);
  });

  it('returns false or null for a view or connection that is not found, or a diagram object id', () => {
    expect(archimate.setConnectionRoute('missing', connectionId, [])).toBe(false);
    expect(archimate.setConnectionRoute(viewId, 'missing', [])).toBe(false);
    expect(archimate.setConnectionRoute(viewId, actorId, [])).toBe(false);
    expect(archimate.getConnectionRoute('missing', connectionId)).toBeNull();
    expect(archimate.getConnectionRoute(viewId, 'missing')).toBeNull();
    expect(archimate.getConnectionRoute(viewId, actorId)).toBeNull();
  });

  /**
   * Archi stores a new bendpoint as the same point measured from both ends, so measuring from whole-pixel centres
   * gives one point either way, and setting the route read back stores the same offsets. Only bendpoints whose end
   * moved after Archi stored them disagree.
   */
  it('reads routes in a file Archi wrote at the point Archi stored, and sets them back unchanged', async () => {
    const loaded = await loadFile('tests/fixtures/archi/Archisurance.archimate');
    let agreeing = 0;
    let bendpoints = 0;
    for (const view of loaded.listViews()) {
      for (const c of allConnections(view.children)) {
        if (!c.bendpoints) continue;
        bendpoints += c.bendpoints.length;
        const route = loaded.getConnectionRoute(view.id, c.id)!;
        loaded.setConnectionRoute(view.id, c.id, route);
        const after = allConnections(loaded.getView(view.id)!.children).find(o => o.id === c.id)!.bendpoints;
        if (JSON.stringify(after) === JSON.stringify(c.bendpoints)) agreeing += c.bendpoints.length;
        expect(loaded.getConnectionRoute(view.id, c.id)).toEqual(route);
      }
    }
    expect(bendpoints).toBe(38);
    expect(agreeing).toBe(37);
  });
});
