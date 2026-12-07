import { describe, expect, it, vi } from 'vite-plus/test';
import { readFile } from 'fs/promises';
import { Archimate } from '../src/Archimate.mjs';
import type { Child } from '../src/interfaces/Child.mjs';
import type { Model } from '../src/interfaces/Model.mjs';
import type { ModelContent } from '../src/interfaces/Model.mjs';
import { ModelIndex } from '../src/internal/ModelIndex.mjs';
import { modelXml } from './helpers.mjs';

type IndexInternals = {
  ids?: Map<string, number>;
  elements?: Map<string, { folderKey: string; element: object }>;
  relationships?: Map<string, object[]>;
  views?: Map<string, Set<string>>;
  modelIds(): Iterable<string>;
};

const internals = (archimate: Archimate) => archimate as unknown as { model: Model; content: ModelContent; index: ModelIndex };

/** Builds every lookup, so that the next change has to keep them current rather than leave them to be built. */
function buildIndex(archimate: Archimate): void {
  const { index } = internals(archimate);
  index.hasId('');
  index.element('');
  index.relationshipsOf('');
  index.viewsShowing('');
}

/** Checks that what the index holds is what it would build from the model now. */
function expectIndexCurrent(archimate: Archimate): void {
  const { model, content, index } = internals(archimate);
  const cached = index as unknown as IndexInternals;
  const fresh = new ModelIndex(
    () => model,
    () => content.profiles
  ) as unknown as IndexInternals;

  if (cached.ids) {
    const counts = new Map<string, number>();
    for (const id of fresh.modelIds()) counts.set(id, (counts.get(id) ?? 0) + 1);
    const sorted = (ids: Map<string, number>) => [...ids].sort(([a], [b]) => a.localeCompare(b));
    expect(sorted(cached.ids)).toEqual(sorted(counts));
  }

  if (cached.elements) {
    (fresh as unknown as ModelIndex).element('');
    expect([...cached.elements.keys()].sort()).toEqual([...fresh.elements!.keys()].sort());
    for (const [id, entry] of fresh.elements!) {
      expect(cached.elements.get(id)?.folderKey).toBe(entry.folderKey);
      expect(cached.elements.get(id)?.element).toBe(entry.element);
    }
  }

  // The views that show a concept may include views that no longer do, but never leave one out.
  if (cached.views) {
    (fresh as unknown as ModelIndex).viewsShowing('');
    for (const [conceptId, views] of fresh.views!) {
      for (const viewId of views) expect(cached.views.get(conceptId)?.has(viewId), `${conceptId} in ${viewId}`).toBe(true);
    }
  }

  if (cached.relationships) {
    (fresh as unknown as ModelIndex).relationshipsOf('');
    expect([...cached.relationships.keys()].sort()).toEqual([...fresh.relationships!.keys()].sort());
    for (const [id, relationships] of fresh.relationships!) {
      expect(cached.relationships.get(id)).toHaveLength(relationships.length);
      relationships.forEach((relationship, i) => expect(cached.relationships!.get(id)![i]).toBe(relationship));
    }
  }
}

function modelWithView() {
  const archimate = new Archimate();
  archimate.upsertElement({ id: 'app-a', name: 'A', type: 'ApplicationComponent' });
  archimate.upsertElement({ id: 'app-b', name: 'B', type: 'ApplicationComponent' });
  archimate.upsertElement({ id: 'node', name: 'Node', type: 'Node' });
  archimate.upsertRelationship({ id: 'flow', name: 'Data', type: 'FlowRelationship', source: 'app-a', target: 'app-b' });
  // Not shown in the view, so its ends can change.
  archimate.upsertRelationship({ id: 'back', name: 'Back', type: 'FlowRelationship', source: 'app-b', target: 'app-a' });
  const view = archimate.createView('View');
  const a = archimate.addDiagramObject(view.id, 'app-a', { x: 0, y: 0, width: 120, height: 55 })!;
  const b = archimate.addDiagramObject(view.id, 'app-b', { x: 200, y: 0, width: 120, height: 55 })!;
  archimate.addConnection(view.id, a.id, b.id, 'flow');
  return { archimate, viewId: view.id, objectIds: [a.id, b.id] };
}

