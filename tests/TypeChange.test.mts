import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import { AccessType } from '../src/constants/archi-codes.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };

/**
 * An actor assigned to a role, with a flow to the role and read access to a data object, each with a specialization
 * of its type, shown in a view whose object of the actor uses the alternate figure.
 */
function model() {
  const archimate = new Archimate();
  archimate.setProfiles([
    { id: 'p-actor', name: 'Person', conceptType: 'BusinessActor' },
    { id: 'p-component', name: 'Service', conceptType: 'ApplicationComponent' },
    { id: 'p-assignment', name: 'Owner', conceptType: 'AssignmentRelationship' },
    { id: 'p-flow', name: 'Feed', conceptType: 'FlowRelationship' },
  ]);
  archimate.upsertElement({ id: 'actor', name: 'Clerk', type: ArchimateType.BusinessActor, profiles: ['p-actor'] });
  archimate.upsertElement({ id: 'role', name: 'Cashier', type: ArchimateType.BusinessRole });
  archimate.upsertElement({ id: 'data', name: 'Ledger', type: ArchimateType.DataObject });
  archimate.upsertRelationship({
    id: 'assignment',
    name: 'Works as',
    documentation: 'Doc',
    properties: [{ key: 'since', value: '2020' }],
    type: ArchimateType.AssignmentRelationship,
    source: 'actor',
    target: 'role',
    profiles: ['p-assignment'],
  });
  archimate.upsertRelationship({ id: 'flow', type: ArchimateType.FlowRelationship, source: 'actor', target: 'role', profiles: ['p-flow'] });
  archimate.upsertRelationship({
    id: 'read',
    type: ArchimateType.AccessRelationship,
    source: 'actor',
    target: 'data',
    accessType: AccessType.Read,
  });
  const viewId = archimate.createView('View').id;
  const actorObject = archimate.addDiagramObject(viewId, 'actor', bounds, { figure: 1 })!.id;
  const roleObject = archimate.addDiagramObject(viewId, 'role', { ...bounds, x: 300 })!.id;
  const connection = archimate.addConnection(viewId, actorObject, roleObject, 'assignment')!.id;
  expect(archimate.validateModel()).toEqual([]);
  return { archimate, viewId, actorObject, connection };
}

function figureOf(archimate: Archimate, viewId: string, objectId: string) {
  return archimate.getElement(viewId)!.child!.find(child => child.id === objectId)!.figure;
}

