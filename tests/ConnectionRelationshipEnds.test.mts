import { describe, it, expect } from 'vite-plus/test';
import { readFile } from 'fs/promises';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };
const fixture = 'tests/fixtures/roundtrip/connection-to-connection.archimate';

/**
 * Archi's model checker (`checkDiagramModelArchimateConnection` in ModelChecker.java) rejects a view connection whose
 * source or target shows a concept other than the relationship's source or target.
 */
describe('a view connection shows a relationship between the concepts at its ends', () => {
  function model() {
    const archimate = new Archimate();
    archimate.upsertElement({ id: 'actor', name: 'Actor', type: ArchimateType.BusinessActor });
    archimate.upsertElement({ id: 'role', name: 'Role', type: ArchimateType.BusinessRole });
    archimate.upsertElement({ id: 'other', name: 'Other role', type: ArchimateType.BusinessRole });
    archimate.upsertRelationship({ id: 'assigned', type: ArchimateType.AssignmentRelationship, source: 'actor', target: 'role' });
    const viewId = archimate.createView('View').id;
    const actor = archimate.addDiagramObject(viewId, 'actor', bounds)!.id;
    const role = archimate.addDiagramObject(viewId, 'role', { ...bounds, x: 200 })!.id;
    const other = archimate.addDiagramObject(viewId, 'other', { ...bounds, x: 400 })!.id;
    const group = archimate.addGroup(viewId, 'Group', { ...bounds, y: 200 })!.id;
    return { archimate, viewId, actor, role, other, group };
  }

  it('addConnection accepts objects that show the relationship ends', () => {
    const { archimate, viewId, actor, role } = model();

    expect(archimate.addConnection(viewId, actor, role, 'assigned')).toMatchObject({ archimateRelationship: 'assigned' });
    expect(archimate.validateModel()).toEqual([]);
  });

  it('addConnection rejects a source or target that shows another concept, or none, and leaves the view unchanged', () => {
    const { archimate, viewId, actor, role, other, group } = model();
    const before = archimate.getView(viewId);

    expect(() => archimate.addConnection(viewId, actor, other, 'assigned')).toThrow(
      `Target object ${other} does not show the target role of relationship assigned`
    );
    expect(() => archimate.addConnection(viewId, role, actor, 'assigned')).toThrow(
      `Source object ${role} does not show the source actor of relationship assigned`
    );
    expect(() => archimate.addConnection(viewId, group, role, 'assigned')).toThrow(`Source object ${group} does not show`);
    expect(archimate.getView(viewId)).toEqual(before);
  });

  it('a plain connection is not checked', () => {
    const { archimate, viewId, actor, other } = model();

    expect(archimate.addConnection(viewId, actor, other)).not.toBeNull();
    expect(archimate.validateModel()).toEqual([]);
  });

  it('validateModel accepts connections that end on connections showing the relationship ends', async () => {
    const archimate = Archimate.fromXml(await readFile(fixture, 'utf8'));

    expect(archimate.validateModel()).toEqual([]);
  });

  it('validateModel reports a loaded connection whose diagram object end shows another element', async () => {
    // The assignment from Clerk to Cashier drawn to the Contract object instead.
    const xml = (await readFile(fixture, 'utf8')).replace(
      'source="id-clerk-object" target="id-cashier-object"',
      'source="id-clerk-object" target="id-contract-object"'
    );

    const issues = Archimate.fromXml(xml).validateModel();

    expect(issues).toEqual([
      {
        code: 'view-connection-relationship-mismatch',
        severity: 'error',
        message:
          'View connection "id-assignment-connection" shows relationship "id-assignment", but its target "id-contract-object" shows "id-contract" instead of the relationship\'s target "id-cashier".',
        path: 'folder.diagrams.elements[0].children[0]',
        id: 'id-assignment-connection',
      },
    ]);
    expect(() => Archimate.fromXml(xml).assertValidModel()).toThrow('Archimate model validation failed');
  });

  it('validateModel reports a loaded connection whose connection end shows another relationship', async () => {
    // The association to the assignment is drawn from the Contract object, but swapped for the one from the assignment.
    const xml = (await readFile(fixture, 'utf8')).replace(
      'target="id-assignment-connection" archimateRelationship="id-contract-association"',
      'target="id-assignment-connection" archimateRelationship="id-assignment-association"'
    );

    const issues = Archimate.fromXml(xml).validateModel();

    expect(issues.map(issue => [issue.code, issue.id, issue.message])).toEqual([
      [
        'view-connection-relationship-mismatch',
        'id-contract-connection',
        'View connection "id-contract-connection" shows relationship "id-assignment-association", but its source "id-contract-object" shows "id-contract" instead of the relationship\'s source "id-assignment".',
      ],
      [
        'view-connection-relationship-mismatch',
        'id-contract-connection',
        'View connection "id-contract-connection" shows relationship "id-assignment-association", but its target "id-assignment-connection" shows "id-assignment" instead of the relationship\'s target "id-contract".',
      ],
    ]);
  });

  it('validateModel does not check an end that shows no concept, as Archi does not', async () => {
    const xml = (await readFile(fixture, 'utf8')).replace(
      '</element>\n  </folder>\n</archimate:model>',
      `  <child xsi:type="archimate:Note" id="id-note"><bounds x="0" y="300" width="100" height="50"/>
        <sourceConnection xsi:type="archimate:Connection" id="id-note-connection" source="id-note" target="id-cashier-object" archimateRelationship="id-assignment"/>
      </child>
    </element>\n  </folder>\n</archimate:model>`
    );

    expect(
      Archimate.fromXml(xml)
        .validateModel()
        .map(issue => issue.code)
    ).toEqual([]);
  });
});