describe('the lookups behind hasId, getElement and findRelationshipsForElement', () => {
  const changes: [string, (archimate: Archimate, viewId: string, objectIds: string[]) => unknown][] = [
    ['upsertElement (new)', archimate => archimate.upsertElement({ name: 'C', type: 'ApplicationComponent' })],
    ['upsertElement (new, with id)', archimate => archimate.upsertElement({ id: 'app-c', name: 'C', type: 'ApplicationComponent' })],
    ['upsertElement (existing)', archimate => archimate.upsertElement({ id: 'app-a', name: 'A2', type: 'ApplicationComponent' })],
    [
      'upsertElement (existing view, new children)',
      (archimate, viewId) => archimate.upsertElement({ id: viewId, name: 'V', type: 'ArchimateDiagramModel', child: [] }),
    ],
    ['updateElement (name)', archimate => archimate.updateElement('app-a', { name: 'A2' })],
    ['updateElement (type moves it to another folder)', archimate => archimate.updateElement('app-a', { type: 'BusinessActor' })],
    ['updateElement (relationship target)', archimate => archimate.updateElement('back', { target: 'node' })],
    ['changeType (elements, a relationship becomes an Association)', archimate => archimate.changeType(['app-a', 'node'], 'BusinessActor')],
    ['changeType (relationship)', archimate => archimate.changeType(['flow', 'back'], 'TriggeringRelationship')],
    [
      'updateElement (view children)',
      (archimate, viewId) =>
        archimate.updateElement(viewId, {
          child: [
            { id: 'new-object', type: 'DiagramObject', archimateElement: 'node', bounds: { x: 0, y: 0, width: 1, height: 1 } } as Child,
          ],
        }),
    ],
    ['deleteElement (element)', archimate => archimate.deleteElement('app-b')],
    ['deleteElement (relationship)', archimate => archimate.deleteElement('flow')],
    [
      'upsertRelationship (new)',
      archimate => archimate.upsertRelationship({ name: '', type: 'ServingRelationship', source: 'app-b', target: 'app-a' }),
    ],
    [
      'upsertRelationship (existing)',
      archimate => archimate.upsertRelationship({ id: 'back', name: '', type: 'FlowRelationship', source: 'app-b', target: 'node' }),
    ],
    ['reverseRelationship', archimate => archimate.reverseRelationship('flow')],
    ['deleteRelationship', archimate => archimate.deleteRelationship('flow')],
    ['createView', archimate => archimate.createView('Other')],
    ['addDiagramObject', (archimate, viewId) => archimate.addDiagramObject(viewId, 'node', { x: 0, y: 0, width: 1, height: 1 })],
    [
      'addGroup and addDiagramObject into the group',
      (archimate, viewId) => {
        const group = archimate.addGroup(viewId, 'Group', { x: 0, y: 0, width: 300, height: 300 })!;
        archimate.addDiagramObject(viewId, 'node', { x: 10, y: 10, width: 1, height: 1 }, { parentId: group.id });
      },
    ],
    [
      'addGroup into a diagram object',
      (archimate, viewId, [a]) => archimate.addGroup(viewId, 'Group', { x: 0, y: 0, width: 10, height: 10 }, { parentId: a }),
    ],
    ['addNote', (archimate, viewId) => archimate.addNote(viewId, 'Note', { x: 0, y: 0, width: 185, height: 80 })],
    ['addLegend', (archimate, viewId) => archimate.addLegend(viewId, { x: 0, y: 0, width: 210, height: 320 })],
    [
      'addNote into a diagram object',
      (archimate, viewId, [a]) => archimate.addNote(viewId, 'Note', { x: 0, y: 0, width: 185, height: 80 }, { parentId: a }),
    ],
    [
      'addViewReference',
      (archimate, viewId) => {
        const other = archimate.createView('Other');
        archimate.addViewReference(other.id, viewId, { x: 0, y: 0, width: 120, height: 55 });
      },
    ],
    ['addConnection', (archimate, viewId, [a, b]) => archimate.addConnection(viewId, b, a)],
    [
      'addConnection (to a connection)',
      (archimate, viewId) => {
        archimate.upsertRelationship({ id: 'about', type: 'AssociationRelationship', source: 'node', target: 'flow' });
        const node = archimate.addDiagramObject(viewId, 'node', { x: 0, y: 200, width: 120, height: 55 })!;
        const flow = archimate.getView(viewId)!.children[0].sourceConnections[0].id;
        archimate.addConnection(viewId, node.id, flow, 'about');
      },
    ],
    ['deleteView', (archimate, viewId) => archimate.deleteView(viewId)],
    [
      'deleteView (with a reference to it in another view)',
      (archimate, viewId) => {
        const other = archimate.createView('Other');
        const reference: Child = { id: 'ref', type: 'DiagramModelReference', model: viewId, bounds: { x: 0, y: 0, width: 1, height: 1 } };
        archimate.updateElement(other.id, { child: [reference] });
        buildIndex(archimate);
        archimate.deleteView(viewId);
      },
    ],
    ['deleteElement (view)', (archimate, viewId) => archimate.deleteElement(viewId)],
    ['deleteElement (element on a view)', archimate => archimate.deleteElement('app-a')],
    ['removeDiagramObject', (archimate, viewId, [a]) => archimate.removeDiagramObject(viewId, a)],
    [
      'removeConnection',
      (archimate, viewId) => archimate.removeConnection(viewId, archimate.getView(viewId)!.children[0].sourceConnections[0].id),
    ],
    ['removeFromView', (archimate, viewId, [a, b]) => archimate.removeFromView(viewId, [a, b])],
    [
      'removeDiagramObject and removeFromView, keeping children',
      (archimate, viewId, [a, b]) => {
        const group = archimate.addGroup(viewId, 'Group', { x: 0, y: 0, width: 300, height: 300 })!;
        const inner = archimate.addGroup(viewId, 'Inner', { x: 10, y: 10, width: 100, height: 100 }, { parentId: group.id })!;
        archimate.addDiagramObject(viewId, 'node', { x: 10, y: 10, width: 1, height: 1 }, { parentId: inner.id });
        archimate.removeDiagramObject(viewId, group.id, { keepChildren: true });
        archimate.removeFromView(viewId, [inner.id, a, b], { keepChildren: true });
      },
    ],
    ['duplicateView', (archimate, viewId) => archimate.duplicateView(viewId)],
    ['createFolder', archimate => archimate.createFolder(archimate.getFolder('application').id, { name: 'Sub' })],
    [
      'deleteFolder',
      archimate => {
        const folder = archimate.createFolder(archimate.getFolder('application').id, { name: 'Sub' });
        archimate.moveElementToFolder('app-a', folder.id);
        buildIndex(archimate);
        archimate.deleteFolder(folder.id);
      },
    ],
    ['setProfiles', archimate => archimate.setProfiles([{ id: 'profile', name: 'Draft', conceptType: 'ApplicationComponent' }])],
    ['restore', archimate => archimate.restore(new Archimate().snapshot())],
  ];

  it.each(changes)('should stay current after %s', (_, change) => {
    const { archimate, viewId, objectIds } = modelWithView();
    buildIndex(archimate);

    change(archimate, viewId, objectIds);

    expectIndexCurrent(archimate);
  });

  it('should stay current through a series of changes', () => {
    const { archimate, viewId, objectIds } = modelWithView();
    for (const [, change] of changes.slice(0, -1)) {
      buildIndex(archimate);
      try {
        change(archimate, viewId, objectIds);
      } catch {
        // Some changes no longer apply after earlier ones, such as deleting what is already deleted.
      }
      expectIndexCurrent(archimate);
    }
  });
});

