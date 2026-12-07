import { describe, it, expect, beforeEach } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';
import { DiagramObjectFigure, TextAlignment } from '../src/constants/archi-codes.mjs';
import type { Element } from '../src/interfaces/Element.mjs';
import { readFile } from 'fs/promises';
import { XMLParser } from 'fast-xml-parser';
import type { Schema } from '../src/interfaces/schema/Schema.mjs';
import type { Folder as SchemaFolder } from '../src/interfaces/schema/Folder.mjs';
import type { Element as SchemaElement } from '../src/interfaces/schema/Element.mjs';
import { archimateFromSchema, archimateToSchema } from '../src/internal/SchemaAccess.mjs';
import type { Child } from '../src/interfaces/Child.mjs';
import { findById, modelXml } from './helpers.mjs';

describe('ViewManager', () => {
  let archimate: Archimate;

  beforeEach(() => {
    archimate = new Archimate();

    // Add some test elements
    const appComponent1: Element = {
      id: 'app-1',
      type: 'ApplicationComponent',
      name: 'App Component 1',
      properties: [{ key: 'version', value: '1.0' }],
    };

    const appComponent2: Element = {
      id: 'app-2',
      type: 'ApplicationComponent',
      name: 'App Component 2',
      properties: [{ key: 'version', value: '2.0' }],
    };

    const businessProcess: Element = {
      id: 'bp-1',
      type: 'BusinessProcess',
      name: 'Business Process 1',
    };

    const relationship: Element = {
      id: 'rel-1',
      type: 'FlowRelationship',
      name: 'Flow',
      source: 'app-1',
      target: 'app-2',
    };

    archimate.upsertElement(appComponent1);
    archimate.upsertElement(appComponent2);
    archimate.upsertElement(businessProcess);
    archimate.upsertElement(relationship);
  });

  describe('createView', () => {
    it('should create a new view with basic properties', () => {
      const view = archimate.createView('Test View', {
        documentation: 'Test documentation',
        viewpoint: 'application_cooperation',
      });

      expect(view).toBeDefined();
      expect(view.name).toBe('Test View');
      expect(view.type).toBe('ArchimateDiagramModel');
      expect(view.documentation).toBe('Test documentation');
      expect(view.viewpoint).toBe('application_cooperation');
      expect(view.children).toEqual([]);
    });

    it('should add the view to the diagrams folder', () => {
      const view = archimate.createView('Test View');
      const views = archimate.listViews();

      expect(views).toHaveLength(1);
      expect(views[0].id).toBe(view.id);
      expect(views[0].name).toBe('Test View');
    });
  });

  describe('addDiagramObject', () => {
    it('should add a diagram object to a view', () => {
      const view = archimate.createView('Test View');
      const bounds = { x: 100, y: 100, width: 120, height: 55 };

      const diagramObject = archimate.addDiagramObject(view.id, 'app-1', bounds, {
        fillColor: '#ff0000',
        textAlignment: 1,
      });

      expect(diagramObject).toBeDefined();
      expect(diagramObject?.type).toBe('DiagramObject');
      expect(diagramObject?.archimateElement).toBe('app-1');
      expect(diagramObject?.bounds).toEqual(bounds);
      expect(diagramObject?.fillColor).toBe('#ff0000');
      expect(diagramObject?.textAlignment).toBe(1);
    });

    it('should throw error for non-existent element', () => {
      const view = archimate.createView('Test View');
      const bounds = { x: 100, y: 100, width: 120, height: 55 };

      expect(() => {
        archimate.addDiagramObject(view.id, 'non-existent', bounds);
      }).toThrow('Element with ID non-existent not found in model');
    });

    it('should return null for non-existent view', () => {
      const bounds = { x: 100, y: 100, width: 120, height: 55 };
      const result = archimate.addDiagramObject('non-existent-view', 'app-1', bounds);

      expect(result).toBeNull();
    });
  });

  describe('addGroup', () => {
    it('should add a group to a view', () => {
      const view = archimate.createView('Test View');
      const bounds = { x: 50, y: 50, width: 300, height: 200 };

      const group = archimate.addGroup(view.id, 'Test Group', bounds, {
        fillColor: '#0000ff',
        documentation: 'Group documentation',
      });

      expect(group).toBeDefined();
      expect(group?.type).toBe('Group');
      expect(group?.name).toBe('Test Group');
      expect(group?.bounds).toEqual(bounds);
      expect(group?.fillColor).toBe('#0000ff');
      expect(group?.documentation).toBe('Group documentation');
      expect(group?.children).toEqual([]);
    });

    it('should left-align a new group, as Archi writes one', () => {
      const view = archimate.createView('Test View');

      const group = archimate.addGroup(view.id, 'Group', { x: 696, y: 372, width: 400, height: 140 }, { id: 'fc474050' })!;

      expect(group.textAlignment).toBe(TextAlignment.Left);
      // As every group in Archi's testCopySnapshot.archimate
      expect(archimate.toXml()).toContain('<child xsi:type="archimate:Group" id="fc474050" name="Group" textAlignment="1">');
      expect(Archimate.fromXml(archimate.toXml()).getView(view.id)!.children).toEqual([group]);
    });

    it('should keep a given text alignment, and centre the text, Archi default, for null', () => {
      const view = archimate.createView('Test View');
      const bounds = { x: 0, y: 0, width: 400, height: 140 };

      const right = archimate.addGroup(view.id, 'Right', bounds, { textAlignment: TextAlignment.Right })!;
      const centred = archimate.addGroup(view.id, 'Centred', bounds, { textAlignment: null })!;

      expect(right.textAlignment).toBe(TextAlignment.Right);
      expect(centred).not.toHaveProperty('textAlignment');
      expect(archimate.toXml()).toContain(`<child xsi:type="archimate:Group" id="${centred.id}" name="Centred">`);
    });
  });

  describe('addGroup with parentId', () => {
    const bounds = { x: 10, y: 10, width: 100, height: 80 };

    it('should add a group inside a group and inside an ArchiMate diagram object, at any depth', () => {
      const view = archimate.createView('Test View');
      const outer = archimate.addGroup(view.id, 'Outer', { x: 0, y: 0, width: 400, height: 300 })!;
      const inner = archimate.addGroup(view.id, 'Inner', bounds, { parentId: outer.id, fillColor: '#ffffff' })!;
      const deep = archimate.addGroup(view.id, 'Deep', bounds, { parentId: inner.id })!;
      const object = archimate.addDiagramObject(view.id, 'app-1', { x: 500, y: 0, width: 300, height: 200 })!;
      const inObject = archimate.addGroup(view.id, 'In object', bounds, { parentId: object.id })!;

      const children = archimate.getView(view.id)!.children;
      expect(children[0].children.map(child => child.id)).toEqual([inner.id]);
      expect(children[0].children[0].children.map(child => child.id)).toEqual([deep.id]);
      expect(children[1].children.map(child => child.id)).toEqual([inObject.id]);
      expect(inner).toMatchObject({ type: 'Group', name: 'Inner', bounds, fillColor: '#ffffff' });
      expect(inner).not.toHaveProperty('parentId');
      expect(Archimate.fromXml(archimate.toXml()).getView(view.id)!.children).toEqual(children);
    });

    it('should throw for a parent that is not in the view or cannot hold a group, and add nothing', () => {
      const view = archimate.createView('Test View');
      archimate.updateElement(view.id, { child: [{ id: 'id-note', type: 'Note', bounds }] });

      expect(() => archimate.addGroup(view.id, 'G', bounds, { parentId: 'id-missing' })).toThrowError(
        'Group or diagram object with ID id-missing not found in view'
      );
      expect(() => archimate.addGroup(view.id, 'G', bounds, { parentId: 'id-note' })).toThrowError(
        'Group or diagram object with ID id-note not found in view'
      );
      expect(archimate.getView(view.id)!.children.map(child => child.id)).toEqual(['id-note']);
    });

    it('should return null for a view that does not exist', () => {
      expect(archimate.addGroup('id-missing-view', 'G', bounds, { parentId: 'id-x' })).toBeNull();
    });
  });

  describe('addDiagramObject with parentId', () => {
    it('should add a diagram object to a group', () => {
      const view = archimate.createView('Test View');
      const groupBounds = { x: 50, y: 50, width: 300, height: 200 };
      const group = archimate.addGroup(view.id, 'Test Group', groupBounds);

      const objectBounds = { x: 20, y: 20, width: 120, height: 55 };
      const diagramObject = archimate.addDiagramObject(view.id, 'app-1', objectBounds, { parentId: group!.id });

      expect(diagramObject).toBeDefined();
      expect(diagramObject?.archimateElement).toBe('app-1');
      expect(diagramObject?.bounds).toEqual(objectBounds);

      // Verify the object is in the group
      const updatedView = archimate.getView(view.id);
      const updatedGroup = updatedView?.children?.[0] as any;
      expect(updatedGroup.children).toHaveLength(1);
      expect(updatedGroup.children[0].id).toBe(diagramObject?.id);
      expect(diagramObject).not.toHaveProperty('parentId');
    });

    it('should add a diagram object inside another diagram object and inside a nested group', () => {
      const view = archimate.createView('Test View');
      const outer = archimate.addDiagramObject(view.id, 'app-1', { x: 0, y: 0, width: 300, height: 200 })!;
      const inner = archimate.addDiagramObject(view.id, 'app-2', { x: 10, y: 10, width: 120, height: 55 }, { parentId: outer.id })!;
      const group = archimate.addGroup(view.id, 'Outer', { x: 400, y: 0, width: 300, height: 200 })!;
      const nestedGroup = archimate.addDiagramObject(view.id, 'app-1', { x: 5, y: 5, width: 200, height: 100 }, { parentId: group.id })!;
      const deep = archimate.addDiagramObject(view.id, 'app-2', { x: 1, y: 1, width: 50, height: 30 }, { parentId: nestedGroup.id })!;

      const children = archimate.getView(view.id)!.children;
      expect(children[0].children.map(child => child.id)).toEqual([inner.id]);
      expect(children[1].children[0].children.map(child => child.id)).toEqual([deep.id]);
      expect(Archimate.fromXml(archimate.toXml()).getView(view.id)!.children).toEqual(children);
    });

    it('should throw for a parent that is not in the view or cannot hold a diagram object', () => {
      const view = archimate.createView('Test View');
      const bounds = { x: 0, y: 0, width: 10, height: 10 };
      const note: Child = { id: 'id-note', type: 'Note', bounds };
      archimate.updateElement(view.id, { child: [note] });

      expect(() => archimate.addDiagramObject(view.id, 'app-1', bounds, { parentId: 'id-missing' })).toThrowError(
        'Group or diagram object with ID id-missing not found in view'
      );
      expect(() => archimate.addDiagramObject(view.id, 'app-1', bounds, { parentId: 'id-note' })).toThrowError(
        'Group or diagram object with ID id-note not found in view'
      );
      expect(archimate.getView(view.id)!.children.map(child => child.id)).toEqual(['id-note']);
    });
  });

  describe('addConnection', () => {
    it('should create a connection between diagram objects', () => {
      const view = archimate.createView('Test View');
      const bounds1 = { x: 100, y: 100, width: 120, height: 55 };
      const bounds2 = { x: 300, y: 100, width: 120, height: 55 };

      const obj1 = archimate.addDiagramObject(view.id, 'app-1', bounds1);
      const obj2 = archimate.addDiagramObject(view.id, 'app-2', bounds2);

      const connection = archimate.addConnection(view.id, obj1!.id, obj2!.id, 'rel-1', { lineColor: '#00ff00', lineWidth: 2 });

      expect(connection).toBeDefined();
      expect(connection?.type).toBe('Connection');
      expect(connection?.source).toBe(obj1!.id);
      expect(connection?.target).toBe(obj2!.id);
      expect(connection?.archimateRelationship).toBe('rel-1');
      expect(connection?.lineColor).toBe('#00ff00');
      expect(connection?.lineWidth).toBe(2);
    });
  });

  describe('id and index options when adding', () => {
    const bounds = { x: 10, y: 10, width: 120, height: 55 };

    it('should use the given ids, so an undone add can be redone with the same id', () => {
      const view = archimate.createView('Test View');
      const group = archimate.addGroup(view.id, 'G', { x: 0, y: 0, width: 400, height: 300 }, { id: 'id-group' })!;
      const a = archimate.addDiagramObject(view.id, 'app-1', bounds, { id: 'id-a', parentId: group.id })!;
      const b = archimate.addDiagramObject(view.id, 'app-2', bounds, { id: 'id-b', parentId: group.id })!;
      const connection = archimate.addConnection(view.id, a.id, b.id, 'rel-1', { id: 'id-connection' })!;
      expect([group.id, a.id, b.id, connection.id]).toEqual(['id-group', 'id-a', 'id-b', 'id-connection']);

      // Undo the connection and redo it with the same id
      expect(archimate.removeConnection(view.id, 'id-connection')).toEqual(['id-connection']);
      expect(archimate.hasId('id-connection')).toBe(false);
      archimate.addConnection(view.id, a.id, b.id, 'rel-1', { id: 'id-connection' });
      expect(archimate.hasId('id-connection')).toBe(true);

      const reloaded = Archimate.fromXml(archimate.toXml());
      expect(reloaded.getView(view.id)).toEqual(archimate.getView(view.id));
      expect(reloaded.getView(view.id)!.children[0].children[0].sourceConnections[0].id).toBe('id-connection');
    });

    it('should throw for an id that is empty or already used anywhere in the model, and add nothing', () => {
      const view = archimate.createView('Test View');
      const object = archimate.addDiagramObject(view.id, 'app-1', bounds, { id: 'id-a' })!;
      const other = archimate.addDiagramObject(view.id, 'app-2', bounds)!;
      const before = archimate.toXml();

      for (const id of ['id-a', 'app-1', view.id, '']) {
        const message = `Id "${id}" is empty or already used in the model.`;
        expect(() => archimate.addDiagramObject(view.id, 'app-2', bounds, { id })).toThrowError(message);
        expect(() => archimate.addGroup(view.id, 'G', bounds, { id })).toThrowError(message);
        expect(() => archimate.addConnection(view.id, object.id, other.id, 'rel-1', { id })).toThrowError(message);
      }
      expect(archimate.toXml()).toBe(before);
    });

    it('should insert at the given index among the parent’s children', () => {
      const view = archimate.createView('Test View');
      const a = archimate.addDiagramObject(view.id, 'app-1', bounds)!;
      const b = archimate.addDiagramObject(view.id, 'app-2', bounds)!;
      // A group added behind the shapes it surrounds, in one call
      const group = archimate.addGroup(view.id, 'Behind', { x: 0, y: 0, width: 400, height: 300 }, { index: 0 })!;
      const middle = archimate.addDiagramObject(view.id, 'bp-1', bounds, { index: 2 })!;
      const last = archimate.addGroup(view.id, 'Last', bounds, { index: 4 })!;
      expect(archimate.getView(view.id)!.children.map(child => child.id)).toEqual([group.id, a.id, middle.id, b.id, last.id]);

      const first = archimate.addDiagramObject(view.id, 'app-1', bounds, { parentId: group.id, index: 0 })!;
      const before = archimate.addDiagramObject(view.id, 'app-2', bounds, { parentId: group.id, index: 0 })!;
      expect(archimate.getView(view.id)!.children[0].children.map(child => child.id)).toEqual([before.id, first.id]);
    });

    it('should throw a RangeError for an index outside 0 to the number of children, and add nothing', () => {
      const view = archimate.createView('Test View');
      const group = archimate.addGroup(view.id, 'G', bounds)!;
      const before = archimate.toXml();

      for (const index of [-1, 2, 0.5, Number.NaN]) {
        expect(() => archimate.addDiagramObject(view.id, 'app-1', bounds, { index })).toThrowError(RangeError);
        expect(() => archimate.addGroup(view.id, 'G', bounds, { index })).toThrowError(
          `index must be an integer from 0 to 1, got ${index}`
        );
      }
      // The group has no children, so only 0 is allowed
      expect(() => archimate.addDiagramObject(view.id, 'app-1', bounds, { parentId: group.id, index: 1 })).toThrowError(
        'index must be an integer from 0 to 0, got 1'
      );
      expect(archimate.toXml()).toBe(before);
      expect(archimate.getView(view.id)!.children[0].children).toEqual([]);
    });

    it('should leave no child list behind when an add into an empty container throws', () => {
      const view = archimate.createView('Test View');
      const group = archimate.addGroup(view.id, 'G', bounds)!;
      const before = archimate.snapshot();

      expect(() => archimate.addDiagramObject(view.id, 'id-missing', bounds, { parentId: group.id })).toThrowError(
        'Element with ID id-missing not found in model'
      );
      expect(() => archimate.addGroup(view.id, 'G', bounds, { parentId: group.id, fillColor: 'red' })).toThrowError();
      expect(archimate.snapshot()).toStrictEqual(before);
      // No empty child list is left on the group, which getElement shows
      expect(archimate.getElement(view.id)!.child![0]).not.toHaveProperty('child');
    });
  });

  describe('updateDiagramObjectStyle', () => {
    it('should update diagram object visual properties', () => {
      const view = archimate.createView('Test View');
      const bounds = { x: 100, y: 100, width: 120, height: 55 };
      const obj = archimate.addDiagramObject(view.id, 'app-1', bounds);

      const newBounds = { x: 200, y: 200, width: 150, height: 75 };
      const success = archimate.updateDiagramObjectStyle(view.id, obj!.id, {
        fillColor: '#ffff00',
        bounds: newBounds,
        textAlignment: 1,
      });

      expect(success).toBe(true);

      // Verify the changes
      const updatedView = archimate.getView(view.id);
      const updatedObj = updatedView?.children?.[0] as any;
      expect(updatedObj.fillColor).toBe('#ffff00');
      expect(updatedObj.bounds).toEqual(newBounds);
      expect(updatedObj.textAlignment).toBe(1);
    });

    it('should switch a diagram object to the alternate figure and back', () => {
      const view = archimate.createView('Test View');
      const obj = archimate.addDiagramObject(view.id, 'app-1', { x: 100, y: 100, width: 120, height: 55 })!;
      const figureOf = () => archimate.getView(view.id)!.children[0].figure;

      expect(archimate.updateDiagramObjectStyle(view.id, obj.id, { figure: DiagramObjectFigure.Alternate })).toBe(true);
      expect(figureOf()).toBe(1);
      expect(archimate.toXml()).toMatch(new RegExp(`<child xsi:type="archimate:DiagramObject" id="${obj.id}"[^>]* type="1"`));

      expect(archimate.updateDiagramObjectStyle(view.id, obj.id, { figure: DiagramObjectFigure.Default })).toBe(true);
      expect(figureOf()).toBeUndefined();
      expect(archimate.toXml()).not.toMatch(/<child [^>]* type="/);
    });

    it('should refuse a figure for other diagram children or an unknown figure', () => {
      const view = archimate.createView('Test View');
      const obj = archimate.addDiagramObject(view.id, 'app-1', { x: 100, y: 100, width: 120, height: 55 })!;
      const group = archimate.addGroup(view.id, 'Group', { x: 0, y: 200, width: 400, height: 200 })!;

      expect(() => archimate.updateDiagramObjectStyle(view.id, group.id, { fillColor: '#ff0000', figure: 1 })).toThrowError(
        `Diagram object ${group.id} is a Group; only an ArchiMate diagram object has an alternate figure`
      );
      expect(archimate.getView(view.id)!.children[1].fillColor).toBeUndefined();
      expect(() => archimate.updateDiagramObjectStyle(view.id, obj.id, { figure: 2 })).toThrowError(
        'Unknown figure 2; expected one of 0, 1.'
      );
      expect(archimate.updateDiagramObjectStyle(view.id, 'missing', { figure: 1 })).toBe(false);
    });
  });

  describe('figure when adding diagram objects', () => {
    const bounds = { x: 100, y: 100, width: 120, height: 55 };

    it('should add a diagram object drawn as the alternate figure, at the top level and in a group', () => {
      const view = archimate.createView('Test View');
      const group = archimate.addGroup(view.id, 'Group', { x: 0, y: 200, width: 400, height: 200 })!;

      const obj = archimate.addDiagramObject(view.id, 'app-1', bounds, { figure: DiagramObjectFigure.Alternate })!;
      const nested = archimate.addDiagramObject(view.id, 'app-2', bounds, { parentId: group.id, figure: DiagramObjectFigure.Alternate })!;

      expect(obj.figure).toBe(1);
      expect(nested.figure).toBe(1);
      const xml = archimate.toXml();
      expect(xml).toMatch(new RegExp(`<child xsi:type="archimate:DiagramObject" id="${obj.id}"[^>]* type="1"`));
      expect(xml).toMatch(new RegExp(`<child xsi:type="archimate:DiagramObject" id="${nested.id}"[^>]* type="1"`));
    });

    it('should write no figure for the default figure', () => {
      const view = archimate.createView('Test View');
      const group = archimate.addGroup(view.id, 'Group', { x: 0, y: 200, width: 400, height: 200 })!;

      const obj = archimate.addDiagramObject(view.id, 'app-1', bounds, { figure: DiagramObjectFigure.Default })!;
      const nested = archimate.addDiagramObject(view.id, 'app-2', bounds, { parentId: group.id, figure: DiagramObjectFigure.Default })!;

      expect('figure' in obj).toBe(false);
      expect('figure' in nested).toBe(false);
      expect(archimate.toXml()).not.toMatch(/<child [^>]* type="/);
    });

    it('should refuse an unknown figure without adding anything', () => {
      const view = archimate.createView('Test View');
      const group = archimate.addGroup(view.id, 'Group', { x: 0, y: 200, width: 400, height: 200 })!;

      expect(() => archimate.addDiagramObject(view.id, 'app-1', bounds, { figure: 2 })).toThrowError(
        'Unknown figure 2; expected one of 0, 1.'
      );
      expect(() => archimate.addDiagramObject(view.id, 'app-1', bounds, { parentId: group.id, figure: -1 })).toThrowError(
        'Unknown figure -1; expected one of 0, 1.'
      );
      const children = archimate.getView(view.id)!.children;
      expect(children).toHaveLength(1);
      expect(children[0].children).toHaveLength(0);
    });
  });

  describe('deleteView', () => {
    it('should remove a view from the model', () => {
      const view = archimate.createView('Test View');
      expect(archimate.listViews()).toHaveLength(1);

      const success = archimate.deleteView(view.id);
      expect(success).toBe(true);
      expect(archimate.listViews()).toHaveLength(0);
    });

    it('should return false for non-existent view', () => {
      const success = archimate.deleteView('non-existent');
      expect(success).toBe(false);
    });
  });
});

function savedView(archimate: Archimate, viewId: string): SchemaElement | undefined {
  const folders = archimateToSchema(archimate)['archimate:model'].folder as SchemaFolder | SchemaFolder[];
  const diagrams = (Array.isArray(folders) ? folders : [folders]).find(folder => folder['@_type'] === 'diagrams');
  const elements = diagrams?.element;
  return (Array.isArray(elements) ? elements : elements ? [elements] : []).find(el => el['@_id'] === viewId);
}

describe('view attributes', () => {
  it('should save the viewpoint and background passed to createView', () => {
    const archimate = new Archimate();
    const view = archimate.createView('Layered', { viewpoint: 'layered', background: 1 });

    const saved = savedView(archimate, view.id);
    expect(saved?.['@_viewpoint']).toBe('layered');
    expect(saved?.['@_background']).toBe('1');
  });

  it('should return the viewpoint and background passed to createView from getView and listViews', () => {
    const archimate = new Archimate();
    const view = archimate.createView('Layered', { viewpoint: 'layered', background: 1 });

    expect(archimate.getView(view.id)).toMatchObject({ viewpoint: 'layered', background: 1 });
    expect(archimate.listViews()[0]).toMatchObject({ viewpoint: 'layered', background: 1 });
  });

  it('should return loaded view attributes from getView', async () => {
    const xml = await readFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate', 'utf8');
    const archimate = archimateFromSchema(new XMLParser({ ignoreAttributes: false }).parse(xml) as Schema);

    expect(archimate.getView('id-sketch')?.background).toBe(1);
    expect(archimate.getView('id-canvas')?.connectionRouterType).toBe(2);
  });

  it('should keep loaded view attributes when the view is edited', async () => {
    const xml = await readFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate', 'utf8');
    const archimate = archimateFromSchema(new XMLParser({ ignoreAttributes: false }).parse(xml) as Schema);
    archimate.upsertElement({ id: 'app-1', type: 'ApplicationComponent', name: 'App' });

    for (const viewId of ['id-sketch', 'id-canvas']) {
      archimate.addDiagramObject(viewId, 'app-1', { x: 0, y: 0, width: 120, height: 55 });
    }

    expect(savedView(archimate, 'id-sketch')?.['@_background']).toBe('1');
    expect(savedView(archimate, 'id-canvas')?.['@_connectionRouterType']).toBe('2');
  });
});

describe('listViews', () => {
  async function loadSketchAndCanvas(): Promise<Archimate> {
    const xml = await readFile('tests/fixtures/roundtrip/sketch-and-canvas.archimate', 'utf8');
    const archimate = archimateFromSchema(new XMLParser({ ignoreAttributes: false }).parse(xml) as Schema);
    return archimate;
  }

  it('should list sketch and canvas views as well as ArchiMate views', async () => {
    const archimate = await loadSketchAndCanvas();
    const view = archimate.createView('ArchiMate');

    expect(archimate.listViews().map(v => [v.id, v.type])).toEqual([
      ['id-sketch', 'SketchModel'],
      ['id-canvas', 'CanvasModel'],
      [view.id, 'ArchimateDiagramModel'],
    ]);
  });

  it('should filter views by type', async () => {
    const archimate = await loadSketchAndCanvas();
    const view = archimate.createView('ArchiMate');

    expect(archimate.listViews({ type: 'ArchimateDiagramModel' }).map(v => v.id)).toEqual([view.id]);
    expect(archimate.listViews({ type: 'CanvasModel' }).map(v => v.id)).toEqual(['id-canvas']);
  });
});

describe('non-view elements in the Views folder', () => {
  const xml = modelXml(
    `  <folder name="Business" id="id-business" type="business"/>
  <folder name="Views" id="id-views" type="diagrams">
    <element xsi:type="archimate:BusinessActor" name="Actor" id="id-actor"/>
    <element xsi:type="archimate:ArchimateDiagramModel" name="View" id="id-view"/>
  </folder>`,
    { name: 'M', id: 'id-model' }
  );

  function load(): Archimate {
    const archimate = archimateFromSchema(new XMLParser({ ignoreAttributes: false }).parse(xml) as Schema);
    return archimate;
  }

  it('should not return a non-view element from getView', () => {
    const archimate = load();

    expect(archimate.getView('id-actor')).toBeNull();
    expect(archimate.getView('id-view')?.type).toBe('ArchimateDiagramModel');
  });

  it('should leave non-view elements out of listViews', () => {
    expect(
      load()
        .listViews()
        .map(v => v.id)
    ).toEqual(['id-view']);
  });
});

describe('views loaded from a file', () => {
  const load = async () => Archimate.fromXml(await readFile('tests/fixtures/roundtrip/nested-diagram-objects.archimate', 'utf8'));
  const child = (archimate: Archimate, id: string) => findById(archimate.getView('id-nested-view')!.children, id, c => c.children)!;
  const errors = (archimate: Archimate) => archimate.validateModel().filter(issue => issue.severity === 'error');

  it('returns children, connections and target connections as arrays, also when there are none', async () => {
    const archimate = await load();

    expect(child(archimate, 'id-db-object')).toMatchObject({
      children: [],
      sourceConnections: [],
      targetConnections: ['id-api-to-db', 'id-note-to-db'],
    });
    expect(child(archimate, 'id-group').children.map(nested => nested.id)).toEqual(['id-group-api-object']);
    expect(child(archimate, 'id-note').sourceConnections.map(connection => connection.id)).toEqual([
      'id-note-to-api',
      'id-note-to-connection',
      'id-note-to-db',
    ]);
    expect(child(archimate, 'id-note').sourceConnections[0]).toMatchObject({ sourceConnections: [], targetConnections: [] });
  });

  it('connects to an object that already has target connections', async () => {
    const archimate = await load();

    const connection = archimate.addConnection('id-nested-view', 'id-group-api-object', 'id-db-object', 'id-rel-api-db')!;

    expect(child(archimate, 'id-db-object').targetConnections).toEqual(['id-api-to-db', 'id-note-to-db', connection.id]);
    expect(child(archimate, 'id-group-api-object').sourceConnections.map(c => c.id)).toEqual([connection.id]);
    expect(errors(archimate)).toEqual([]);
    expect(archimate.toXml()).toContain(`targetConnections="id-api-to-db id-note-to-db ${connection.id}"`);
  });

  it('finds and styles objects nested in a group or another object', async () => {
    const archimate = await load();

    expect(archimate.updateDiagramObjectStyle('id-nested-view', 'id-group-portal-object', { fillColor: '#ff0000' })).toBe(true);
    expect(child(archimate, 'id-group-portal-object').fillColor).toBe('#ff0000');
    expect(Archimate.fromXml(archimate.toXml()).getView('id-nested-view')!.children).toEqual(archimate.getView('id-nested-view')!.children);
  });

  it('adds an object to a loaded group next to the objects already in it', async () => {
    const archimate = await load();

    const added = archimate.addDiagramObject(
      'id-nested-view',
      'id-db',
      { x: 300, y: 36, width: 80, height: 40 },
      { parentId: 'id-group' }
    )!;

    expect(child(archimate, 'id-group').children.map(nested => nested.id)).toEqual(['id-group-api-object', added.id]);
    expect(archimate.hasId('id-group-portal-object')).toBe(true);
    expect(errors(archimate)).toEqual([]);

    // Deleting an element removes its diagram objects at any depth, including those loaded from the file
    archimate.deleteElement('id-portal');
    expect(child(archimate, 'id-group-portal-object')).toBeUndefined();
    expect(child(archimate, 'id-group').children.map(nested => nested.id)).toEqual(['id-group-api-object', added.id]);
    expect(errors(archimate)).toEqual([]);
  });

  it('returns copies, so changing a returned view does not change the model', async () => {
    const archimate = await load();
    const before = archimate.toXml();

    const view = archimate.getView('id-nested-view')!;
    const db = findById(view.children, 'id-db-object', c => c.children)!;
    db.fillColor = '#000000';
    db.bounds.x = 999;
    db.targetConnections.push('id-other');
    view.children.pop();
    archimate.addDiagramObject('id-nested-view', 'id-db', { x: 0, y: 0, width: 10, height: 10 })!.bounds.x = 5;

    expect(child(archimate, 'id-db-object')).toMatchObject({ bounds: { x: 480 }, targetConnections: ['id-api-to-db', 'id-note-to-db'] });
    expect(child(archimate, 'id-db-object').fillColor).toBeUndefined();
    expect(archimate.toXml()).not.toContain('x="5"');
    expect(archimate.toXml().length).toBeGreaterThan(before.length);
  });
});

describe('a view or container without children', () => {
  const bounds = { x: 0, y: 0, width: 120, height: 55 };

  function model() {
    const archimate = new Archimate();
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: 'BusinessActor' });
    return archimate;
  }

  /** The child list of every view, as getElement() returns it, compared with a model loaded back from each format. */
  function expectSameAfterReload(archimate: Archimate) {
    const views = (m: Archimate) => archimate.listViews().map(view => m.getElement(view.id)!.child);
    for (const copy of [
      Archimate.fromXml(archimate.toXml()),
      Archimate.fromSnapshot(archimate.snapshot()),
      Archimate.fromJson(archimate.toJson()),
    ]) {
      expect(views(copy)).toEqual(views(archimate));
    }
  }

  it('has no child list when made, as when loaded', () => {
    const archimate = model();
    const viewId = archimate.createView('Empty').id;

    expect(archimate.getElement(viewId)).not.toHaveProperty('child');
    expectSameAfterReload(archimate);
  });

  it('gets no child list from a lookup that finds nothing', () => {
    const archimate = model();
    const viewId = archimate.createView('Empty').id;

    expect(archimate.updateDiagramObjectStyle(viewId, 'missing', { fillColor: '#ffffff' })).toBe(false);
    expect(archimate.updateConnectionStyle(viewId, 'missing', { lineColor: '#ffffff' })).toBe(false);
    expect(() => archimate.addConnection(viewId, 'missing', 'missing')).toThrow();
    expect(() => archimate.addDiagramObject(viewId, 'actor', bounds, { parentId: 'missing' })).toThrow();

    expect(archimate.getElement(viewId)).not.toHaveProperty('child');
    expectSameAfterReload(archimate);
  });

  it('loses its child list when its last child is removed or moved out', () => {
    const archimate = model();
    const viewId = archimate.createView('View').id;
    const otherId = archimate.createView('Other').id;
    const group = archimate.addGroup(viewId, 'Group', { ...bounds, width: 400, height: 200 })!;
    const nested = archimate.addDiagramObject(viewId, 'actor', bounds, { parentId: group.id })!;
    const removed = archimate.addDiagramObject(otherId, 'actor', bounds)!;

    archimate.moveDiagramObject(viewId, nested.id, null, bounds);
    expect(archimate.getElement(viewId)!.child!.find(c => c.id === group.id)).not.toHaveProperty('child');
    archimate.removeDiagramObject(otherId, removed.id);
    expect(archimate.getElement(otherId)).not.toHaveProperty('child');
    expectSameAfterReload(archimate);

    archimate.removeFromView(viewId, [group.id, nested.id]);
    expect(archimate.getElement(viewId)).not.toHaveProperty('child');
    expectSameAfterReload(archimate);
  });

  it('can be added to after loading without a child list', () => {
    const archimate = model();
    const viewId = archimate.createView('Empty').id;
    const loaded = Archimate.fromXml(archimate.toXml());

    const group = loaded.addGroup(viewId, 'Group', { ...bounds, width: 400, height: 200 })!;
    loaded.addDiagramObject(viewId, 'actor', bounds, { parentId: group.id });

    expect(loaded.getView(viewId)!.children.map(c => [c.type, c.children.map(n => n.type)])).toEqual([['Group', ['DiagramObject']]]);
    expectSameAfterReload(loaded);
  });
});
