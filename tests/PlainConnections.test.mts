import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import { loadFile } from './helpers.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };

/** The `<sourceConnection …>` start tag with this id. */
function connectionTag(xml: string, id: string): string {
  const at = xml.indexOf(`id="${id}"`);
  return xml.slice(xml.lastIndexOf('<sourceConnection', at), xml.indexOf('>', at) + 1);
}

/**
 * Archi writes a connection that shows no relationship as a DiagramModelConnection, the declared type of
 * `sourceConnections` in archimate.ecore, so EMF leaves out its xsi:type; `archimate:Connection` is
 * DiagramModelArchimateConnection, which shows a relationship. A canvas has its own `canvas:CanvasModelConnection`.
 */
describe('connections that show no relationship', () => {
  function archimateView() {
    const archimate = new Archimate();
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
    archimate.upsertElement({ id: 'role', name: 'Role', type: ArchimateType.BusinessRole });
    archimate.upsertRelationship({ id: 'assigned', type: ArchimateType.AssignmentRelationship, source: 'actor', target: 'role' });
    const viewId = archimate.createView('View').id;
    const actor = archimate.addDiagramObject(viewId, 'actor', bounds)!.id;
    const role = archimate.addDiagramObject(viewId, 'role', { ...bounds, x: 200 })!.id;
    const group = archimate.addGroup(viewId, 'Group', { ...bounds, y: 200 })!.id;
    return { archimate, viewId, actor, role, group };
  }

  it('are written without xsi:type on an ArchiMate view, as Archi writes them', () => {
    const { archimate, viewId, actor, role, group } = archimateView();

    const plain = archimate.addConnection(viewId, group, actor)!;
    const shown = archimate.addConnection(viewId, actor, role, 'assigned')!;

    expect(plain).toMatchObject({ type: 'Connection', implicitType: true });
    expect(plain.archimateRelationship).toBeUndefined();
    expect(shown.implicitType).toBeUndefined();
    const xml = archimate.toXml();
    expect(connectionTag(xml, plain.id)).toBe(`<sourceConnection id="${plain.id}" source="${group}" target="${actor}"/>`);
    expect(connectionTag(xml, shown.id)).toMatch(/^<sourceConnection xsi:type="archimate:Connection" /);
  });

  it('read back the same, through the file, a snapshot and the JSON format', () => {
    const { archimate, viewId, actor, group } = archimateView();
    const plain = archimate.addConnection(viewId, group, actor)!;
    const connectionIn = (model: Archimate) => model.getView(viewId)!.children.find(c => c.id === group)!.sourceConnections[0];

    for (const copy of [
      Archimate.fromXml(archimate.toXml()),
      Archimate.fromSnapshot(archimate.snapshot()),
      Archimate.fromJson(archimate.toJson()),
    ]) {
      expect(connectionIn(copy)).toEqual(plain);
    }
  });

  it('are written without xsi:type on a sketch view, and as canvas:CanvasModelConnection on a canvas', async () => {
    const archimate = await loadFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate');

    const sketch = archimate.addConnection('id-sketch', 'id-sticky', 'id-sketch-actor')!;
    const canvas = archimate.addConnection('id-canvas', 'id-canvas-sticky', 'id-block')!;

    expect(sketch).toMatchObject({ type: 'Connection', implicitType: true });
    expect(canvas.type).toBe('CanvasModelConnection');
    expect(canvas.implicitType).toBeUndefined();
    const xml = archimate.toXml();
    expect(connectionTag(xml, sketch.id)).toBe(`<sourceConnection id="${sketch.id}" source="id-sticky" target="id-sketch-actor"/>`);
    expect(connectionTag(xml, canvas.id)).toBe(
      `<sourceConnection xsi:type="canvas:CanvasModelConnection" id="${canvas.id}" source="id-canvas-sticky" target="id-block"/>`
    );
  });

  it('refuses a relationship on a sketch or canvas view, which cannot show one', async () => {
    const archimate = await loadFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate');
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
    archimate.upsertRelationship({ id: 'association', type: ArchimateType.AssociationRelationship, source: 'actor', target: 'actor' });

    expect(() => archimate.addConnection('id-sketch', 'id-sticky', 'id-sketch-actor', 'association')).toThrow(
      'View id-sketch is a SketchModel; only an ArchiMate view can show a relationship'
    );
    expect(() => archimate.addConnection('id-canvas', 'id-canvas-sticky', 'id-block', 'association')).toThrow(
      'View id-canvas is a CanvasModel; only an ArchiMate view can show a relationship'
    );
  });
});
