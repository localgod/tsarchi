import { describe, it, expect } from 'vite-plus/test';
import { readFile } from 'fs/promises';
import { Archimate } from '../src/Archimate.mjs';
import { ArchimateType } from '../src/constants/archimate-mappings.mjs';

const bounds = { x: 24, y: 24, width: 120, height: 55 };
const fixture = 'tests/fixtures/roundtrip/connection-to-connection.archimate';

/**
 * Archi won't open a model with a view connection whose source or target shows a concept other than the relationship's
 * source or target.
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

/** A relationship whose source or target is a relationship is drawn as a connection that starts or ends on a connection. */
describe('addConnection with a connection as source or target', () => {
  async function fixtureWithoutConnections() {
    const archimate = Archimate.fromXml(await readFile(fixture, 'utf8'));
    // Removing the assignment's connection removes the two connections attached to it.
    expect(archimate.removeConnection('id-c2c-view', 'id-assignment-connection')).toHaveLength(3);
    return archimate;
  }

  it("draws the fixture's connections as Archi writes them", async () => {
    const archimate = await fixtureWithoutConnections();

    archimate.addConnection('id-c2c-view', 'id-clerk-object', 'id-cashier-object', 'id-assignment', { id: 'id-assignment-connection' });
    const fromConnection = archimate.addConnection(
      'id-c2c-view',
      'id-assignment-connection',
      'id-contract-object',
      'id-assignment-association',
      {
        id: 'id-assignment-association-connection',
      }
    );
    const toConnection = archimate.addConnection(
      'id-c2c-view',
      'id-contract-object',
      'id-assignment-connection',
      'id-contract-association',
      {
        id: 'id-contract-connection',
      }
    );

    expect(fromConnection).toMatchObject({ source: 'id-assignment-connection', target: 'id-contract-object' });
    expect(toConnection).toMatchObject({ source: 'id-contract-object', target: 'id-assignment-connection' });
    // The same file, but for the bendpoint the API does not set.
    const expected = (await readFile(fixture, 'utf8')).replace(/\n *<bendpoint [^>]*\/>/, '');
    expect(archimate.toXml()).toBe(Archimate.fromXml(expected).toXml());
    expect(archimate.validateModel()).toEqual([]);
  });

  it('round-trips, and removing the connection an end is on removes the connection', async () => {
    const archimate = await fixtureWithoutConnections();
    archimate.addConnection('id-c2c-view', 'id-clerk-object', 'id-cashier-object', 'id-assignment', { id: 'assignment' });
    archimate.addConnection('id-c2c-view', 'id-contract-object', 'assignment', 'id-contract-association', { id: 'to-assignment' });

    const reloaded = Archimate.fromXml(archimate.toXml());
    expect(reloaded.toXml()).toBe(archimate.toXml());
    expect(reloaded.validateModel()).toEqual([]);

    expect(reloaded.removeConnection('id-c2c-view', 'assignment').sort()).toEqual(['assignment', 'to-assignment']);
    expect(reloaded.toXml()).not.toContain('targetConnections');
    expect(reloaded.validateModel()).toEqual([]);
  });

  it('takes a plain connection between a group and a connection', async () => {
    const archimate = await fixtureWithoutConnections();
    archimate.addConnection('id-c2c-view', 'id-clerk-object', 'id-cashier-object', 'id-assignment', { id: 'assignment' });
    const group = archimate.addGroup('id-c2c-view', 'Group', { ...bounds, y: 300 })!.id;

    expect(archimate.addConnection('id-c2c-view', group, 'assignment')).toMatchObject({ source: group, target: 'assignment' });
    expect(archimate.addConnection('id-c2c-view', 'assignment', group)).toMatchObject({ source: 'assignment', target: group });
    expect(archimate.validateModel()).toEqual([]);
  });

  it('refuses a connection end that shows another relationship, and a connection between two connections', async () => {
    const archimate = await fixtureWithoutConnections();
    archimate.addConnection('id-c2c-view', 'id-clerk-object', 'id-cashier-object', 'id-assignment', { id: 'assignment' });
    archimate.addConnection('id-c2c-view', 'id-clerk-object', 'id-cashier-object', undefined, { id: 'plain' });
    const before = archimate.toXml();

    // A plain connection shows no relationship.
    expect(() => archimate.addConnection('id-c2c-view', 'id-contract-object', 'plain', 'id-contract-association')).toThrow(
      'Target object plain does not show the target id-assignment of relationship id-contract-association'
    );
    expect(() => archimate.addConnection('id-c2c-view', 'assignment', 'id-contract-object', 'id-contract-association')).toThrow(
      'Source object assignment does not show the source id-contract'
    );
    // Archi does not draw a connection from a connection to a connection on an ArchiMate view, with or without a relationship.
    expect(() => archimate.addConnection('id-c2c-view', 'plain', 'assignment')).toThrow(
      'A connection cannot go from connection plain to connection assignment on an ArchiMate view'
    );
    expect(() => archimate.addConnection('id-c2c-view', 'id-clerk-object', 'nope')).toThrow(
      'Source or target diagram object or connection not found in view'
    );
    expect(archimate.toXml()).toBe(before);
  });
});