describe('changing the type of an element', () => {
  const changes: [string, (archimate: Archimate) => unknown][] = [
    ['changeType', archimate => archimate.changeType(['actor'], ArchimateType.ApplicationComponent)],
    ['updateElement', archimate => archimate.updateElement('actor', { type: ArchimateType.ApplicationComponent })],
  ];

  it.each(changes)('%s turns relationships the new type does not allow into Associations, as Archi does', (_, change) => {
    const { archimate, viewId, actorObject, connection } = model();

    change(archimate);

    expect(archimate.getElement('actor')).toMatchObject({ type: 'ApplicationComponent', name: 'Clerk' });
    expect(archimate.listElements().find(element => element.id === 'actor')).toBeDefined();
    // An application component cannot be assigned to a business role: the relationship keeps its id, name,
    // documentation, properties and view connection, and loses its specialization.
    const assignment = archimate.getRelationship('assignment')!;
    expect(assignment).toMatchObject({
      type: 'AssociationRelationship',
      name: 'Works as',
      documentation: 'Doc',
      properties: [{ key: 'since', value: '2020' }],
      source: 'actor',
      target: 'role',
    });
    expect(assignment.profiles).toBeUndefined();
    expect(archimate.getView(viewId)!.children[0].sourceConnections.map(c => c.id)).toEqual([connection]);
    // Relationships that are still allowed keep their type, specialization and fields.
    expect(archimate.getRelationship('flow')).toMatchObject({ type: 'FlowRelationship', profiles: ['p-flow'] });
    expect(archimate.getRelationship('read')).toMatchObject({ type: 'AccessRelationship', accessType: AccessType.Read });
    // The specialization of the old type is removed, and the alternate figure reset.
    expect(archimate.getElement('actor')!.profiles).toBeUndefined();
    expect(figureOf(archimate, viewId, actorObject)).toBeUndefined();

    expect(archimate.validateModel()).toEqual([]);
    expect(Archimate.fromXml(archimate.toXml()).validateModel()).toEqual([]);
  });

  it('updateElement keeps the specializations given in the patch', () => {
    const { archimate } = model();

    archimate.updateElement('actor', { type: ArchimateType.ApplicationComponent, profiles: ['p-component'] });

    expect(archimate.getElement('actor')!.profiles).toEqual(['p-component']);
    expect(archimate.validateModel()).toEqual([]);
  });

  it('keeps specializations of the new type and those without a type', () => {
    const { archimate } = model();
    archimate.setProfiles([...archimate.getProfiles(), { id: 'p-any', name: 'Any' }]);
    archimate.updateElement('actor', { profiles: ['p-actor', 'p-component', 'p-any'] });

    archimate.changeType(['actor'], ArchimateType.ApplicationComponent);

    expect(archimate.getElement('actor')!.profiles).toEqual(['p-component', 'p-any']);
  });

  it('checks a relationship between two changed elements with both new types', () => {
    const archimate = new Archimate();
    archimate.upsertElement({ id: 'a', name: 'A', type: ArchimateType.BusinessActor });
    archimate.upsertElement({ id: 'b', name: 'B', type: ArchimateType.BusinessActor });
    // A specialization is only allowed between concepts of the same type.
    archimate.upsertRelationship({ id: 'kind', type: ArchimateType.SpecializationRelationship, source: 'a', target: 'b' });

    expect(archimate.changeTypeImpact(['a', 'b'], ArchimateType.ApplicationComponent).associations).toEqual([]);
    expect(archimate.changeType(['b', 'a', 'missing'], ArchimateType.ApplicationComponent).map(element => element.id)).toEqual(['a', 'b']);
    expect(archimate.getRelationship('kind')!.type).toBe('SpecializationRelationship');

    // One at a time, the first change leaves a specialization between two types.
    archimate.changeType(['a'], ArchimateType.Node);
    expect(archimate.getRelationship('kind')!.type).toBe('AssociationRelationship');
    expect(archimate.validateModel()).toEqual([]);
  });

  it('keeps the element in a nested folder of its type, and moves it to the folder of a new type', () => {
    const { archimate } = model();
    const folder = archimate.createFolder(archimate.getFolder('business').id, { name: 'People' });
    archimate.moveElementToFolder('actor', folder.id);

    archimate.changeType(['actor'], ArchimateType.BusinessRole);
    expect(archimate.getFolders('business')[0].elementIds).toEqual(['actor']);

    archimate.changeType(['actor'], ArchimateType.Node);
    expect(archimate.getFolders('business')[0].elementIds ?? []).toEqual([]);
    expect(archimate.validateModel()).toEqual([]);
  });

  it('changeTypeImpact lists what changeType changes, without changing the model', () => {
    const { archimate, viewId, actorObject } = model();
    const before = archimate.toXml();

    const impact = archimate.changeTypeImpact(['actor', 'role'], ArchimateType.ApplicationComponent);

    expect(archimate.toXml()).toBe(before);
    expect(impact).toEqual({
      concepts: ['actor', 'role'],
      associations: ['assignment'],
      profiles: [
        { id: 'actor', profiles: ['p-actor'] },
        { id: 'assignment', profiles: ['p-assignment'] },
      ],
      figures: [{ viewId, ids: [actorObject] }],
    });
    archimate.changeType(['actor', 'role'], ArchimateType.ApplicationComponent);
    expect(archimate.getRelationship('assignment')!.type).toBe('AssociationRelationship');
    expect(archimate.getRelationship('flow')!.type).toBe('FlowRelationship');
  });

  it('does nothing for concepts that already have the type', () => {
    const { archimate } = model();
    const before = archimate.toXml();

    expect(archimate.changeType(['actor'], ArchimateType.BusinessActor)).toEqual([]);
    expect(archimate.toXml()).toBe(before);
  });
});

