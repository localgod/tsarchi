import { describe, expect, it } from 'vite-plus/test';
import { readFile } from 'fs/promises';
import { Archimate } from '../src/Archimate.mjs';
import { Viewpoint } from '../src/constants/archi-codes.mjs';
import {
  allowedElementTypesForViewpoint,
  archimateApplicationElementTypes,
  archimateBusinessElementTypes,
  archimateImplementationMigrationElementTypes,
  archimateMotivationElementTypes,
  archimateStrategyElementTypes,
  archimateTechnologyElementTypes,
} from '../src/constants/archimate-mappings.mjs';
import type { ArchimateElementType } from '../src/constants/archimate-mappings.mjs';
import { modelXml } from './helpers.mjs';

const physical = ['Equipment', 'Facility', 'DistributionNetwork', 'Material'];

/** The element types in each $…$ group of Archi's viewpoints.xml, as Archi's palette groups them. */
const groups: Record<string, readonly string[]> = {
  $StrategyElements$: archimateStrategyElementTypes,
  $BusinessElements$: archimateBusinessElementTypes,
  $ApplicationElements$: archimateApplicationElementTypes,
  $TechnologyElements$: archimateTechnologyElementTypes.filter(type => !physical.includes(type)),
  $PhysicalElements$: physical,
  $MotivationElements$: archimateMotivationElementTypes,
  $ImplementationMigrationElements$: archimateImplementationMigrationElementTypes,
};

/** Every element type, from a viewpoint without rules. */
const allElementTypes = allowedElementTypesForViewpoint('')!;

/** Archi's viewpoints.xml, read directly: the element types listed per viewpoint, with groups expanded. */
async function archiViewpoints(): Promise<Map<string, Set<string>>> {
  const xml = await readFile('tests/fixtures/archi/viewpoints.xml', 'utf-8');
  const viewpoints = new Map<string, Set<string>>();
  for (const [, id, body] of xml.matchAll(/<viewpoint id="(\w+)">([\s\S]*?)<\/viewpoint>/g)) {
    const concepts = [...body.matchAll(/<concept>([^<]+)<\/concept>/g)].map(([, concept]) => concept);
    viewpoints.set(id, new Set(concepts.flatMap(concept => groups[concept] ?? [concept])));
  }
  return viewpoints;
}

describe('allowedElementTypesForViewpoint', () => {
  it("matches Archi's definitions for all 25 viewpoints, with Junction and Grouping in each", async () => {
    const viewpoints = await archiViewpoints();

    expect([...viewpoints.keys()].sort()).toEqual(Object.values(Viewpoint).sort());
    expect(viewpoints.size).toBe(25);
    for (const [id, listed] of viewpoints) {
      // A viewpoint listing nothing (Layered) allows everything, as Archi's file notes.
      const expected =
        listed.size === 0
          ? allElementTypes
          : allElementTypes.filter(type => listed.has(type) || type === 'Junction' || type === 'Grouping');
      expect(allowedElementTypesForViewpoint(id), id).toEqual(expected);
      for (const type of listed) expect(allElementTypes, `${type} in ${id}`).toContain(type);
    }
  });

  it('lists the types in model order', () => {
    expect(allowedElementTypesForViewpoint(Viewpoint.Organization)).toEqual([
      'BusinessActor',
      'BusinessRole',
      'BusinessCollaboration',
      'BusinessInterface',
      'Location',
      'Grouping',
      'Junction',
    ]);
    expect(allowedElementTypesForViewpoint(Viewpoint.Migration)).toEqual(['Plateau', 'Gap', 'Grouping', 'Junction']);
  });

  it('allows every element type, and no relationship or view type, for no viewpoint and for Layered', () => {
    expect(allElementTypes).toHaveLength(61);
    expect(allElementTypes).not.toContain('AssociationRelationship');
    expect(allElementTypes).not.toContain('ArchimateDiagramModel');
    expect(allowedElementTypesForViewpoint(Viewpoint.Layered)).toEqual(allElementTypes);
  });

  it('returns null for a viewpoint Archi does not have', () => {
    expect(allowedElementTypesForViewpoint('no_such_viewpoint')).toBeNull();
    expect(allowedElementTypesForViewpoint('constructor')).toBeNull();
  });
});

