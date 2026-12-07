import { describe, it, expect, beforeEach } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import {
  ConnectionLineStyle,
  ConnectionTextPosition,
  DiagramObjectFigure,
  Gradient,
  GroupBorderType,
  IconVisible,
  ImagePosition,
  LineStyle,
  LineWidth,
  NoteBorderType,
  TextAlignment,
  TextPosition,
  TextRelativePosition,
} from '../src/constants/archi-codes.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';
import type { ConnectionStyle, DiagramObjectStyle } from '../src/interfaces/DiagramStyle.mjs';
import type { ViewChild } from '../src/interfaces/ViewChild.mjs';
import type { ViewConnection } from '../src/interfaces/View.mjs';
import { loadFile } from './helpers.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };
const font = '1|Arial|14.0|0|WINDOWS|1|0|0|0|0|0|0|0|0|1|0|0|0|0|Arial';

const objectKeys: (keyof DiagramObjectStyle)[] = [
  'fillColor',
  'alpha',
  'lineColor',
  'lineWidth',
  'lineAlpha',
  'lineStyle',
  'deriveElementLineColor',
  'gradient',
  'font',
  'fontColor',
  'textAlignment',
  'textPosition',
  'borderType',
  'borderColor',
  'imagePath',
  'imagePosition',
  'iconVisible',
  'iconColor',
  'labelExpression',
  'figure',
];

const connectionKeys: (keyof ConnectionStyle)[] = [
  'lineColor',
  'lineWidth',
  'lineStyle',
  'font',
  'fontColor',
  'textAlignment',
  'textPosition',
  'textRelativePosition',
  'nameVisible',
  'labelExpression',
  'bendpoints',
];

function allChildren(children: ViewChild[]): ViewChild[] {
  return children.flatMap(child => [child, ...allChildren(child.children)]);
}

function allConnections(children: ViewChild[]): ViewConnection[] {
  const nested = (connections: ViewConnection[]): ViewConnection[] => connections.flatMap(c => [c, ...nested(c.sourceConnections)]);
  return allChildren(children).flatMap(child => nested(child.sourceConnections));
}

function pick<K extends string>(source: object, keys: readonly K[]): Partial<Record<K, unknown>> {
  const values = source as Record<string, unknown>;
  return Object.fromEntries(keys.filter(key => values[key] !== undefined).map(key => [key, values[key]])) as Partial<Record<K, unknown>>;
}

/** The `<child>` start tag with this id and everything up to its end, as one string. */
function childXml(xml: string, id: string): string {
  const start = xml.indexOf(`id="${id}"`);
  return xml.slice(xml.lastIndexOf('<', start), xml.indexOf('</child>', start));
}

