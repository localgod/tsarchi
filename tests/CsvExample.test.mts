// The CSV example in examples/csv.mts: tsarchi has no CSV support of its own, so this checks that the example reads
// Archi's CSV files and that its export and import agree.
import { describe, it, expect } from 'vite-plus/test';
import { readdir, readFile } from 'fs/promises';
import { Archimate } from '../src/Archimate.mjs';
import { AccessType } from '../src/constants/archi-codes.mjs';
import { exportCsv, importCsv } from '../examples/csv.mjs';
import type { CsvFiles } from '../examples/csv.mjs';
import { loadFile } from './helpers.mjs';

const roundtripDir = new URL('./fixtures/roundtrip/', import.meta.url);
const archiCsvDir = new URL('./fixtures/archi/csv/', import.meta.url);

async function archiCsv(prefix: string): Promise<CsvFiles> {
  const read = (name: string) => readFile(new URL(`${prefix}-${name}.csv`, archiCsvDir), 'utf8');
  return { elements: await read('elements'), relations: await read('relations'), properties: await read('properties') };
}

/** Archi's CSV export turns tabs into spaces, so text with tabs comes back with spaces. */
function withoutTabs<T>(content: T): T {
  return JSON.parse(JSON.stringify(content).replace(/\\t/g, ' ')) as T;
}

