import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { NoteBorderType, TextAlignment } from '../src/constants/archi-codes.mjs';
import { loadFile } from './helpers.mjs';

const bounds = { x: 732, y: 48, width: 185, height: 80 };

/** The `<child>` element with this id in the saved XML, up to its end tag (children not nested). */
function childXml(xml: string, id: string): string | undefined {
  return xml.match(new RegExp(`<child [^>]*id="${id}"[^>]*>[\\s\\S]*?</child>`))?.[0];
}

function withView(): { archimate: Archimate; viewId: string } {
  const archimate = new Archimate();
  archimate.upsertElement({ id: 'app', type: 'ApplicationComponent', name: 'App' });
  const viewId = archimate.createView('Overview').id;
  return { archimate, viewId };
}

describe('addNote', () => {
  it('creates a note as Archi writes a new one, which round-trips', () => {
    const { archimate, viewId } = withView();

    const note = archimate.addNote(viewId, 'Explains the portal', bounds, { id: 'e249378c' })!;

    expect(note).toEqual({
      id: 'e249378c',
      type: 'Note',
      content: 'Explains the portal',
      textAlignment: TextAlignment.Left,
      bounds,
      children: [],
      sourceConnections: [],
      targetConnections: [],
    });
    expect(archimate.getView(viewId)!.children).toEqual([note]);
    const xml = archimate.toXml();
    // A new note in Archi is left-aligned, as in Archi's testCopySnapshot.archimate
    expect(childXml(xml, note.id)).toBe(
      [
        '<child xsi:type="archimate:Note" id="e249378c" textAlignment="1">',
        '        <bounds x="732" y="48" width="185" height="80"/>',
        '        <content>Explains the portal</content>',
        '      </child>',
      ].join('\n')
    );
    const loaded = Archimate.fromXml(xml);
    expect(loaded.getView(viewId)!.children).toEqual([note]);
    expect(loaded.toXml()).toBe(xml);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('writes no content for an empty note, as Archi does for a new one', () => {
    const { archimate, viewId } = withView();

    const note = archimate.addNote(viewId, '', bounds)!;

    expect(note).not.toHaveProperty('content');
    expect(childXml(archimate.toXml(), note.id)).not.toContain('<content');
  });

  it('keeps line breaks in the content', () => {
    const { archimate, viewId } = withView();

    const note = archimate.addNote(viewId, 'First line\nSecond line', bounds)!;

    expect(Archimate.fromXml(archimate.toXml()).getView(viewId)!.children[0].content).toBe(note.content);
  });

  it('takes the border type and the appearance settings of a note', () => {
    const { archimate, viewId } = withView();

    const note = archimate.addNote(viewId, 'Styled', bounds, {
      borderType: NoteBorderType.Rectangle,
      fillColor: '#fff2cc',
      alpha: 200,
      lineColor: '#808080',
      deriveElementLineColor: false,
      gradient: 1,
      font: '1|Arial|10.0|1|WINDOWS|1|0|0|0|0|0|0|0|0|1|0|0|0|0|Arial',
      fontColor: '#0000ff',
      textAlignment: TextAlignment.Right,
      textPosition: 1,
      labelExpression: '${content}',
      imagePath: 'images/logo.png',
      imagePosition: 0,
    })!;

    expect(note).toMatchObject({
      borderType: 1,
      fillColor: '#fff2cc',
      alpha: 200,
      lineColor: '#808080',
      fontColor: '#0000ff',
      textAlignment: TextAlignment.Right,
      textPosition: 1,
      imagePath: 'images/logo.png',
      imagePosition: 0,
    });
    expect(note.features?.get('gradient')).toBe('1');
    expect(note.features?.get('labelExpression')).toBe('${content}');
    const loaded = Archimate.fromXml(archimate.toXml());
    expect(loaded.getView(viewId)!.children).toEqual([note]);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('leaves out the dog-ear border, Archi default, and centres the text when textAlignment is null', () => {
    const { archimate, viewId } = withView();

    const note = archimate.addNote(viewId, 'Default', bounds, { borderType: NoteBorderType.DogEar, textAlignment: null })!;

    expect(note).not.toHaveProperty('borderType');
    expect(note).not.toHaveProperty('textAlignment');
    expect(childXml(archimate.toXml(), note.id)).toMatch(/^<child xsi:type="archimate:Note" id="[^"]+">/);
  });

  it('refuses a setting a note does not have, and adds nothing', () => {
    const { archimate, viewId } = withView();

    expect(() => archimate.addNote(viewId, 'x', bounds, { figure: 1 })).toThrow(
      'is a Note; only an ArchiMate diagram object has an alternate figure'
    );
    expect(() => archimate.addNote(viewId, 'x', bounds, { borderType: 3 })).toThrow('borderType');
    expect(() => archimate.addNote(viewId, 'x', bounds, { borderColor: '#000000' })).toThrow('borderColor applies only to');
    expect(archimate.getView(viewId)!.children).toEqual([]);
  });

  it('returns null for a view that does not exist', () => {
    const { archimate } = withView();

    expect(archimate.addNote('id-missing', 'x', bounds)).toBeNull();
  });

  it('throws on a sketch or canvas view, which have no notes in Archi', async () => {
    const archimate = await loadFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate');

    expect(() => archimate.addNote('id-sketch', 'x', bounds)).toThrow(
      'View id-sketch is a SketchModel; Archi has notes only on ArchiMate views'
    );
    expect(() => archimate.addNote('id-canvas', 'x', bounds)).toThrow('View id-canvas is a CanvasModel');
  });

  it('adds into a group or an ArchiMate diagram object, at the given index', () => {
    const { archimate, viewId } = withView();
    const group = archimate.addGroup(viewId, 'Group', { x: 0, y: 0, width: 400, height: 300 })!;
    const object = archimate.addDiagramObject(viewId, 'app', { x: 10, y: 10, width: 120, height: 55 }, { parentId: group.id })!;

    const inGroup = archimate.addNote(viewId, 'In group', bounds, { parentId: group.id, index: 0 })!;
    const inObject = archimate.addNote(viewId, 'In object', bounds, { parentId: object.id })!;

    const groupChildren = archimate.getView(viewId)!.children[0].children;
    expect(groupChildren.map(child => child.id)).toEqual([inGroup.id, object.id]);
    expect(groupChildren[1].children).toEqual([inObject]);
    const loaded = Archimate.fromXml(archimate.toXml());
    expect(loaded.getView(viewId)!.children).toEqual(archimate.getView(viewId)!.children);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('throws for a parent that cannot hold a note, an id in use or an index out of range, and adds nothing', () => {
    const { archimate, viewId } = withView();
    const note = archimate.addNote(viewId, 'First', bounds)!;

    expect(() => archimate.addNote(viewId, 'x', bounds, { parentId: 'id-missing' })).toThrow(
      'Group or diagram object with ID id-missing not found in view'
    );
    expect(() => archimate.addNote(viewId, 'x', bounds, { parentId: note.id })).toThrow(
      `Group or diagram object with ID ${note.id} not found in view`
    );
    expect(() => archimate.addNote(viewId, 'x', bounds, { id: 'app' })).toThrow('Id "app" is empty or already used');
    expect(() => archimate.addNote(viewId, 'x', bounds, { index: 2 })).toThrow(RangeError);
    expect(archimate.getView(viewId)!.children.map(child => child.id)).toEqual([note.id]);
  });

  it('connects to an element with the plain connection Archi draws, both ways', () => {
    const { archimate, viewId } = withView();
    const object = archimate.addDiagramObject(viewId, 'app', { x: 0, y: 0, width: 120, height: 55 })!;
    const note = archimate.addNote(viewId, 'Explains the app', bounds)!;

    const fromNote = archimate.addConnection(viewId, note.id, object.id)!;
    const toNote = archimate.addConnection(viewId, object.id, note.id)!;

    const xml = archimate.toXml();
    // Written without xsi:type, as in Archi's testCopySnapshot.archimate
    expect(xml).toContain(`<sourceConnection id="${fromNote.id}" source="${note.id}" target="${object.id}"/>`);
    expect(xml).toContain(`<sourceConnection id="${toNote.id}" source="${object.id}" target="${note.id}"/>`);
    const loaded = Archimate.fromXml(xml);
    const children = loaded.getView(viewId)!.children;
    expect(children[1].targetConnections).toEqual([toNote.id]);
    expect(children[0].targetConnections).toEqual([fromNote.id]);
    expect(loaded.toXml()).toBe(xml);
    expect(loaded.validateModel()).toEqual([]);
  });
});