describe('appearance settings', () => {
  let archimate: Archimate;
  let viewId: string;
  let objectId: string;
  let groupId: string;
  let connectionId: string;

  beforeEach(() => {
    archimate = new Archimate();
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
    archimate.upsertElement({ id: 'role', name: 'Role', type: ArchimateType.BusinessRole });
    archimate.upsertRelationship({ id: 'assigned', type: ArchimateType.AssignmentRelationship, source: 'actor', target: 'role' });
    viewId = archimate.createView('Styled').id;
    groupId = archimate.addGroup(viewId, 'Group', { x: 0, y: 0, width: 400, height: 200 })!.id;
    objectId = archimate.addDiagramObject(viewId, 'actor', bounds, { parentId: groupId })!.id;
    const roleId = archimate.addDiagramObject(viewId, 'role', { ...bounds, x: 200 }, { parentId: groupId })!.id;
    connectionId = archimate.addConnection(viewId, objectId, roleId, 'assigned')!.id;
  });

  const child = (id: string) => allChildren(archimate.getView(viewId)!.children).find(c => c.id === id)!;
  const connection = (id: string) => allConnections(archimate.getView(viewId)!.children).find(c => c.id === id)!;

  it('sets every setting of an ArchiMate diagram object, as attributes and features as Archi writes them', () => {
    const style = {
      fillColor: '#c9e7b7',
      alpha: 200,
      lineColor: '#5c5c5c',
      lineWidth: LineWidth.Heavy,
      lineAlpha: 128,
      lineStyle: LineStyle.Dashed,
      deriveElementLineColor: false,
      gradient: Gradient.Bottom,
      font,
      fontColor: '#0000ff',
      textAlignment: TextAlignment.Left,
      textPosition: TextPosition.Bottom,
      imagePath: 'images/abc.png',
      imagePosition: ImagePosition.Fill,
      iconVisible: IconVisible.Never,
      iconColor: '#ff0000',
      labelExpression: '${name}\n${property:Owner}',
      figure: DiagramObjectFigure.Alternate,
    } satisfies DiagramObjectStyle;

    expect(archimate.updateDiagramObjectStyle(viewId, objectId, style)).toBe(true);

    expect(pick(child(objectId), objectKeys)).toEqual(style);
    const xml = childXml(archimate.toXml(), objectId);
    for (const attribute of [
      `font="${font}"`,
      'fontColor="#0000ff"',
      'lineWidth="3"',
      'lineColor="#5c5c5c"',
      'textAlignment="1"',
      'fillColor="#c9e7b7"',
      'alpha="200"',
      'textPosition="2"',
      'imagePath="images/abc.png"',
      'imagePosition="9"',
      'type="1"',
    ]) {
      expect(xml).toContain(` ${attribute}`);
    }
    for (const [name, value] of [
      ['lineAlpha', '128'],
      ['gradient', '3'],
      ['iconVisible', '2'],
      ['iconColor', '#ff0000'],
      ['deriveElementLineColor', 'false'],
      ['lineStyle', '1'],
      ['labelExpression', '${name}&#xA;${property:Owner}'],
    ]) {
      expect(xml).toContain(`<feature name="${name}" value="${value}"/>`);
    }

    const reloaded = Archimate.fromXml(archimate.toXml());
    expect(allChildren(reloaded.getView(viewId)!.children).find(c => c.id === objectId)).toEqual(child(objectId));
  });

  it('removes a setting given null, or given Archi default, from the attributes and the features', () => {
    archimate.updateDiagramObjectStyle(viewId, objectId, {
      lineWidth: LineWidth.Medium,
      lineAlpha: 100,
      gradient: Gradient.Top,
      fillColor: '#ffffff',
    });

    archimate.updateDiagramObjectStyle(viewId, objectId, {
      lineWidth: LineWidth.Normal,
      lineAlpha: 255,
      gradient: null,
      fillColor: null,
      textAlignment: TextAlignment.Center,
      deriveElementLineColor: true,
    });

    expect(pick(child(objectId), objectKeys)).toEqual({});
    expect(child(objectId).features).toBeUndefined();
    expect(childXml(archimate.toXml(), objectId)).not.toMatch(/lineWidth|fillColor|textAlignment|<feature/);
  });

  it('leaves out settings that are not given, and keeps features it does not know', async () => {
    const loaded = await loadFile('tests/fixtures/roundtrip/diagram-features.archimate');

    loaded.updateDiagramObjectStyle('id-view-styled', 'id-dmo-customer', { gradient: null, lineAlpha: 64 });

    const features = loaded.getView('id-view-styled')!.children[0].features!;
    expect([...features]).toEqual([
      ['iconColor', '#ff0000'],
      ['custom', 'kept'],
      ['lineAlpha', '64'],
      ['iconVisible', '2'],
      ['deriveElementLineColor', 'false'],
      ['lineStyle', '1'],
    ]);
    expect(loaded.getView('id-view-styled')!.children[0].fillColor).toBe('#ffffb5');
  });

  it('sets the border of a group and a note from their own codes', async () => {
    archimate.updateDiagramObjectStyle(viewId, groupId, { borderType: GroupBorderType.Rectangle, textPosition: TextPosition.Center });
    expect(child(groupId).borderType).toBe(1);
    expect(() => archimate.updateDiagramObjectStyle(viewId, groupId, { borderType: NoteBorderType.None })).toThrow(
      'Unknown borderType 2; expected one of 0, 1.'
    );

    const loaded = await loadFile('tests/fixtures/roundtrip/label-expressions.archimate');
    expect(loaded.updateDiagramObjectStyle('id-label-view', 'id-label-note', { borderType: NoteBorderType.None })).toBe(true);
    expect(childXml(loaded.toXml(), 'id-label-note')).toContain('borderType="2"');
  });

  it('refuses a setting on a kind of shape that does not have it', async () => {
    expect(() => archimate.updateDiagramObjectStyle(viewId, objectId, { borderType: 1 })).toThrow(
      `Diagram object ${objectId} is a DiagramObject; borderType applies only to Group, Note`
    );
    expect(() => archimate.updateDiagramObjectStyle(viewId, objectId, { borderColor: '#000000' })).toThrow(/borderColor applies only to/);
    expect(() => archimate.updateDiagramObjectStyle(viewId, groupId, { figure: DiagramObjectFigure.Alternate })).toThrow(
      `Diagram object ${groupId} is a Group; only an ArchiMate diagram object has an alternate figure`
    );

    const canvas = await loadFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate');
    const canvasView = canvas.listViews({ type: 'CanvasModel' })[0];
    const image = allChildren(canvasView.children).find(c => c.type === 'CanvasModelImage')!;
    expect(() => canvas.updateDiagramObjectStyle(canvasView.id, image.id, { textPosition: TextPosition.Top })).toThrow(
      /is a CanvasModelImage; textPosition applies only to/
    );
    expect(canvas.updateDiagramObjectStyle(canvasView.id, image.id, { borderColor: '#123456' })).toBe(true);
  });

  it('refuses invalid values and changes nothing when one setting is refused', () => {
    const before = child(objectId);
    for (const [style, message] of [
      [{ fillColor: 'red' }, 'Invalid fillColor "red"; expected a colour such as "#ff0000".'],
      [{ alpha: 256 }, 'Invalid alpha 256; expected a whole number from 0 to 255.'],
      [{ lineWidth: 4 }, 'Unknown lineWidth 4; expected one of 1, 2, 3.'],
      [{ gradient: 4 }, 'Unknown gradient 4; expected one of -1, 0, 1, 2, 3.'],
      [{ deriveElementLineColor: 'no' }, 'Invalid deriveElementLineColor "no"; expected true or false.'],
      [{ font: '' }, 'Invalid font ""; expected a non-empty string.'],
      [{ fillColor: '#00ff00', imagePosition: 10 }, 'Unknown imagePosition 10; expected one of 0, 1, 2, 3, 4, 5, 6, 7, 8, 9.'],
      [{ shadow: true }, 'Unknown style setting "shadow".'],
    ] as const) {
      expect(() => archimate.updateDiagramObjectStyle(viewId, objectId, style as DiagramObjectStyle)).toThrow(message);
    }
    expect(child(objectId)).toEqual(before);
  });

  it('returns false for a view or diagram object that is not found', () => {
    expect(archimate.updateDiagramObjectStyle('missing', objectId, { fillColor: '#ffffff' })).toBe(false);
    expect(archimate.updateDiagramObjectStyle(viewId, 'missing', { fillColor: '#ffffff' })).toBe(false);
  });

  it('takes the same settings when adding a diagram object or a group', () => {
    const object = archimate.addDiagramObject(viewId, 'role', bounds, { gradient: Gradient.Left, labelExpression: '${type}', alpha: 255 })!;
    expect(object.gradient).toBe(Gradient.Left);
    expect(object.alpha).toBeUndefined();
    expect([...object.features!]).toEqual([
      ['gradient', '1'],
      ['labelExpression', '${type}'],
    ]);

    const group = archimate.addGroup(viewId, 'Tabless', bounds, { borderType: GroupBorderType.Rectangle, documentation: 'Notes' })!;
    expect(group).toMatchObject({ borderType: 1, documentation: 'Notes' });
    expect(() => archimate.addGroup(viewId, 'Group', bounds, { figure: DiagramObjectFigure.Alternate })).toThrow(
      /only an ArchiMate diagram object has an alternate figure/
    );
    expect(() => archimate.addDiagramObject(viewId, 'role', bounds, { borderType: 0 })).toThrow(/borderType applies only to/);
    expect(archimate.getView(viewId)!.children).toHaveLength(3);
  });

  it('keeps settings through a snapshot and the JSON format', () => {
    archimate.updateDiagramObjectStyle(viewId, objectId, { lineAlpha: 10, labelExpression: '${name}', font });
    archimate.updateConnectionStyle(viewId, connectionId, { nameVisible: false, lineWidth: LineWidth.Medium });

    const restored = Archimate.fromSnapshot(archimate.snapshot());
    const fromJson = Archimate.fromJson(archimate.toJson());
    for (const copy of [restored, fromJson]) {
      expect(copy.getView(viewId)!.children).toEqual(archimate.getView(viewId)!.children);
    }
  });

  describe('updateConnectionStyle', () => {
    it('sets every setting of a connection that shows a relationship, except lineStyle', () => {
      const style = {
        lineColor: '#ff0000',
        lineWidth: LineWidth.Heavy,
        font,
        fontColor: '#00ff00',
        textAlignment: TextAlignment.Right,
        textPosition: ConnectionTextPosition.Target,
        textRelativePosition: TextRelativePosition.NorthEast,
        nameVisible: false,
        labelExpression: '${name}',
      } satisfies ConnectionStyle;

      expect(archimate.updateConnectionStyle(viewId, connectionId, style)).toBe(true);

      expect(pick(connection(connectionId), connectionKeys)).toEqual(style);
      const xml = archimate.toXml();
      const start = xml.indexOf(`id="${connectionId}"`);
      const tag = xml.slice(start, xml.indexOf('>', start));
      for (const attribute of [
        `font="${font}"`,
        'fontColor="#00ff00"',
        'lineColor="#ff0000"',
        'lineWidth="3"',
        'textAlignment="4"',
        'textPosition="2"',
      ]) {
        expect(tag).toContain(` ${attribute}`);
      }
      expect(xml).toContain('<feature name="textRelativePosition" value="17"/>');
      expect(xml).toContain('<feature name="nameVisible" value="false"/>');
      expect(xml).toContain('<feature name="labelExpression" value="${name}"/>');

      expect(() => archimate.updateConnectionStyle(viewId, connectionId, { lineStyle: ConnectionLineStyle.Dashed })).toThrow(
        `Connection ${connectionId} has no lineStyle: it shows a relationship, which is drawn in its own notation.`
      );
    });

    it('sets the line style and arrows of a connection that shows no relationship', () => {
      const plain = archimate.addConnection(viewId, objectId, groupId, undefined, {
        lineStyle: ConnectionLineStyle.Dotted + ConnectionLineStyle.ArrowHollowTarget,
      })!;
      expect(plain.lineStyle).toBe(20);
      expect(archimate.toXml()).toMatch(new RegExp(`id="${plain.id}"[^>]* type="20"`));

      archimate.updateConnectionStyle(viewId, plain.id, { lineStyle: ConnectionLineStyle.Solid });
      expect(connection(plain.id).lineStyle).toBeUndefined();
      expect(() => archimate.updateConnectionStyle(viewId, plain.id, { lineStyle: 256 })).toThrow(
        'Invalid lineStyle 256; expected a whole number from 0 to 255.'
      );
    });

    it('removes a setting given null or Archi default, and changes nothing when one setting is refused', () => {
      archimate.updateConnectionStyle(viewId, connectionId, { nameVisible: false, textRelativePosition: TextRelativePosition.South });
      archimate.updateConnectionStyle(viewId, connectionId, { nameVisible: true, textRelativePosition: null });
      expect(pick(connection(connectionId), connectionKeys)).toEqual({});
      expect(connection(connectionId).features).toBeUndefined();

      expect(() => archimate.updateConnectionStyle(viewId, connectionId, { lineColor: '#000000', textPosition: 3 })).toThrow(
        'Unknown textPosition 3; expected one of 0, 1, 2.'
      );
      expect(connection(connectionId).lineColor).toBeUndefined();
    });

    it('sets bendpoints in the form Archi writes, and removes them given null or an empty array', () => {
      const points = [
        { startX: 40, startY: -20, endX: -60, endY: 30 },
        { startX: 0, startY: 0, endX: 5, endY: 0 },
      ];
      expect(archimate.updateConnectionStyle(viewId, connectionId, { bendpoints: points })).toBe(true);
      points[0].startX = 999;
      expect(connection(connectionId).bendpoints).toEqual([
        { startX: 40, startY: -20, endX: -60, endY: 30 },
        { startX: 0, startY: 0, endX: 5, endY: 0 },
      ]);
      expect(archimate.toXml()).toMatch(/<bendpoint startX="40" startY="-20" endX="-60" endY="30"\/>\s*<bendpoint endX="5"\/>/);

      const loaded = Archimate.fromXml(archimate.toXml());
      expect(loaded.getView(viewId)!.children).toEqual(archimate.getView(viewId)!.children);

      archimate.updateConnectionStyle(viewId, connectionId, { bendpoints: null });
      expect(connection(connectionId).bendpoints).toBeUndefined();
      expect(archimate.toXml()).not.toContain('<bendpoint');

      archimate.updateConnectionStyle(viewId, connectionId, { bendpoints: points });
      archimate.updateConnectionStyle(viewId, connectionId, { bendpoints: [] });
      expect(connection(connectionId).bendpoints).toBeUndefined();
      expect(archimate.toXml()).not.toContain('<bendpoint');

      const plain = archimate.addConnection(viewId, objectId, groupId, undefined, {
        bendpoints: [{ startX: 0, startY: 50, endX: 0, endY: -50 }],
      })!;
      expect(plain.bendpoints).toEqual([{ startX: 0, startY: 50, endX: 0, endY: -50 }]);
    });

    it('refuses bendpoints that are not whole-number offsets, changing nothing', () => {
      for (const [bendpoints, message] of [
        [{ startX: 1 }, 'Invalid bendpoints {"startX":1}; expected an array'],
        [[{ startX: 1, startY: 2, endX: 3 }], 'Invalid bendpoints[0] {"startX":1,"startY":2,"endX":3}; expected an array'],
        [[{ startX: 1.5, startY: 2, endX: 3, endY: 4 }], 'Invalid bendpoints[0]'],
        [[{ startX: 1, startY: 2, endX: 3, endY: 4, x: 0 }], 'Invalid bendpoints[0]'],
        [[null], 'Invalid bendpoints[0] null'],
      ] as const) {
        expect(() =>
          archimate.updateConnectionStyle(viewId, connectionId, { lineColor: '#000000', bendpoints: bendpoints as unknown as [] })
        ).toThrow(message);
      }
      expect(connection(connectionId).lineColor).toBeUndefined();
      expect(connection(connectionId).bendpoints).toBeUndefined();
    });

    it('finds a connection that starts on another connection', async () => {
      const loaded = await loadFile('tests/fixtures/roundtrip/connection-to-connection.archimate');
      const view = loaded.listViews()[0];
      const nested = allConnections(view.children).find(c => allConnections(view.children).some(o => o.sourceConnections.includes(c)))!;

      expect(loaded.updateConnectionStyle(view.id, nested.id, { lineColor: '#abcdef' })).toBe(true);
      expect(allConnections(loaded.getView(view.id)!.children).find(c => c.id === nested.id)!.lineColor).toBe('#abcdef');
    });

    it('returns false for a view or connection that is not found, or a diagram object id', () => {
      expect(archimate.updateConnectionStyle('missing', connectionId, { lineColor: '#000000' })).toBe(false);
      expect(archimate.updateConnectionStyle(viewId, 'missing', { lineColor: '#000000' })).toBe(false);
      expect(archimate.updateConnectionStyle(viewId, objectId, { lineColor: '#000000' })).toBe(false);
    });
  });

  it('reads label expressions as a setting of shapes and connections', async () => {
    const loaded = await loadFile('tests/fixtures/roundtrip/label-expressions.archimate');
    const view = loaded.getView('id-label-view')!;

    expect(allChildren(view.children).map(c => c.labelExpression)).toEqual([
      '${name} (${type})',
      '${name}\n${property:Owner}',
      undefined,
      '${content}',
    ]);
    expect(allConnections(view.children)[0].labelExpression).toBe('${name}');
  });
});

