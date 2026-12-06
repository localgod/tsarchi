import { describe, it, expect } from 'vite-plus/test';
import { readdirSync } from 'fs';
import { Archimate } from '../src/Archimate.mjs';
import { allowedRelationshipTypes, archimateRelationshipTypes } from '../src/constants/archimate-mappings.mjs';
import { parseFile } from './helpers.mjs';

const fixtures = ['tests/fixtures/archi', 'tests/fixtures/roundtrip'].flatMap(dir =>
  readdirSync(dir)
    .filter(file => file.endsWith('.archimate'))
    .map(file => `${dir}/${file}`)
);

/** The types `upsertRelationship` accepts from source to target, found by trying each one on `model`. */
function acceptedTypes(model: Archimate, sourceId: string, targetId: string): string[] {
  return archimateRelationshipTypes.filter(type => {
    try {
      model.upsertRelationship({ id: 'id-probe', type, source: sourceId, target: targetId });
    } catch {
      return false;
    }
    model.deleteElement('id-probe');
    return true;
  });
}

describe('allowedRelationshipTypesBetween', () => {
  it.each(fixtures)('should list the types upsertRelationship accepts in %s', async path => {
    const model = await parseFile(path);
    const before = model.toXml();
    const probe = Archimate.fromSnapshot(model.snapshot());
    const elements = model.listElements().map(element => element.id);
    const relationships = model.listRelationships().map(relationship => relationship.id);
    const junctions = model.findElementsByType('Junction').map(junction => junction.id);

    // Every pair would take too long on the larger fixtures: every pair among the first elements and relationships,
    // and every pair with a Junction or one of the first relationships at one end.
    const ends = [...elements.slice(0, 15), ...relationships.slice(0, 15)];
    const pairs = [
      ...ends.flatMap(source => ends.map(target => [source, target])),
      ...[...junctions, ...relationships.slice(0, 15)].flatMap(id =>
        [...elements, ...relationships].flatMap(other => [
          [id, other],
          [other, id],
        ])
      ),
    ];
    for (const [sourceId, targetId] of pairs) {
      expect(model.allowedRelationshipTypesBetween(sourceId, targetId), `${sourceId} -> ${targetId}`).toEqual(
        acceptedTypes(probe, sourceId, targetId)
      );
    }
    expect(model.toXml()).toBe(before);
  });

  it('should follow the relationships matrix between two elements', () => {
    const model = new Archimate();
    model.upsertElement({ id: 'id-actor', type: 'BusinessActor', name: 'Actor' });
    model.upsertElement({ id: 'id-role', type: 'BusinessRole', name: 'Role' });

    const types = model.allowedRelationshipTypesBetween('id-actor', 'id-role');
    expect(new Set(types)).toEqual(new Set(allowedRelationshipTypes('BusinessActor', 'BusinessRole')));
    // In archimateRelationshipTypes order, not the matrix's
    expect(types).toEqual(archimateRelationshipTypes.filter(type => types.includes(type)));
  });

  it('should keep the type and the linked concepts of the relationships on a Junction', async () => {
    const model = await parseFile('tests/fixtures/roundtrip/junctions.archimate');
    // id-jn-or already has triggering relationships, to and from business processes
    expect(model.allowedRelationshipTypesBetween('id-jn-receive', 'id-jn-or')).toEqual(['TriggeringRelationship']);
    expect(model.allowedRelationshipTypesBetween('id-jn-or', 'id-jn-pay')).toEqual(['TriggeringRelationship']);

    // Grouping and Location may aggregate or compose a Junction whatever its other relationships are
    model.upsertElement({ id: 'id-grouping', type: 'Grouping', name: 'Grouping' });
    expect(model.allowedRelationshipTypesBetween('id-grouping', 'id-jn-or')).toEqual(
      expect.arrayContaining(['AggregationRelationship', 'CompositionRelationship'])
    );
  });

  it('should not let a relationship connect to itself or to one of its own endpoints', async () => {
    const model = await parseFile('tests/fixtures/roundtrip/junctions.archimate');
    expect(model.allowedRelationshipTypesBetween('id-jn-r1', 'id-jn-r1')).toEqual([]);
    expect(model.allowedRelationshipTypesBetween('id-jn-receive', 'id-jn-r1')).toEqual([]);
    expect(model.allowedRelationshipTypesBetween('id-jn-r1', 'id-jn-or')).toEqual([]);
    expect(model.allowedRelationshipTypesBetween('id-jn-pay', 'id-jn-r1')).toEqual(['AssociationRelationship']);
  });

  it('should return an empty list for an unknown id or a view', () => {
    const model = new Archimate();
    model.upsertElement({ id: 'id-actor', type: 'BusinessActor', name: 'Actor' });
    const view = model.createView('View');

    expect(model.allowedRelationshipTypesBetween('id-actor', 'id-missing')).toEqual([]);
    expect(model.allowedRelationshipTypesBetween('id-missing', 'id-actor')).toEqual([]);
    expect(model.allowedRelationshipTypesBetween('id-actor', view.id)).toEqual([]);
  });
});
