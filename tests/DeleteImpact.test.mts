import { describe, it, expect } from 'vite-plus/test';
import { readdirSync } from 'fs';
import { Archimate } from '../src/Archimate.mjs';
import type { DeleteImpact } from '../src/interfaces/DeleteImpact.mjs';
import type { Folder } from '../src/interfaces/Folder.mjs';
import type { FolderKey } from '../src/interfaces/Model.mjs';
import type { ViewConnection } from '../src/interfaces/View.mjs';
import type { ViewChild } from '../src/interfaces/ViewChild.mjs';
import { archimateToSchema } from '../src/internal/SchemaAccess.mjs';
import { collectById, parseFile } from './helpers.mjs';

const folderKeys: FolderKey[] = [
  'strategy',
  'business',
  'application',
  'technology',
  'motivation',
  'implementation_migration',
  'other',
  'relations',
  'diagrams',
];

const fixtures = ['tests/fixtures/archi', 'tests/fixtures/roundtrip'].flatMap(dir =>
  readdirSync(dir)
    .filter(file => file.endsWith('.archimate'))
    .map(file => `${dir}/${file}`)
);

function allIds(model: Archimate): Set<string> {
  return new Set(collectById(archimateToSchema(model)).keys());
}

function viewObjectIds(children: ViewChild[]): string[] {
  return children.flatMap(child => [
    child.id,
    ...child.sourceConnections.flatMap(function ids(connection: ViewConnection): string[] {
      return [connection.id, ...connection.sourceConnections.flatMap(ids)];
    }),
    ...viewObjectIds(child.children),
  ]);
}

function nestedFolderIds(model: Archimate): string[] {
  const collect = (folders: Folder[]): string[] => folders.flatMap(folder => [folder.id, ...collect(folder.folders ?? [])]);
  return folderKeys.flatMap(key => collect(model.getFolders(key)));
}

/**
 * Checks that the impact, worked out on `model`, is what `remove` takes out of a copy of it, and that the dry run
 * changed nothing.
 */
function expectImpact(model: Archimate, impact: DeleteImpact, remove: (copy: Archimate) => void, label: string): void {
  const copy = Archimate.fromSnapshot(model.snapshot());
  const before = allIds(copy);
  const viewsBefore = new Map(copy.listViews().map(view => [view.id, new Set(viewObjectIds(view.children))]));
  remove(copy);
  const after = allIds(copy);

  const expected = new Set([
    ...impact.folders,
    ...impact.elements,
    ...impact.relationships,
    ...impact.views,
    ...impact.viewObjects.flatMap(entry => entry.ids),
    // A deleted view's contents go with it, without being listed
    ...impact.views.flatMap(viewId => [...(viewsBefore.get(viewId) ?? [])]),
  ]);
  expect(new Set([...before].filter(id => !after.has(id))), label).toEqual(expected);

  for (const { viewId, ids } of impact.viewObjects) {
    expect(impact.views, label).not.toContain(viewId);
    for (const id of ids) expect(viewsBefore.get(viewId)?.has(id), `${label}: ${id} in ${viewId}`).toBe(true);
  }
  for (const id of impact.relationships) expect(model.getRelationship(id), label).not.toBeNull();
  for (const id of impact.views) expect(model.getView(id), label).not.toBeNull();
}