/** The file with the `<feature>` lines of each element sorted, so files that differ only in feature order compare equal. */
function withSortedFeatures(xml: string): string {
  return xml.replace(/(?:^\s*<feature [^\n]*\n)+/gm, block => block.split('\n').filter(Boolean).sort().join('\n') + '\n');
}

/**
 * Rebuilds the appearance of every shape and connection in files Archi wrote: clears each setting, sets it again
 * through the API, and expects the same file. This checks that every value Archi writes is accepted, on the kinds of
 * shape that have it, and is written back where Archi writes it.
 */
describe('appearance settings in files Archi wrote', () => {
  it.each([
    'tests/fixtures/archi/Archisurance.archimate',
    'tests/fixtures/archi/Archisurance-xmlexchange.archimate',
    'tests/fixtures/archi/test.archimate',
    'tests/fixtures/archi/modelimporter-test.archimate',
    'tests/fixtures/roundtrip/sketch-and-canvas.archimate',
    'tests/fixtures/roundtrip/diagram-features.archimate',
    'tests/fixtures/roundtrip/label-expressions.archimate',
  ])('%s', async path => {
    const archimate = await loadFile(path);
    const original = archimate.toXml();
    let settings = 0;

    for (const view of archimate.listViews()) {
      for (const child of allChildren(view.children)) {
        const style = pick(child, objectKeys) as DiagramObjectStyle;
        const cleared = Object.fromEntries(Object.keys(style).map(key => [key, null]));
        archimate.updateDiagramObjectStyle(view.id, child.id, cleared);
        archimate.updateDiagramObjectStyle(view.id, child.id, style);
        settings += Object.keys(style).length;
      }
      for (const connection of allConnections(view.children)) {
        const style = pick(connection, connectionKeys) as ConnectionStyle;
        const cleared = Object.fromEntries(Object.keys(style).map(key => [key, null]));
        archimate.updateConnectionStyle(view.id, connection.id, cleared);
        archimate.updateConnectionStyle(view.id, connection.id, style);
        settings += Object.keys(style).length;
      }
    }

    // Clearing a feature and setting it again moves it to the end of the list, as in Archi; every attribute keeps its place.
    expect(settings).toBeGreaterThan(0);
    expect(withSortedFeatures(archimate.toXml())).toBe(withSortedFeatures(original));
  });
});