describe('changing the type of a relationship', () => {
  it('changes to a type allowed between its ends, dropping the specialization and fields of the old type', () => {
    const { archimate } = model();

    expect(archimate.changeType(['flow'], ArchimateType.TriggeringRelationship)).toEqual([
      expect.objectContaining({ id: 'flow', type: 'TriggeringRelationship' }),
    ]);
    expect(archimate.getRelationship('flow')!.profiles).toBeUndefined();

    archimate.updateElement('read', { type: ArchimateType.AssociationRelationship });
    expect(archimate.getRelationship('read')!.accessType).toBeUndefined();
    archimate.updateElement('read', { type: ArchimateType.AccessRelationship, accessType: AccessType.Write });
    expect(archimate.getRelationship('read')!.accessType).toBe(AccessType.Write);
    expect(archimate.validateModel()).toEqual([]);
  });

  it('rejects a type not allowed between its ends, with the message of checkRelationship, leaving the model unchanged', () => {
    const { archimate } = model();
    const before = archimate.toXml();
    const issue = archimate.checkRelationship({ ...archimate.getRelationship('read')!, type: ArchimateType.ServingRelationship })!;
    expect(issue.code).toBe('relationship-type-not-allowed');

    expect(() => archimate.changeType(['read'], ArchimateType.ServingRelationship)).toThrow(issue.message);
    expect(() => archimate.changeTypeImpact(['read'], ArchimateType.ServingRelationship)).toThrow(issue.message);
    expect(() => archimate.updateElement('read', { type: ArchimateType.ServingRelationship })).toThrow(issue.message);
    expect(archimate.toXml()).toBe(before);
  });

  it('checks relationships on the same Junction with the type they all get', () => {
    const archimate = new Archimate();
    archimate.upsertElement({ id: 'a', name: 'A', type: ArchimateType.BusinessActor });
    archimate.upsertElement({ id: 'b', name: 'B', type: ArchimateType.BusinessRole });
    archimate.upsertElement({ id: 'j', name: '', type: ArchimateType.Junction });
    archimate.upsertRelationship({ id: 'in', type: ArchimateType.FlowRelationship, source: 'a', target: 'j' });
    archimate.upsertRelationship({ id: 'out', type: ArchimateType.FlowRelationship, source: 'j', target: 'b' });

    expect(() => archimate.changeType(['in'], ArchimateType.TriggeringRelationship)).toThrow(
      'all relationships on a Junction must have the same type'
    );
    archimate.changeType(['in', 'out'], ArchimateType.TriggeringRelationship);
    expect(archimate.validateModel()).toEqual([]);
  });
});

describe('updateElement on a relationship runs the checks of upsertRelationship (#617)', () => {
  it('rejects a new end the relationship type does not allow, with the same message', () => {
    const { archimate } = model();
    const before = archimate.toXml();
    const message = archimate.checkRelationship({ ...archimate.getRelationship('flow')!, target: 'data' })!.message;

    expect(message).toContain('is not allowed from BusinessActor "actor" to DataObject "data"');
    expect(() => archimate.updateElement('flow', { target: 'data' })).toThrow(message);
    expect(() => archimate.updateElement('flow', { source: 'flow' })).toThrow('a relationship cannot connect to itself');
    expect(() => archimate.updateElement('flow', { target: 'missing' })).toThrow(
      'Relationship target element "missing" not found in model.'
    );
    expect(archimate.toXml()).toBe(before);
  });

  it('still renames a loaded relationship the rules do not allow', () => {
    const { archimate } = model();
    // Archi opens such a file; validateModel reports it as a warning.
    const relationship = (archimate as unknown as { index: { element(id: string): { element: { target: string } } } }).index.element(
      'flow'
    );
    relationship.element.target = 'data';

    expect(archimate.updateElement('flow', { name: 'Renamed' })).toMatchObject({ name: 'Renamed', target: 'data' });
  });
});

describe('type changes Archi does not make', () => {
  it('throws for a Junction, into a Junction, across elements and relationships, for views and unknown types', () => {
    const { archimate, viewId } = model();
    archimate.upsertElement({ id: 'j', name: '', type: ArchimateType.Junction });
    const before = archimate.toXml();

    expect(() => archimate.changeType(['j'], ArchimateType.Node)).toThrow('Junction "j" cannot change its type.');
    expect(() => archimate.updateElement('j', { type: ArchimateType.Node })).toThrow('Junction "j" cannot change its type.');
    expect(() => archimate.changeType(['actor'], ArchimateType.Junction)).toThrow('Element "actor" cannot become a Junction.');
    expect(() => archimate.changeType(['actor'], ArchimateType.FlowRelationship)).toThrow(
      'Element "actor" cannot change to FlowRelationship: elements and relationships cannot change into each other.'
    );
    expect(() => archimate.updateElement('actor', { type: ArchimateType.FlowRelationship })).toThrow('cannot change into each other');
    expect(() => archimate.changeType(['flow'], ArchimateType.Node)).toThrow('Relationship "flow" cannot change to Node');
    expect(() => archimate.changeType([viewId], ArchimateType.Node)).toThrow('is a view');
    expect(() => archimate.changeType(['actor'], 'SketchModel' as 'Node')).toThrow('Unknown element or relationship type "SketchModel".');
    expect(archimate.toXml()).toBe(before);
  });
});