describe('the lookups on a model with duplicate ids', () => {
  it('should still know an id used twice when one use is removed', () => {
    const { archimate, viewId, objectIds } = modelWithView();
    // A diagram object that shares its id with an element, as an invalid file can have
    const copy: Child = { id: 'app-a', type: 'Note', bounds: { x: 0, y: 0, width: 1, height: 1 } };
    const view = archimate.getElement(viewId)!;
    archimate.updateElement(viewId, { child: [...view.child!, copy] });
    buildIndex(archimate);

    archimate.removeDiagramObject(viewId, 'app-a');
    expect(archimate.hasId('app-a')).toBe(true);
    expect(archimate.getElement('app-a')?.name).toBe('A');
    expectIndexCurrent(archimate);

    archimate.removeDiagramObject(viewId, objectIds[0]);
    expectIndexCurrent(archimate);
  });

  it('should find the other element with the same id after one is deleted', () => {
    const archimate = Archimate.fromXml(
      modelXml(`  <folder name="Business" id="id-b" type="business">
    <element xsi:type="archimate:BusinessActor" name="First" id="id-dup"/>
    <element xsi:type="archimate:BusinessActor" name="Second" id="id-dup"/>
  </folder>`)
    );
    buildIndex(archimate);

    expect(archimate.deleteElement('id-dup')).toBe(true);
    expect(archimate.getElement('id-dup')?.name).toBe('Second');
    expect(archimate.hasId('id-dup')).toBe(true);
    expectIndexCurrent(archimate);
  });
});

