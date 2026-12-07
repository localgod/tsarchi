import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { loadFile } from './helpers.mjs';

const bounds = { x: 10, y: 20, width: 120, height: 55 };

/** The `<child>` start tag with this id in the saved XML. */
function childTag(xml: string, id: string): string | undefined {
  return xml.match(new RegExp(`<child [^>]*id="${id}"[^>]*>`))?.[0];
}

function twoViews(): { archimate: Archimate; overview: string; detail: string } {
  const archimate = new Archimate();
  const overview = archimate.createView('Overview').id;
  const detail = archimate.createView('Detail').id;
  return { archimate, overview, detail };
}

describe('addViewReference', () => {
  it('adds a reference to another view, which round-trips', () => {
    const { archimate, overview, detail } = twoViews();

    const reference = archimate.addViewReference(overview, detail, bounds)!;

    expect(reference).toEqual({
      id: reference.id,
      type: 'DiagramModelReference',
      model: detail,
      bounds,
      children: [],
      sourceConnections: [],
      targetConnections: [],
    });
    expect(archimate.getView(overview)!.children).toEqual([reference]);
    const xml = archimate.toXml();
    expect(childTag(xml, reference.id)).toBe(`<child xsi:type="archimate:DiagramModelReference" id="${reference.id}" model="${detail}">`);
    const loaded = Archimate.fromXml(xml);
    expect(loaded.getView(overview)!.children).toEqual([reference]);
    expect(loaded.toXml()).toBe(xml);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('takes the appearance settings of a view reference', () => {
    const { archimate, overview, detail } = twoViews();

    const reference = archimate.addViewReference(overview, detail, bounds, {
      fillColor: '#80ffff',
      font: '1|Arial|10.0|1|WINDOWS|1|0|0|0|0|0|0|0|0|1|0|0|0|0|Arial',
      textPosition: 1,
      imagePath: 'images/logo.png',
      gradient: 1,
    })!;

    expect(reference).toMatchObject({ fillColor: '#80ffff', textPosition: 1, imagePath: 'images/logo.png' });
    expect(reference.features?.get('gradient')).toBe('1');
    expect(Archimate.fromXml(archimate.toXml()).getView(overview)!.children).toEqual([reference]);
  });

  it('refuses a setting a view reference does not have, and adds nothing', () => {
    const { archimate, overview, detail } = twoViews();

    expect(() => archimate.addViewReference(overview, detail, bounds, { figure: 1 })).toThrow(
      'is a DiagramModelReference; only an ArchiMate diagram object has an alternate figure'
    );
    expect(() => archimate.addViewReference(overview, detail, bounds, { borderType: 1 })).toThrow('borderType applies only to Group, Note');
    expect(archimate.getView(overview)!.children).toEqual([]);
  });

  it('throws for a target view that does not exist or is not a view, and adds nothing', () => {
    const { archimate, overview } = twoViews();
    archimate.upsertElement({ id: 'app', type: 'ApplicationComponent', name: 'App' });

    expect(() => archimate.addViewReference(overview, 'id-missing', bounds)).toThrow('View with ID id-missing not found in model');
    expect(() => archimate.addViewReference(overview, 'app', bounds)).toThrow('View with ID app not found in model');
    expect(archimate.getView(overview)!.children).toEqual([]);
  });

  it('throws when a view references itself, which Archi does not allow', () => {
    const { archimate, overview } = twoViews();

    expect(() => archimate.addViewReference(overview, overview, bounds)).toThrow(`View ${overview} cannot reference itself`);
    expect(archimate.getView(overview)!.children).toEqual([]);
  });

  it('returns null for a view that does not exist', () => {
    const { archimate, detail } = twoViews();

    expect(archimate.addViewReference('id-missing', detail, bounds)).toBeNull();
  });

  it('adds into a group or an ArchiMate diagram object, at the given index and with the given id', () => {
    const { archimate, overview, detail } = twoViews();
    archimate.upsertElement({ id: 'app', type: 'ApplicationComponent', name: 'App' });
    const group = archimate.addGroup(overview, 'Group', { x: 0, y: 0, width: 400, height: 300 })!;
    const object = archimate.addDiagramObject(overview, 'app', bounds, { parentId: group.id })!;

    const inGroup = archimate.addViewReference(overview, detail, bounds, { parentId: group.id, index: 0, id: 'id-ref-group' })!;
    const inObject = archimate.addViewReference(overview, detail, bounds, { parentId: object.id })!;

    expect(inGroup.id).toBe('id-ref-group');
    const groupChildren = archimate.getView(overview)!.children[0].children;
    expect(groupChildren.map(child => child.id)).toEqual(['id-ref-group', object.id]);
    expect(groupChildren[1].children).toEqual([inObject]);
    expect(Archimate.fromXml(archimate.toXml()).getView(overview)!.children).toEqual(archimate.getView(overview)!.children);
  });

  it('throws for a parent that is not a container in the view, an id in use or an index out of range, and adds nothing', () => {
    const { archimate, overview, detail } = twoViews();
    archimate.updateElement(overview, { child: [{ id: 'id-note', type: 'Note', bounds }] });

    expect(() => archimate.addViewReference(overview, detail, bounds, { parentId: 'id-missing' })).toThrow(
      'Container with ID id-missing not found in view'
    );
    expect(() => archimate.addViewReference(overview, detail, bounds, { parentId: 'id-note' })).toThrow(
      'Container with ID id-note not found in view'
    );
    expect(() => archimate.addViewReference(overview, detail, bounds, { id: detail })).toThrow(`Id "${detail}" is empty or already used`);
    expect(() => archimate.addViewReference(overview, detail, bounds, { index: 2 })).toThrow(RangeError);
    expect(archimate.getView(overview)!.children.map(child => child.id)).toEqual(['id-note']);
  });

  it('adds to a sketch view and a canvas, also inside a sticky or a block, as Archi does', async () => {
    const archimate = await loadFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate');
    const view = archimate.createView('ArchiMate').id;

    const onSketch = archimate.addViewReference('id-sketch', view, bounds)!;
    const inSticky = archimate.addViewReference('id-sketch', 'id-canvas', bounds, { parentId: 'id-sticky' })!;
    const onCanvas = archimate.addViewReference('id-canvas', 'id-sketch', bounds)!;
    const inBlock = archimate.addViewReference('id-canvas', view, bounds, { parentId: 'id-block' })!;

    const xml = archimate.toXml();
    for (const reference of [onSketch, inSticky, onCanvas, inBlock]) {
      expect(childTag(xml, reference.id)).toBe(
        `<child xsi:type="archimate:DiagramModelReference" id="${reference.id}" model="${reference.model}">`
      );
    }
    const loaded = Archimate.fromXml(xml);
    expect(loaded.getView('id-sketch')).toEqual(archimate.getView('id-sketch'));
    expect(loaded.getView('id-canvas')).toEqual(archimate.getView('id-canvas'));
    expect(loaded.validateModel()).toEqual([]);
  });

  it('is removed when the target view is deleted', () => {
    const { archimate, overview, detail } = twoViews();
    const group = archimate.addGroup(overview, 'Group', { x: 0, y: 0, width: 400, height: 300 })!;
    archimate.addViewReference(overview, detail, bounds);
    archimate.addViewReference(overview, detail, bounds, { parentId: group.id });

    expect(archimate.deleteView(detail)).toBe(true);

    const children = archimate.getView(overview)!.children;
    expect(children.map(child => child.id)).toEqual([group.id]);
    expect(children[0].children).toEqual([]);
    expect(archimate.validateModel()).toEqual([]);
  });

  it('can be connected to like any other diagram child', () => {
    const { archimate, overview, detail } = twoViews();
    const reference = archimate.addViewReference(overview, detail, bounds)!;
    const group = archimate.addGroup(overview, 'Group', { x: 200, y: 0, width: 100, height: 100 })!;

    const connection = archimate.addConnection(overview, group.id, reference.id)!;

    expect(archimate.getView(overview)!.children[0].targetConnections).toEqual([connection.id]);
  });
});