/** What the CSV format carries: the model's name, purpose and properties, and every element and relationship. */
function csvContent(model: Archimate) {
  const profileNames = new Map(model.getProfiles().map(profile => [profile.id, `${profile.name}/${profile.conceptType}`]));
  const properties = (list: { key?: string; value?: string }[] | undefined) => (list ?? []).map(p => [p.key ?? '', p.value ?? '']);
  const concepts = [...model.listElements(), ...model.listRelationships()].map(concept => ({
    id: concept.id,
    type: concept.type,
    name: concept.name,
    documentation: concept.documentation ?? '',
    source: concept.source,
    target: concept.target,
    specialization: profileNames.get(concept.profiles?.[0] ?? ''),
    properties: properties(concept.properties),
    accessType: concept.accessType ?? (concept.type === 'AccessRelationship' ? AccessType.Write : undefined),
    directed: concept.directed ?? (concept.type === 'AssociationRelationship' ? false : undefined),
    strength: concept.strength,
    junctionType: concept.junctionType ?? (concept.type === 'Junction' ? 'and' : undefined),
  }));
  return {
    name: model.getName(),
    purpose: model.getPurpose() ?? '',
    properties: properties(model.getProperties()),
    concepts: concepts.sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

function smallModel(): Archimate {
  return Archimate.fromXml(`<?xml version="1.0" encoding="UTF-8"?>
<archimate:model xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:archimate="http://www.archimatetool.com/archimate" name="Shop" id="m1" version="5.0.0">
  <folder name="Business" id="f1" type="business">
    <element xsi:type="archimate:BusinessRole" name="role" id="e3"/>
    <element xsi:type="archimate:BusinessActor" name="Zed" id="e2" profiles="p1"/>
    <element xsi:type="archimate:BusinessActor" name="adam" id="e1">
      <documentation>Two&#xD;&#xA;lines&#x9;tab "quoted"</documentation>
      <property key="k" value="v"/>
    </element>
  </folder>
  <folder name="Application" id="f2" type="application">
    <element xsi:type="archimate:DataObject" name="Data" id="e4"/>
  </folder>
  <folder name="Other" id="f3" type="other">
    <element xsi:type="archimate:Junction" id="j1" type="or"/>
  </folder>
  <folder name="Relations" id="f4" type="relations">
    <element xsi:type="archimate:AssignmentRelationship" id="r1" source="e1" target="e3"/>
    <element xsi:type="archimate:AccessRelationship" id="r2" source="e3" target="e4" accessType="1"/>
    <element xsi:type="archimate:AssociationRelationship" id="r3" source="e2" target="r1" directed="true"/>
  </folder>
  <folder name="Views" id="f5" type="diagrams"/>
  <purpose>Selling</purpose>
  <property key="owner" value="me"/>
  <profile name="Customer" id="p1" conceptType="BusinessActor"/>
</archimate:model>`);
}

const elementsHeader = '"ID","Type","Name","Documentation","Specialization"';
const relationsHeader = '"ID","Type","Name","Documentation","Source","Target","Specialization"';

describe('CSV example: export', () => {
  it('writes the three files in the layout Archi writes', () => {
    const csv = exportCsv(smallModel());

    expect(csv.elements).toBe(
      [
        elementsHeader,
        '"m1","ArchimateModel","Shop","Selling",""',
        '"e1","BusinessActor","adam","Two\r\nlines tab ""quoted""",""',
        '"e2","BusinessActor","Zed","","Customer"',
        '"e3","BusinessRole","role","",""',
        '"e4","DataObject","Data","",""',
        '"j1","Junction","","",""',
      ].join('\r\n')
    );
    expect(csv.relations).toBe(
      [
        relationsHeader,
        '"r2","AccessRelationship","","","e3","e4",""',
        '"r1","AssignmentRelationship","","","e1","e3",""',
        '"r3","AssociationRelationship","","","e2","r1",""',
      ].join('\r\n')
    );
    expect(csv.properties).toBe(
      [
        '"ID","Key","Value"',
        '"m1","owner","me"',
        '"e1","k","v"',
        '"j1","Junction_Type","Or"',
        '"r2","Access_Type","Read"',
        '"r3","Directed","true"',
      ].join('\r\n')
    );
  });

  it('applies the delimiter, newline and byte order mark options', () => {
    const csv = exportCsv(smallModel(), { delimiter: ';', stripNewLines: true, bom: true });

    expect(csv.elements.startsWith('﻿"ID";"Type";"Name";"Documentation";"Specialization"\r\n')).toBe(true);
    expect(csv.elements).toContain('"e1";"BusinessActor";"adam";"Two lines tab ""quoted""";""');
  });
});

describe('CSV example: import', () => {
  it("reads Archi's own CSV files into a new model", async () => {
    const model = new Archimate();
    const report = importCsv(model, await archiCsv('test1'));

    expect(model.getName()).toBe('Test Model');
    // Archi's files keep the line breaks of the text, here CRLF.
    expect(model.getPurpose()).toBe('This is the Purpose of the Model.\r\nIt has a line break and "some" quotes.\r\n');
    expect(model.getProperties()).toEqual([
      { key: 'Property 1', value: 'Hello World "Here"!' },
      { key: 'Property 2', value: 'Again' },
    ]);

    const actor = model.getElement('f00aa5b4')!;
    expect(actor).toMatchObject({
      type: 'BusinessActor',
      name: 'Business Actor',
      documentation: 'This is the Business Actor\r\nDocumentation\r\nHere ""\r\n',
    });
    expect(model.getProfile(actor.profiles![0])).toMatchObject({ name: 'Specialization1', conceptType: 'BusinessActor' });
    // A key may appear more than once, and an empty value is left out.
    expect(actor.properties).toEqual([
      { key: 'Property 1', value: 'A new value' },
      { key: 'Property 2', value: 'Another one "here"' },
      { key: 'Property 3' },
      { key: 'Property 3', value: 'Again' },
    ]);
    expect(model.getRelationship('5854f8a3')).toMatchObject({
      type: 'CompositionRelationship',
      source: 'f00aa5b4',
      target: 'd9fe8c17',
      properties: [{ key: 'This', value: 'values' }],
    });
    expect(model.getRelationship('cdbfc933')).toMatchObject({ type: 'AssignmentRelationship', source: 'f00aa5b4', target: 'f6a18059' });

    // Three elements, two relationships and one specialization
    expect(report.created).toHaveLength(6);
    expect(model.validateModel()).toEqual([]);
  });

  it('accepts semicolons, tabs and a byte order mark', async () => {
    const comma = new Archimate();
    importCsv(comma, await archiCsv('test1'));
    for (const delimiter of [';', '\t'] as const) {
      const model = new Archimate();
      importCsv(model, exportCsv(comma, { delimiter, bom: true }));
      expect(csvContent(model)).toEqual(csvContent(comma));
    }
  });

  it('creates a relationship whose end is a relationship further down the file, and gives blank ids new ones', () => {
    const model = new Archimate();
    importCsv(model, {
      elements: [
        elementsHeader,
        '"a","BusinessActor","A","",""',
        '"b","BusinessRole","B","",""',
        '"c","BusinessActor","C","",""',
        '"","Location","Here","",""',
      ].join('\r\n'),
      relations: [
        relationsHeader,
        '"r2","AssociationRelationship","","","c","r1",""',
        '"r1","AssignmentRelationship","","","a","b",""',
      ].join('\r\n'),
    });

    expect(model.getRelationship('r2')).toMatchObject({ source: 'c', target: 'r1' });
    expect(model.findElementsByName('Here')).toHaveLength(1);
  });

  it('updates names, ends, specializations, typed fields and properties, and reports what changed', () => {
    const model = smallModel();
    const report = importCsv(model, {
      elements: `${elementsHeader}\r\n"e1","BusinessActor","Adam","","Customer"`,
      relations: `${relationsHeader}\r\n"r1","AssignmentRelationship","","","e2","e3",""`,
      properties: '"ID","Key","Value"\r\n"e1","k","w"\r\n"e1","k","second"\r\n"r2","Access_Type","ReadWrite"\r\n"m1","owner","you"',
    });

    expect(report).toEqual({ created: [], updated: ['e1', 'r1', 'r2', 'm1'] });
    const actor = model.getElement('e1')!;
    expect(actor).toMatchObject({ name: 'Adam', profiles: ['p1'] });
    expect(actor.properties).toEqual([
      { key: 'k', value: 'w' },
      { key: 'k', value: 'second' },
    ]);
    expect(actor.documentation).toBeUndefined();
    expect(model.getRelationship('r1')).toMatchObject({ source: 'e2', target: 'e3' });
    expect(model.getRelationship('r2')!.accessType).toBe(AccessType.ReadWrite);
    expect(model.getProperties()).toEqual([{ key: 'owner', value: 'you' }]);
  });

  it('leaves the model as it was when a row is refused', () => {
    const model = smallModel();
    const before = model.toXml();
    const elements = (row: string) => ({ elements: `${elementsHeader}\r\n"e9","Node","New","",""\r\n${row}` });
    const relations = (row: string) => ({ relations: `${relationsHeader}\r\n${row}` });

    expect(() => importCsv(model, elements('"e1","BusinessRole","adam","",""'))).toThrow(
      'cannot change from BusinessActor to BusinessRole'
    );
    expect(() => importCsv(model, elements('"x","NoSuchType","x","",""'))).toThrow('"NoSuchType" is not an element type');
    expect(() => importCsv(model, elements('"x y","Node","x","",""'))).toThrow('Invalid id "x y"');
    expect(() => importCsv(model, relations('"r9","FlowRelationship","","","e1","nope",""'))).toThrow('unknown source or target');
    // Composition is not allowed from a data object to an actor.
    expect(() => importCsv(model, relations('"r9","CompositionRelationship","","","e4","e1",""'))).toThrow();
    expect(() => importCsv(model, { properties: '"ID","Key","Value"\r\n"nope","k","v"' })).toThrow('unknown concept nope');
    expect(() => importCsv(model, { elements: '"ID","Type"\r\n"a","Node"' })).toThrow('does not start with the header');
    expect(model.toXml()).toBe(before);
  });
});

describe('CSV example: export and import', async () => {
  const fixtures = (await readdir(roundtripDir)).filter(file => file.endsWith('.archimate'));

  it.each(fixtures)('%s: importing the export into a new model gives the same concepts and properties', async file => {
    const original = await loadFile(new URL(file, roundtripDir).pathname);
    const model = new Archimate();
    importCsv(model, exportCsv(original));

    expect(csvContent(model)).toEqual(withoutTabs(csvContent(original)));
  });

  it.each(fixtures)('%s: importing the export into the original model changes nothing but tabs', async file => {
    const model = await loadFile(new URL(file, roundtripDir).pathname);
    const original = csvContent(model);
    const hasTabs = JSON.stringify(original).includes('\\t');
    const before = model.toXml();

    const report = importCsv(model, exportCsv(model));
    expect(report.created).toEqual([]);
    expect(report.updated.length > 0).toBe(hasTabs);
    expect(csvContent(model)).toEqual(withoutTabs(original));
    if (!hasTabs) expect(model.toXml()).toBe(before);

    // Once the tabs are gone, a second import changes nothing.
    const after = model.toXml();
    expect(importCsv(model, exportCsv(model))).toEqual({ created: [], updated: [] });
    expect(model.toXml()).toBe(after);
  });
});