describe('deleteElement with the views that show the element', () => {
  function modelWithViews() {
    const { archimate, viewId, objectIds } = modelWithView();
    // A second view showing both elements and the relationship, and a third that shows neither
    const other = archimate.createView('Other');
    const a = archimate.addDiagramObject(other.id, 'app-a', { x: 0, y: 0, width: 1, height: 1 })!;
    const b = archimate.addDiagramObject(other.id, 'app-b', { x: 0, y: 0, width: 1, height: 1 })!;
    archimate.addConnection(other.id, a.id, b.id, 'flow');
    const unrelated = archimate.createView('Unrelated');
    archimate.addDiagramObject(unrelated.id, 'node', { x: 0, y: 0, width: 1, height: 1 });
    return { archimate, views: [viewId, other.id, unrelated.id], objectIds };
  }
  const objects = (archimate: Archimate, viewId: string) => archimate.getView(viewId)!.children.map(child => child.archimateElement);
  const connections = (archimate: Archimate, viewId: string) =>
    archimate.getView(viewId)!.children.flatMap(child => child.sourceConnections.map(connection => connection.archimateRelationship));

  it('removes the diagram objects and connections from every view that shows them', () => {
    const { archimate, views } = modelWithViews();
    buildIndex(archimate);

    archimate.deleteElement('app-a');

    expect(views.map(view => objects(archimate, view))).toEqual([['app-b'], ['app-b'], ['node']]);
    expect(views.map(view => connections(archimate, view))).toEqual([[], [], []]);
    expect(archimate.validateModel().filter(issue => issue.severity === 'error')).toEqual([]);
    expectIndexCurrent(archimate);
  });

  it('removes the connections of a deleted relationship from every view', () => {
    const { archimate, views } = modelWithViews();
    buildIndex(archimate);

    archimate.deleteElement('flow');

    expect(views.map(view => connections(archimate, view))).toEqual([[], [], []]);
    expectIndexCurrent(archimate);
  });

  it('finds what was added after the lookup was built, in new, copied and edited views', () => {
    const { archimate, views } = modelWithViews();
    buildIndex(archimate);
    archimate.addDiagramObject(views[2], 'app-a', { x: 0, y: 0, width: 1, height: 1 });
    const copy = archimate.duplicateView(views[1])!;
    const edited = archimate.createView('Edited');
    archimate.updateElement(edited.id, {
      child: [{ id: 'id-x', type: 'DiagramObject', archimateElement: 'app-a', bounds: { x: 0, y: 0, width: 1, height: 1 } }],
    });

    archimate.deleteElement('app-a');

    expect([...views, copy.id, edited.id].map(view => objects(archimate, view).includes('app-a'))).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expectIndexCurrent(archimate);
  });

  it('does not walk views that do not show the element', () => {
    const { archimate, views } = modelWithViews();
    buildIndex(archimate);
    const unrelated = internals(archimate).model.diagrams.elements!.find(view => view.id === views[2])!;
    const child = Object.getOwnPropertyDescriptor(unrelated, 'child')!;
    let reads = 0;
    Object.defineProperty(unrelated, 'child', {
      configurable: true,
      enumerable: true,
      get: () => {
        reads++;
        return child.value;
      },
      set: value => {
        child.value = value;
      },
    });

    archimate.deleteElement('app-a');

    expect(reads).toBe(0);
    Object.defineProperty(unrelated, 'child', child);
  });
});

