import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { Gradient, LegendColorScheme, LegendSort, TextAlignment } from '../src/constants/archi-codes.mjs';
import { loadFile } from './helpers.mjs';

const bounds = { x: 384, y: 24, width: 210, height: 320 };
const fixture = 'tests/fixtures/roundtrip/legend.archimate';

const defaults = {
  elements: true,
  relations: true,
  specializedElements: true,
  specializedRelations: true,
  rowsPerColumn: 15,
  widthOffset: 0,
  colorScheme: LegendColorScheme.Core,
  sort: LegendSort.Category,
};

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

describe('addLegend', () => {
  it('creates a legend as Archi writes a new one, which round-trips', () => {
    const { archimate, viewId } = withView();

    const legend = archimate.addLegend(viewId, bounds, { id: 'id-legend' })!;

    expect(legend).toEqual({
      id: 'id-legend',
      type: 'Note',
      name: 'Legend',
      textAlignment: TextAlignment.Left,
      bounds,
      features: new Map([['legend', 'display=15,rows=15,offset=0,color=1,sort=1']]),
      children: [],
      sourceConnections: [],
      targetConnections: [],
    });
    const xml = archimate.toXml();
    expect(childXml(xml, legend.id)).toBe(
      [
        '<child xsi:type="archimate:Note" id="id-legend" name="Legend" textAlignment="1">',
        '        <bounds x="384" y="24" width="210" height="320"/>',
        '        <feature name="legend" value="display=15,rows=15,offset=0,color=1,sort=1"/>',
        '      </child>',
      ].join('\n')
    );
    const loaded = Archimate.fromXml(xml);
    expect(loaded.getLegendOptions(viewId, legend.id)).toEqual(defaults);
    expect(loaded.toXml()).toBe(xml);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('takes the legend settings, a name and the appearance settings, with the legend feature first, as Archi sets it first', () => {
    const { archimate, viewId } = withView();

    const legend = archimate.addLegend(viewId, bounds, {
      name: 'Key',
      relations: false,
      specializedRelations: false,
      rowsPerColumn: 8,
      widthOffset: -20,
      colorScheme: LegendColorScheme.None,
      sort: LegendSort.Name,
      fillColor: '#ffffff',
      gradient: Gradient.Top,
      lineAlpha: 128,
    })!;

    expect(archimate.getLegendOptions(viewId, legend.id)).toEqual({
      ...defaults,
      relations: false,
      specializedRelations: false,
      rowsPerColumn: 8,
      widthOffset: -20,
      colorScheme: LegendColorScheme.None,
      sort: LegendSort.Name,
    });
    expect(childXml(archimate.toXml(), legend.id)).toBe(
      [
        `<child xsi:type="archimate:Note" id="${legend.id}" name="Key" textAlignment="1" fillColor="#ffffff">`,
        '        <bounds x="384" y="24" width="210" height="320"/>',
        '        <feature name="legend" value="display=5,rows=8,offset=-20,color=0,sort=0"/>',
        '        <feature name="lineAlpha" value="128"/>',
        '        <feature name="gradient" value="0"/>',
        '      </child>',
      ].join('\n')
    );
  });

  it('refuses the settings Archi does not offer on a legend, and invalid legend settings, and adds nothing', () => {
    const { archimate, viewId } = withView();

    for (const setting of [
      { textAlignment: TextAlignment.Center },
      { textPosition: 1 },
      { borderType: 1 },
      { imagePath: 'images/a.png' },
      { imagePosition: 0 },
      { labelExpression: '${name}' },
    ]) {
      expect(() => archimate.addLegend(viewId, bounds, setting)).toThrow(/legend has no/);
    }
    expect(() => archimate.addLegend(viewId, bounds, { rowsPerColumn: 0 })).toThrow(/from 1 to 100/);
    expect(() => archimate.addLegend(viewId, bounds, { rowsPerColumn: 101 })).toThrow(/from 1 to 100/);
    expect(() => archimate.addLegend(viewId, bounds, { widthOffset: 1.5 })).toThrow(/from -200 to 200/);
    expect(() => archimate.addLegend(viewId, bounds, { widthOffset: 201 })).toThrow(/from -200 to 200/);
    expect(() => archimate.addLegend(viewId, bounds, { colorScheme: 3 })).toThrow(/Unknown legend colorScheme/);
    expect(() => archimate.addLegend(viewId, bounds, { sort: 2 })).toThrow(/Unknown legend sort/);
    expect(() => archimate.addLegend(viewId, bounds, { elements: 'yes' as unknown as boolean })).toThrow(/true or false/);
    expect(() => archimate.addLegend(viewId, bounds, { fillColor: 'red' })).toThrow();
    expect(archimate.getView(viewId)!.children).toEqual([]);
  });

  it('returns null for a view that does not exist, and throws on a sketch or canvas view', async () => {
    const archimate = await loadFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate');

    expect(archimate.addLegend('missing', bounds)).toBeNull();
    expect(() => archimate.addLegend('id-sketch', bounds)).toThrow(
      'View id-sketch is a SketchModel; Archi has legends only on ArchiMate views'
    );
    expect(() => archimate.addLegend('id-canvas', bounds)).toThrow('View id-canvas is a CanvasModel');
  });

  it('adds into a group at the given index, as a note goes', () => {
    const { archimate, viewId } = withView();
    const group = archimate.addGroup(viewId, 'Group', { x: 0, y: 0, width: 400, height: 400 })!;
    const note = archimate.addNote(viewId, 'Note', { x: 0, y: 0, width: 185, height: 80 }, { parentId: group.id })!;

    const legend = archimate.addLegend(viewId, bounds, { parentId: group.id, index: 0 })!;

    expect(archimate.getView(viewId)!.children[0].children.map(child => child.id)).toEqual([legend.id, note.id]);
    expect(archimate.getLegendOptions(viewId, legend.id)).toEqual(defaults);
  });
});

describe('getLegendOptions and setLegendOptions', () => {
  it('reads the legends of an Archi file, at any depth', async () => {
    const archimate = await loadFile(fixture);

    expect(archimate.getLegendOptions('id-legend-view', 'id-legend-default')).toEqual(defaults);
    expect(archimate.getLegendOptions('id-legend-view', 'id-legend-styled')).toEqual({
      ...defaults,
      relations: false,
      specializedRelations: false,
      rowsPerColumn: 8,
      widthOffset: -20,
      colorScheme: LegendColorScheme.None,
      sort: LegendSort.Name,
    });
  });

  it('returns null for an object that is not a legend, or is not found', async () => {
    const archimate = await loadFile(fixture);

    expect(archimate.getLegendOptions('id-legend-view', 'id-legend-group')).toBeNull();
    expect(archimate.getLegendOptions('id-legend-view', 'missing')).toBeNull();
    expect(archimate.getLegendOptions('missing', 'id-legend-default')).toBeNull();
    const { archimate: model, viewId } = withView();
    const note = model.addNote(viewId, 'Not a legend', bounds)!;
    expect(model.getLegendOptions(viewId, note.id)).toBeNull();
  });

  it('reads a feature as Archi does: missing or bad settings take the default, and out of range ones are brought within it', () => {
    const { archimate, viewId } = withView();
    const legend = archimate.addLegend(viewId, bounds)!;

    for (const [value, expected] of [
      ['', defaults],
      ['display=2', { ...defaults, elements: false, specializedElements: false, specializedRelations: false }],
      [
        'display=0,rows=500,offset=-999,color=7,sort=-1',
        {
          elements: false,
          relations: false,
          specializedElements: false,
          specializedRelations: false,
          rowsPerColumn: 100,
          widthOffset: -200,
          colorScheme: LegendColorScheme.User,
          sort: LegendSort.Name,
        },
      ],
      ['rows=x,offset= 12 ,color=99999999999', { ...defaults, widthOffset: 12 }],
    ] as const) {
      archimate.updateElement(viewId, {
        child: [{ ...archimate.getElement(viewId)!.child![0], features: new Map([['legend', value]]) }],
      });
      expect(archimate.getLegendOptions(viewId, legend.id), value).toEqual(expected);
    }
  });

  it('changes the settings given, writes every setting as Archi does, and keeps the other features', async () => {
    const archimate = await loadFile(fixture);

    expect(archimate.setLegendOptions('id-legend-view', 'id-legend-styled', { rowsPerColumn: 20, relations: true })).toBe(true);

    expect(archimate.getLegendOptions('id-legend-view', 'id-legend-styled')).toMatchObject({ rowsPerColumn: 20, relations: true, sort: 0 });
    const xml = archimate.toXml();
    expect(childXml(xml, 'id-legend-styled')).toContain(
      [
        '<feature name="legend" value="display=7,rows=20,offset=-20,color=0,sort=0"/>',
        '          <feature name="gradient" value="0"/>',
        '          <feature name="lineAlpha" value="128"/>',
      ].join('\n')
    );
  });

  it('returns false when not found, and throws for an object that is not a legend or an invalid setting, changing nothing', async () => {
    const archimate = await loadFile(fixture);
    const before = archimate.toXml();

    expect(archimate.setLegendOptions('missing', 'id-legend-default', { sort: 0 })).toBe(false);
    expect(archimate.setLegendOptions('id-legend-view', 'missing', { sort: 0 })).toBe(false);
    expect(() => archimate.setLegendOptions('id-legend-view', 'id-legend-group', { sort: 0 })).toThrow(/not a legend/);
    expect(() => archimate.setLegendOptions('id-legend-view', 'id-legend-default', { sort: 0, rowsPerColumn: 0 })).toThrow(/from 1 to 100/);
    expect(() => archimate.setLegendOptions('id-legend-view', 'id-legend-default', { columns: 2 } as never)).toThrow(
      /Unknown legend setting/
    );
    expect(archimate.toXml()).toBe(before);
  });
});
