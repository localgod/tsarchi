import { describe, it, expect } from 'vite-plus/test';
import { Archimate } from '../src/Archimate.mjs';

const bounds = { x: 24, y: 24, width: 400, height: 240 };
const inner = { x: 12, y: 36, width: 120, height: 55 };

function withGroup(): { archimate: Archimate; viewId: string; groupId: string; objectId: string } {
  const archimate = new Archimate();
  archimate.upsertElement({ id: 'app', type: 'ApplicationComponent', name: 'App' });
  const viewId = archimate.createView('Overview').id;
  const groupId = archimate.addGroup(viewId, 'Frontend', bounds, { documentation: 'Web tier' })!.id;
  const objectId = archimate.addDiagramObject(viewId, 'app', inner, { parentId: groupId })!.id;
  return { archimate, viewId, groupId, objectId };
}

function group(archimate: Archimate, viewId: string, groupId: string) {
  return archimate.getView(viewId)!.children.find(child => child.id === groupId)!;
}

describe('updateGroup', () => {
  it('renames a group, keeping its id and children, and round-trips', () => {
    const { archimate, viewId, groupId, objectId } = withGroup();

    expect(archimate.updateGroup(viewId, groupId, { name: 'Web' })).toBe(true);

    const renamed = group(archimate, viewId, groupId);
    expect(renamed.name).toBe('Web');
    expect(renamed.documentation).toBe('Web tier');
    expect(renamed.children.map(child => child.id)).toEqual([objectId]);
    const xml = archimate.toXml();
    expect(xml).toContain('name="Web"');
    const loaded = Archimate.fromXml(xml);
    expect(loaded.toXml()).toBe(xml);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('allows an empty name, which is written as Archi writes it', () => {
    const { archimate, viewId, groupId } = withGroup();

    archimate.updateGroup(viewId, groupId, { name: '' });

    expect(group(archimate, viewId, groupId).name).toBe('');
    const xml = archimate.toXml();
    expect(xml).toMatch(new RegExp(`id="${groupId}" name=""`));
    expect(Archimate.fromXml(xml).toXml()).toBe(xml);
  });

  it('changes and removes the documentation, leaving the name', () => {
    const { archimate, viewId, groupId } = withGroup();

    archimate.updateGroup(viewId, groupId, { documentation: 'Customer facing' });
    expect(group(archimate, viewId, groupId)).toMatchObject({ name: 'Frontend', documentation: 'Customer facing' });

    archimate.updateGroup(viewId, groupId, { documentation: null });
    expect(group(archimate, viewId, groupId)).not.toHaveProperty('documentation');

    archimate.updateGroup(viewId, groupId, { documentation: 'Again' });
    archimate.updateGroup(viewId, groupId, { documentation: '' });
    expect(group(archimate, viewId, groupId)).not.toHaveProperty('documentation');
    expect(archimate.toXml()).not.toContain('<documentation');
  });

  it('finds a nested group', () => {
    const { archimate, viewId, groupId } = withGroup();
    const nestedId = archimate.addGroup(viewId, 'Inner', inner, { parentId: groupId })!.id;

    expect(archimate.updateGroup(viewId, nestedId, { name: 'Renamed' })).toBe(true);
    expect(group(archimate, viewId, groupId).children.find(child => child.id === nestedId)!.name).toBe('Renamed');
  });

  it('returns false when the view or the group is not found', () => {
    const { archimate, viewId } = withGroup();

    expect(archimate.updateGroup('missing', 'x', { name: 'A' })).toBe(false);
    expect(archimate.updateGroup(viewId, 'missing', { name: 'A' })).toBe(false);
  });

  it('throws for a child that is not a group, and changes nothing on a bad setting', () => {
    const { archimate, viewId, groupId, objectId } = withGroup();

    expect(() => archimate.updateGroup(viewId, objectId, { name: 'A' })).toThrow(/not a group/);
    const before = archimate.toXml();
    expect(() => archimate.updateGroup(viewId, groupId, { name: 'A', documentation: 3 as unknown as string })).toThrow(TypeError);
    expect(() => archimate.updateGroup(viewId, groupId, { name: 7 as unknown as string, documentation: 'B' })).toThrow(TypeError);
    expect(archimate.toXml()).toBe(before);
  });
});

describe('updateNote', () => {
  function withNote() {
    const { archimate, viewId, groupId } = withGroup();
    const noteId = archimate.addNote(viewId, 'First text', inner)!.id;
    return { archimate, viewId, groupId, noteId };
  }

  function note(archimate: Archimate, viewId: string, noteId: string) {
    return archimate.getView(viewId)!.children.find(child => child.id === noteId)!;
  }

  it('changes the text of a note and round-trips', () => {
    const { archimate, viewId, noteId } = withNote();

    expect(archimate.updateNote(viewId, noteId, { content: 'Second\ntext' })).toBe(true);

    expect(note(archimate, viewId, noteId).content).toBe('Second\ntext');
    const xml = archimate.toXml();
    const loaded = Archimate.fromXml(xml);
    expect(loaded.getView(viewId)!.children.find(child => child.id === noteId)!.content).toBe('Second\ntext');
    expect(loaded.toXml()).toBe(xml);
    expect(loaded.validateModel()).toEqual([]);
  });

  it('removes the text for an empty string, as addNote writes an empty note', () => {
    const { archimate, viewId, noteId } = withNote();

    archimate.updateNote(viewId, noteId, { content: '' });

    expect(note(archimate, viewId, noteId)).not.toHaveProperty('content');
    expect(archimate.toXml()).not.toContain('<content');
  });

  it('leaves the note unchanged when content is left out', () => {
    const { archimate, viewId, noteId } = withNote();
    const before = archimate.toXml();

    expect(archimate.updateNote(viewId, noteId, {})).toBe(true);
    expect(archimate.toXml()).toBe(before);
  });

  it('returns false when the view or the note is not found', () => {
    const { archimate, viewId } = withNote();

    expect(archimate.updateNote('missing', 'x', { content: 'A' })).toBe(false);
    expect(archimate.updateNote(viewId, 'missing', { content: 'A' })).toBe(false);
  });

  it('throws for a group, a legend or a content that is not a string', () => {
    const { archimate, viewId, groupId, noteId } = withNote();
    const legendId = archimate.addLegend(viewId, { x: 500, y: 24, width: 200, height: 200 })!.id;
    const before = archimate.toXml();

    expect(() => archimate.updateNote(viewId, groupId, { content: 'A' })).toThrow(/not a note/);
    expect(() => archimate.updateNote(viewId, legendId, { content: 'A' })).toThrow(/legend/);
    expect(() => archimate.updateNote(viewId, legendId, {})).toThrow(/legend/);
    expect(() => archimate.updateNote(viewId, noteId, { content: 1 as unknown as string })).toThrow(TypeError);
    expect(archimate.toXml()).toBe(before);
  });
});

describe('updateGroup and updateNote settings', () => {
  it('throw a TypeError when the settings are not an object, as JavaScript callers can pass', () => {
    const { archimate, viewId, groupId } = withGroup();
    const noteId = archimate.addNote(viewId, 'Text', inner)!.id;
    const before = archimate.toXml();

    for (const settings of [undefined, null, 'Web', ['Web']]) {
      expect(() => archimate.updateGroup(viewId, groupId, settings as never)).toThrow(/settings must be an object/);
      expect(() => archimate.updateNote(viewId, noteId, settings as never)).toThrow(/settings must be an object/);
    }
    expect(archimate.toXml()).toBe(before);
  });
});
