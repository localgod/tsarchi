import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { archimateRelationshipTypes } from '../src/constants/archimate-mappings.mjs';
import type { RelationshipInput } from '../src/interfaces/Relationship.mjs';
import { parseFile } from './helpers.mjs';

const junctions = 'tests/fixtures/roundtrip/junctions.archimate';

describe('checkRelationship', () => {
  it.each<[string, RelationshipInput]>([
    ['unknown-type', { type: 'BusinessActor' as RelationshipInput['type'], source: 'id-jn-receive', target: 'id-jn-assess' }],
    // The type is checked first
    ['unknown-type', { type: 'NoSuchRelationship' as RelationshipInput['type'], source: 'id-missing', target: 'id-missing' }],
    ['unknown-access-type', { type: 'AccessRelationship', source: 'id-jn-receive', target: 'id-jn-assess', accessType: 9 }],
    ['relationship-missing-source', { type: 'FlowRelationship', source: 'id-missing', target: 'id-jn-assess' }],
    ['relationship-missing-target', { type: 'FlowRelationship', source: 'id-jn-receive', target: 'id-missing' }],
    ['relationship-missing-target', { type: 'FlowRelationship', source: 'id-jn-receive', target: 'VIEW' }],
    ['relationship-type-not-allowed', { type: 'RealizationRelationship', source: 'id-jn-receive', target: 'id-jn-actor' }],
    ['relationship-endpoint-not-allowed', { type: 'AssociationRelationship', source: 'id-jn-r1', target: 'id-jn-r1' }],
    ['junction-relationship-type-mismatch', { type: 'FlowRelationship', source: 'id-jn-receive', target: 'id-jn-or' }],
    ['duplicate-id', { id: 'id-jn-receive', type: 'FlowRelationship', source: 'id-jn-receive', target: 'id-jn-assess' }],
  ])('should report %s with the message upsertRelationship throws', async (code, input) => {
    const model = await parseFile(junctions);
    model.upsertElement({ id: 'id-jn-actor', type: 'BusinessActor', name: 'Actor' });
    // 'VIEW' stands for the id createView generates
    const viewId = model.createView('View').id;
    if (input.target === 'VIEW') input = { ...input, target: viewId };
    const before = model.toXml();

    const issue = model.checkRelationship(input);

    expect(issue?.code).toBe(code);
    expect(() => model.upsertRelationship(input)).toThrowError(issue!.message);
    expect(model.toXml()).toBe(before);
  });

  it('should return null for a relationship upsertRelationship saves, new or updated, without saving it', async () => {
    const model = await parseFile(junctions);
    const before = model.toXml();

    expect(model.checkRelationship({ type: 'TriggeringRelationship', source: 'id-jn-receive', target: 'id-jn-or' })).toBeNull();
    expect(model.checkRelationship({ id: 'id-new', type: 'FlowRelationship', source: 'id-jn-receive', target: 'id-jn-assess' })).toBeNull();
    // Updating a relationship keeps its id
    expect(
      model.checkRelationship({ id: 'id-jn-r1', type: 'TriggeringRelationship', source: 'id-jn-receive', target: 'id-jn-or' })
    ).toBeNull();
    expect(model.toXml()).toBe(before);
  });

  it('should agree with allowedRelationshipTypesBetween for every pair in the Junction fixture', async () => {
    const model = await parseFile(junctions);
    const ids = [...model.listElements(), ...model.listRelationships()].map(element => element.id);
    for (const source of ids) {
      for (const target of ids) {
        const allowed = model.allowedRelationshipTypesBetween(source, target);
        const accepted = archimateRelationshipTypes.filter(type => model.checkRelationship({ type, source, target }) === null);
        expect(accepted, `${source} -> ${target}`).toEqual(allowed);
      }
    }
  });

  it('should not change an empty model', () => {
    const model = new Archimate();
    expect(model.checkRelationship({ type: 'FlowRelationship', source: 'id-a', target: 'id-b' })?.code).toBe('relationship-missing-source');
    expect(model.listRelationships()).toEqual([]);
  });
});
