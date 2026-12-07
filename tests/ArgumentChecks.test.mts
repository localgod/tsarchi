import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import type { DiagramObjectStyle } from '../src/interfaces/DiagramStyle.mjs';
import type { Element } from '../src/interfaces/Element.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };

/** An actor assigned to a role, both shown in a view. */
function model() {
  const archimate = new Archimate();
  archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
  archimate.upsertElement({ id: 'role', name: 'Role', type: ArchimateType.BusinessRole });
  archimate.upsertRelationship({ id: 'assigned', type: ArchimateType.AssignmentRelationship, source: 'actor', target: 'role' });
  const viewId = archimate.createView('View').id;
  const actor = archimate.addDiagramObject(viewId, 'actor', bounds)!.id;
  const role = archimate.addDiagramObject(viewId, 'role', { ...bounds, x: 200 })!.id;
  return { archimate, viewId, actor, role };
}

describe('addConnection and addDiagramObject check what they show', () => {
  it('refuses an empty relationship id instead of writing archimateRelationship=""', () => {
    const { archimate, viewId, actor, role } = model();
    const before = archimate.getView(viewId);

    expect(() => archimate.addConnection(viewId, actor, role, '')).toThrow('Relationship with ID  not found in model');
    expect(archimate.getView(viewId)).toEqual(before);
    expect(archimate.toXml()).not.toContain('archimateRelationship=""');
  });

  it('refuses an element as the relationship of a connection', () => {
    const { archimate, viewId, actor, role } = model();

    expect(() => archimate.addConnection(viewId, actor, role, 'actor')).toThrow('actor is a BusinessActor, not a relationship');
  });

  it('refuses a relationship or a view as the element of a diagram object', () => {
    const { archimate, viewId } = model();
    const before = archimate.getView(viewId);

    expect(() => archimate.addDiagramObject(viewId, 'assigned', bounds)).toThrow('assigned is a AssignmentRelationship, not an element');
    expect(() => archimate.addDiagramObject(viewId, viewId, bounds)).toThrow('not an element');
    expect(archimate.getView(viewId)).toEqual(before);
  });
});

describe('validateModel', () => {
  it('reports an empty archimateRelationship or archimateElement as missing', () => {
    const { archimate, viewId } = model();
    const view = archimate.getElement(viewId)!;
    const [actor, role] = view.child!;
    actor.archimateElement = '';
    actor.sourceConnection = [{ id: 'empty', type: 'Connection', source: actor.id, target: role.id, archimateRelationship: '' }];
    role.targetConnections = ['empty'];
    archimate.updateElement(viewId, { child: view.child });

    const codes = archimate.validateModel().map(issue => issue.code);

    expect(codes).toContain('diagram-object-missing-element');
    expect(codes).toContain('view-connection-missing-relationship');
  });
});

describe('style settings', () => {
  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty'])('report the inherited key %s as unknown', key => {
    const { archimate, viewId, actor } = model();
    const before = archimate.getView(viewId);

    for (const value of [1, null]) {
      const style = JSON.parse(JSON.stringify({ [key]: value })) as DiagramObjectStyle;
      expect(() => archimate.updateDiagramObjectStyle(viewId, actor, style)).toThrow(`Unknown style setting "${key}".`);
    }
    const connection = archimate.addConnection(viewId, actor, archimate.getView(viewId)!.children[1].id, 'assigned')!;
    expect(() => archimate.updateConnectionStyle(viewId, connection.id, JSON.parse(`{"${key}": 1}`))).toThrow(
      `Unknown style setting "${key}".`
    );
    expect(() => archimate.addLegend(viewId, bounds, JSON.parse(`{"${key}": 1}`))).toThrow(`Unknown style setting "${key}".`);
    expect(archimate.getView(viewId)!.children).toHaveLength(before!.children.length);
  });
});

describe('updateElement', () => {
  it('refuses to change the id and the type at once, changing nothing', () => {
    const { archimate } = model();
    const before = archimate.snapshot();
    const patch = { id: 'renamed', type: ArchimateType.ServingRelationship } as Partial<Omit<Element, 'id'>>;

    expect(() => archimate.updateElement('assigned', patch)).toThrow('cannot change its id and its type at once');
    expect(archimate.snapshot()).toEqual(before);
  });
});