describe('deleteImpact', () => {
  it.each(fixtures)('should predict what each delete removes from %s', async path => {
    const model = await parseFile(path);
    const before = model.toXml();
    const concepts = [...model.listElements(), ...model.listRelationships()].map(element => element.id);
    const views = model.listViews().map(view => view.id);

    for (const id of concepts) {
      expectImpact(model, model.deleteImpact([id]), copy => copy.deleteElement(id), id);
    }
    for (const id of views) {
      expectImpact(model, model.deleteImpact([id]), copy => copy.deleteView(id), id);
      expectImpact(model, model.deleteImpact([id]), copy => copy.deleteElement(id), `deleteElement ${id}`);
    }
    expectImpact(model, model.deleteImpact(views), copy => copy.deleteElements(views), 'every view');
    // Several at once: every other element and relationship
    const some = concepts.filter((_, i) => i % 2 === 0);
    expectImpact(model, model.deleteImpact(some), copy => copy.deleteElements(some), 'every other concept');

    for (const folderId of nestedFolderIds(model)) {
      expectImpact(model, model.deleteFolderImpact(folderId)!, copy => copy.deleteFolder(folderId), folderId);
    }
    expect(model.toXml()).toBe(before);
  });

  it('should list what goes with an element, by kind, in model order', async () => {
    const model = new Archimate();
    model.upsertElement({ id: 'id-a', type: 'ApplicationComponent', name: 'A' });
    model.upsertElement({ id: 'id-b', type: 'ApplicationComponent', name: 'B' });
    model.upsertElement({ id: 'id-c', type: 'ApplicationComponent', name: 'C' });
    model.upsertRelationship({ id: 'id-flow', type: 'FlowRelationship', source: 'id-a', target: 'id-b' });
    model.upsertRelationship({ id: 'id-kept', type: 'FlowRelationship', source: 'id-b', target: 'id-c' });
    // Attached to the flow, so it goes with it
    model.upsertRelationship({ id: 'id-on-flow', type: 'AssociationRelationship', source: 'id-c', target: 'id-flow' });

    const view = model.createView('V');
    const a = model.addDiagramObject(view.id, 'id-a', { x: 0, y: 0, width: 120, height: 55 }, { id: 'id-dmo-a' })!;
    const b = model.addDiagramObject(view.id, 'id-b', { x: 200, y: 0, width: 120, height: 55 }, { id: 'id-dmo-b' })!;
    model.addDiagramObject(view.id, 'id-c', { x: 400, y: 0, width: 120, height: 55 }, { id: 'id-dmo-c' });
    model.addConnection(view.id, a.id, b.id, 'id-flow', { id: 'id-conn-flow' });
    model.addConnection(view.id, b.id, 'id-dmo-c', 'id-kept', { id: 'id-conn-kept' });
    const other = model.createView('Other');

    expect(model.deleteImpact(['id-a', 'id-missing'])).toEqual({
      folders: [],
      elements: ['id-a'],
      relationships: ['id-flow', 'id-on-flow'],
      views: [],
      viewObjects: [{ viewId: view.id, ids: ['id-conn-flow', 'id-dmo-a'] }],
    });
    expect(model.deleteImpact([other.id])).toEqual({ folders: [], elements: [], relationships: [], views: [other.id], viewObjects: [] });
    expect(model.deleteImpact([])).toEqual({ folders: [], elements: [], relationships: [], views: [], viewObjects: [] });
  });

  it('should find references to a deleted view nested in views that show none of the deleted concepts', () => {
    const model = new Archimate();
    const target = model.createView('Target');
    const holder = model.createView('Holder');
    const untouched = model.createView('Untouched');
    model.addGroup(untouched.id, 'Group', { x: 0, y: 0, width: 400, height: 140 });
    const group = model.addGroup(holder.id, 'Group', { x: 0, y: 0, width: 400, height: 140 }, { id: 'id-group' })!;
    model.addViewReference(holder.id, target.id, { x: 10, y: 30, width: 120, height: 55 }, { parentId: group.id, id: 'id-ref' });
    const note = model.addNote(holder.id, 'Note', { x: 500, y: 0, width: 185, height: 80 }, { id: 'id-note' })!;
    model.addConnection(holder.id, note.id, 'id-ref', undefined, { id: 'id-conn' });

    const impact = model.deleteImpact([target.id]);

    expect(impact).toEqual({
      folders: [],
      elements: [],
      relationships: [],
      views: [target.id],
      viewObjects: [{ viewId: holder.id, ids: ['id-ref', 'id-conn'] }],
    });
    expectImpact(model, impact, copy => copy.deleteView(target.id), 'nested reference');
  });
});

describe('deleteFolderImpact', () => {
  it('should list the folder and its subfolders, and return null for a missing folder', () => {
    const model = new Archimate();
    const outer = model.createFolder(model.getFolder('business').id, { name: 'Outer' });
    const inner = model.createFolder(outer.id, { name: 'Inner' });
    model.upsertElement({ id: 'id-actor', type: 'BusinessActor', name: 'Actor' });
    model.moveElementToFolder('id-actor', inner.id);

    expect(model.deleteFolderImpact(outer.id)).toEqual({
      folders: [outer.id, inner.id],
      elements: ['id-actor'],
      relationships: [],
      views: [],
      viewObjects: [],
    });
    expect(model.deleteFolderImpact('id-missing')).toBeNull();
  });

  it('should throw for a top-level folder, as deleteFolder does', () => {
    const model = new Archimate();
    const id = model.getFolder('business').id;
    expect(() => model.deleteFolderImpact(id)).toThrowError(`Folder "${id}" is a top-level folder and cannot be deleted.`);
  });
});
