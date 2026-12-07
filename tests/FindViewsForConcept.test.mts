import { describe, expect, it } from 'vite-plus/test';
import type { Archimate } from '../src/Archimate.mjs';
import type { ViewChild } from '../src/interfaces/ViewChild.mjs';
import type { ViewConnection } from '../src/interfaces/View.mjs';
import { loadFile } from './helpers.mjs';

const deleteHandler = 'tests/fixtures/archi/testDeleteHandler.archimate';

/** What findViewsForConcept should return, worked out by walking every view through getView. */
function walkViews(archimate: Archimate, id: string): { viewId: string; ids: string[] }[] {
  const found: { viewId: string; ids: string[] }[] = [];
  const connections = (list: ViewConnection[]): ViewConnection[] => list.flatMap(c => [c, ...connections(c.sourceConnections)]);
  const visit = (children: ViewChild[], ids: string[]): void => {
    for (const child of children) {
      if (child.archimateElement === id) ids.push(child.id);
      for (const connection of connections(child.sourceConnections)) if (connection.archimateRelationship === id) ids.push(connection.id);
      visit(child.children, ids);
    }
  };
  for (const view of archimate.listViews()) {
    const ids: string[] = [];
    visit(view.children, ids);
    if (ids.length > 0) found.push({ viewId: view.id, ids });
  }
  return found;
}

describe('findViewsForConcept', () => {
  it('lists the views showing an element, with every object showing it, also more than once and nested', async () => {
    const archimate = await loadFile(deleteHandler);

    // The Business Actor is shown once in "1 View" and twice in "2 View", once nested in a group.
    expect(archimate.findViewsForConcept('31a27739')).toEqual([
      { viewId: '17cdf396', ids: ['9b593b46'] },
      { viewId: '12917bec', ids: ['f350ad47', 'afd386c1'] },
    ]);
  });

  it('lists the views showing a relationship, with every connection showing it', async () => {
    const archimate = await loadFile(deleteHandler);

    expect(archimate.findViewsForConcept('3bede7f0')).toEqual([
      { viewId: '17cdf396', ids: ['5c85e0d2'] },
      { viewId: '12917bec', ids: ['7958363b', 'db268768'] },
    ]);
  });

  it('lists the objects of an element nested at several depths in file order', async () => {
    const archimate = await loadFile('tests/fixtures/roundtrip/nested-diagram-objects.archimate');

    expect(archimate.findViewsForConcept('id-portal')).toEqual([
      {
        viewId: 'id-nested-view',
        ids: ['id-portal-object', 'id-deep-portal-object', 'id-nested-portal-object', 'id-group-portal-object'],
      },
    ]);
    // A relationship drawn from a connection nested in an object
    expect(archimate.findViewsForConcept('id-rel-api-db')).toEqual([{ viewId: 'id-nested-view', ids: ['id-api-to-db'] }]);
  });

  it('agrees with a walk over every view for every element and relationship in Archisurance', async () => {
    const archimate = await loadFile('tests/fixtures/archi/Archisurance.archimate');
    const ids = [...archimate.listElements(), ...archimate.listRelationships()].map(concept => concept.id);

    expect(ids.length).toBeGreaterThan(100);
    for (const id of ids) expect(archimate.findViewsForConcept(id), id).toEqual(walkViews(archimate, id));
    // Customer File is shown twice in the Business Process View and once in the Information Structure View.
    expect(archimate.findViewsForConcept('674')).toEqual([
      { viewId: '3761', ids: ['3786', 'e1dfdab4'] },
      { viewId: '3821', ids: ['3831'] },
    ]);
  });

  it('returns an empty list for an unknown id, a view, a folder and a concept on no view', async () => {
    const archimate = await loadFile(deleteHandler);
    const unshown = archimate.upsertElement({ id: 'id-unshown', type: 'Node', name: 'Unshown' });

    expect(archimate.findViewsForConcept('id-missing')).toEqual([]);
    expect(archimate.findViewsForConcept('17cdf396')).toEqual([]);
    expect(archimate.findViewsForConcept(archimate.getFolder('diagrams').id)).toEqual([]);
    expect(archimate.findViewsForConcept(unshown.id)).toEqual([]);
  });

  it('follows changes to the views', async () => {
    const archimate = await loadFile(deleteHandler);
    const view = archimate.createView('New');
    const added = archimate.addDiagramObject(view.id, '31a27739', { x: 0, y: 0, width: 120, height: 55 })!;

    expect(archimate.findViewsForConcept('31a27739').at(-1)).toEqual({ viewId: view.id, ids: [added.id] });

    archimate.removeDiagramObject('17cdf396', '9b593b46');
    archimate.removeDiagramObject(view.id, added.id);
    expect(archimate.findViewsForConcept('31a27739')).toEqual([{ viewId: '12917bec', ids: ['f350ad47', 'afd386c1'] }]);
    expect(archimate.findViewsForConcept('3bede7f0')).toEqual([{ viewId: '12917bec', ids: ['7958363b', 'db268768'] }]);
  });
});