describe('findRelationshipsBetween', () => {
  it('should find the relationships in folder order, in one or both directions and of one type', () => {
    const { archimate } = modelWithView();
    archimate.upsertRelationship({ id: 'back', name: '', type: 'FlowRelationship', source: 'app-b', target: 'app-a' });
    archimate.upsertRelationship({ id: 'serve', name: '', type: 'ServingRelationship', source: 'app-a', target: 'app-b' });
    const ids = (relationships: { id: string }[]) => relationships.map(relationship => relationship.id);

    expect(ids(archimate.findRelationshipsBetween('app-a', 'app-b'))).toEqual(['flow', 'serve']);
    expect(ids(archimate.findRelationshipsBetween('app-a', 'app-b', { bidirectional: true }))).toEqual(['flow', 'back', 'serve']);
    expect(ids(archimate.findRelationshipsBetween('app-a', 'app-b', { type: 'ServingRelationship' }))).toEqual(['serve']);
    expect(archimate.findRelationshipsBetween('app-a', 'node')).toEqual([]);
  });
});

describe('upsertRelationship with an id that is in use', () => {
  it('should throw when the id is used by an element, and leave the model unchanged', () => {
    const { archimate } = modelWithView();

    expect(() =>
      archimate.upsertRelationship({ id: 'app-a', name: '', type: 'FlowRelationship', source: 'app-b', target: 'node' })
    ).toThrow('ID "app-a" is already in use.');
    expect(archimate.listRelationships().map(relationship => relationship.id)).toEqual(['flow', 'back']);
    expect(archimate.validateModel().filter(issue => issue.code === 'duplicate-id')).toEqual([]);
  });

  it('should throw when the id is used by a diagram object', () => {
    const { archimate, objectIds } = modelWithView();

    expect(() =>
      archimate.upsertRelationship({ id: objectIds[0], name: '', type: 'FlowRelationship', source: 'app-b', target: 'node' })
    ).toThrow('is already in use');
  });
});

describe('building a model', () => {
  it('should list the ids in the model once, not on every insert', () => {
    const walk = vi.spyOn(ModelIndex.prototype as unknown as IndexInternals, 'modelIds');
    const archimate = new Archimate();
    const view = archimate.createView('View');
    let previous: string | undefined;
    for (let i = 0; i < 50; i++) {
      archimate.upsertElement({ id: `app-${i}`, name: `App ${i}`, type: 'ApplicationComponent' });
      archimate.upsertElement({ name: `Unnamed ${i}`, type: 'ApplicationComponent' });
      if (i > 0)
        archimate.upsertRelationship({ id: `flow-${i}`, name: '', type: 'FlowRelationship', source: `app-${i - 1}`, target: `app-${i}` });
      const object = archimate.addDiagramObject(view.id, `app-${i}`, { x: i * 10, y: 0, width: 120, height: 55 })!;
      if (previous) archimate.addConnection(view.id, previous, object.id, `flow-${i}`);
      previous = object.id;
    }

    expect(walk).toHaveBeenCalledTimes(1);
    walk.mockRestore();
  });
});

describe('hasId on a loaded model', () => {
  it('should find a connection nested in a connection', async () => {
    const archimate = Archimate.fromXml(await readFile('tests/fixtures/roundtrip/connection-to-connection.archimate', 'utf8'));

    expect(archimate.hasId('id-assignment-association-connection')).toBe(true);
  });
});
