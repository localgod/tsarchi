import { describe, expect, it } from 'vite-plus/test';
import type { Archimate } from '../src/Archimate.mjs';
import { archimateToSchema } from '../src/internal/SchemaAccess.mjs';
import { collectById, parseFile } from './helpers.mjs';

const viewReferences = 'tests/fixtures/roundtrip/view-references.archimate';

describe('deleteView', () => {
  it('should remove references to the deleted view at any depth, with their connections', async () => {
    const archimate = await parseFile(viewReferences);

    expect(archimate.deleteView('id-detail')).toBe(true);

    expect(archimate.validateModel()).toEqual([]);
    const saved = collectById(archimateToSchema(archimate));
    expect(saved.has('id-detail')).toBe(false);
    expect(saved.has('id-ref-overview')).toBe(false);
    expect(saved.has('id-ref-detail')).toBe(false);
    expect(saved.has('id-nested-ref-detail')).toBe(false);
    expect(saved.has('id-ref-to-note')).toBe(false);
    expect(saved.has('id-note-to-ref')).toBe(false);
    expect(saved.get('id-note')).not.toHaveProperty('@_targetConnections');
    expect(saved.get('id-note')).not.toHaveProperty('sourceConnection');
    expect(saved.get('id-portal-object')).not.toHaveProperty('child');
    expect(saved.get('id-ref-other-view')?.['@_model']).toBe('id-other');
  });

  it('should only remove references to the deleted view', async () => {
    const archimate = await parseFile(viewReferences);
    const before = collectById(archimateToSchema(archimate));

    expect(archimate.deleteView('id-missing')).toBe(false);
    expect(archimate.deleteView('id-other')).toBe(true);

    const saved = collectById(archimateToSchema(archimate));
    expect(saved.has('id-ref-other-view')).toBe(false);
    expect(saved.get('id-ref-detail')).toEqual(before.get('id-ref-detail'));
    expect(archimate.validateModel()).toEqual([]);
  });
});

describe('deleteElement and deleteElements on a view', () => {
  it.each([
    ['deleteElement', (archimate: Archimate) => archimate.deleteElement('id-detail')],
    ['deleteElements', (archimate: Archimate) => archimate.deleteElements(['id-detail'])],
  ])('%s should remove what deleteView removes', async (_, remove) => {
    const expected = await parseFile(viewReferences);
    expected.deleteView('id-detail');
    const archimate = await parseFile(viewReferences);

    remove(archimate);

    expect(archimate.validateModel()).toEqual([]);
    expect(archimate.toXml()).toBe(expected.toXml());
    // The index forgets the removed references, so their ids can be used again
    expect(() =>
      archimate.addDiagramObject('id-other', 'id-portal', { x: 0, y: 0, width: 120, height: 55 }, { id: 'id-ref-detail' })
    ).not.toThrow();
  });
});

describe('validateModel', () => {
  it('should report a diagram reference to a missing view', async () => {
    const archimate = await parseFile(viewReferences, xml => xml.replace('model="id-other"', 'model="id-missing"'));

    expect(archimate.validateModel()).toEqual([
      expect.objectContaining({ code: 'diagram-reference-missing-view', id: 'id-ref-other-view' }),
    ]);
  });
});