describe('validateModel and viewpoints', () => {
  function technologyView(): { archimate: Archimate; viewId: string } {
    const archimate = new Archimate();
    const elements: [string, ArchimateElementType][] = [
      ['node', 'Node'],
      ['actor', 'BusinessActor'],
      ['goal', 'Goal'],
      ['junction', 'Junction'],
      ['grouping', 'Grouping'],
    ];
    for (const [id, type] of elements) archimate.upsertElement({ id, type, name: type === 'Junction' ? '' : id });
    archimate.upsertRelationship({ id: 'assoc', type: 'AssociationRelationship', name: '', source: 'actor', target: 'node' });
    const viewId = archimate.createView('Technology', { viewpoint: Viewpoint.Technology }).id;
    return { archimate, viewId };
  }
  const bounds = { x: 0, y: 0, width: 120, height: 55 };

  it('warns about an element the view’s viewpoint does not allow, also nested, and still saves', () => {
    const { archimate, viewId } = technologyView();
    archimate.addDiagramObject(viewId, 'node', bounds, { id: 'id-node-object' });
    const group = archimate.addGroup(viewId, 'Group', { x: 200, y: 0, width: 400, height: 300 })!;
    archimate.addDiagramObject(viewId, 'actor', bounds, { id: 'id-actor-object', parentId: group.id });
    archimate.addDiagramObject(viewId, 'goal', bounds, { id: 'id-goal-object', parentId: 'id-node-object' });
    archimate.addConnection(viewId, 'id-actor-object', 'id-node-object', 'assoc');

    expect(archimate.validateModel()).toEqual([
      {
        code: 'diagram-object-not-in-viewpoint',
        severity: 'warning',
        message: `Diagram object "id-goal-object" in view "${viewId}" shows Goal "goal", which the view's viewpoint "technology" does not allow.`,
        path: 'folder.diagrams.elements[0].children[0].children[0]',
        id: 'id-goal-object',
      },
      {
        code: 'diagram-object-not-in-viewpoint',
        severity: 'warning',
        message: `Diagram object "id-actor-object" in view "${viewId}" shows BusinessActor "actor", which the view's viewpoint "technology" does not allow.`,
        path: 'folder.diagrams.elements[0].children[1].children[0]',
        id: 'id-actor-object',
      },
    ]);
    expect(() => archimate.assertValidModel()).not.toThrow();
    expect(Archimate.fromXml(archimate.toXml()).getView(viewId)).toEqual(archimate.getView(viewId));
  });

  it('allows Junction and Grouping in any viewpoint', () => {
    const { archimate, viewId } = technologyView();
    archimate.addDiagramObject(viewId, 'junction', { x: 0, y: 0, width: 15, height: 15 });
    archimate.addDiagramObject(viewId, 'grouping', bounds);

    expect(archimate.validateModel()).toEqual([]);
  });

  it('does not warn without a viewpoint, for Layered, or for a viewpoint Archi does not have', () => {
    const xml = modelXml(`  <folder name="Business" id="id-business" type="business">
    <element xsi:type="archimate:BusinessActor" name="Actor" id="actor"/>
  </folder>
  <folder name="Views" id="id-views" type="diagrams">
    <element xsi:type="archimate:ArchimateDiagramModel" name="None" id="id-none">
      <child xsi:type="archimate:DiagramObject" id="id-1" archimateElement="actor"><bounds x="0" y="0" width="120" height="55"/></child>
    </element>
    <element xsi:type="archimate:ArchimateDiagramModel" name="Layered" id="id-layered" viewpoint="layered">
      <child xsi:type="archimate:DiagramObject" id="id-2" archimateElement="actor"><bounds x="0" y="0" width="120" height="55"/></child>
    </element>
    <element xsi:type="archimate:ArchimateDiagramModel" name="Unknown" id="id-unknown" viewpoint="no_such_viewpoint">
      <child xsi:type="archimate:DiagramObject" id="id-3" archimateElement="actor"><bounds x="0" y="0" width="120" height="55"/></child>
    </element>
    <element xsi:type="archimate:ArchimateDiagramModel" name="Physical" id="id-physical" viewpoint="physical">
      <child xsi:type="archimate:DiagramObject" id="id-4" archimateElement="actor"><bounds x="0" y="0" width="120" height="55"/></child>
    </element>
  </folder>`);

    expect(Archimate.fromXml(xml).validateModel()).toEqual([
      expect.objectContaining({ code: 'diagram-object-not-in-viewpoint', severity: 'warning', id: 'id-4' }),
    ]);
  });

  it('does not report an element of a type tsarchi does not know', () => {
    const xml = modelXml(`  <folder name="Other" id="id-other" type="other">
    <element xsi:type="archimate:FutureThing" name="Future" id="future"/>
  </folder>
  <folder name="Views" id="id-views" type="diagrams">
    <element xsi:type="archimate:ArchimateDiagramModel" name="Migration" id="id-migration" viewpoint="migration">
      <child xsi:type="archimate:DiagramObject" id="id-1" archimateElement="future"><bounds x="0" y="0" width="120" height="55"/></child>
    </element>
  </folder>`);

    expect(
      Archimate.fromXml(xml)
        .validateModel()
        .map(issue => issue.code)
    ).toEqual(['unknown-type']);
  });
});
