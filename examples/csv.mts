/**
 * Export a model to the three CSV files Archi writes (elements, relations, properties) and import them back, using the
 * `csv` package for reading and writing CSV. tsarchi itself has no CSV support: the format, and the rules for merging
 * rows into a model, belong to the application. This file follows Archi's layout, so its output opens in Archi's CSV
 * import and Archi's CSV export can be read here; the merge rules in `importCsv` are this example's choices, close to
 * what Archi does, and can be changed freely.
 */
import { parse, stringify } from 'csv/sync';
import type { Archimate } from '../src/Archimate.mjs';
import { AccessType } from '../src/constants/archi-codes.mjs';
import { elementTypeToFolderKey, isArchimateModelType } from '../src/constants/archimate-mappings.mjs';
import type { ArchimateModelType, ArchimateRelationshipType } from '../src/constants/archimate-mappings.mjs';
import type { Element } from '../src/interfaces/Element.mjs';
import type { FolderKey } from '../src/interfaces/Model.mjs';
import type { Profile } from '../src/interfaces/Profile.mjs';
import type { Property } from '../src/interfaces/Property.mjs';
import type { Relationship } from '../src/interfaces/Relationship.mjs';

export const ELEMENTS_HEADER = ['ID', 'Type', 'Name', 'Documentation', 'Specialization'];
export const RELATIONS_HEADER = ['ID', 'Type', 'Name', 'Documentation', 'Source', 'Target', 'Specialization'];
export const PROPERTIES_HEADER = ['ID', 'Key', 'Value'];

/** The type Archi writes in the elements file for the row that holds the model's name and purpose. */
const MODEL_TYPE = 'ArchimateModel';

/**
 * Property keys Archi uses in the properties file for fields that are not properties in the model. Access types are
 * written by name, in the order of their codes (Write 0, Read 1, Access 2, ReadWrite 3).
 */
const INFLUENCE_STRENGTH = 'Influence_Strength';
const ACCESS_TYPE = 'Access_Type';
const ACCESS_TYPES = ['Write', 'Read', 'Access', 'ReadWrite'];
const DIRECTED = 'Directed';
const JUNCTION_TYPE = 'Junction_Type';

/** The folders Archi writes elements from, in its order. */
const ELEMENT_FOLDERS: FolderKey[] = [
  'strategy',
  'business',
  'application',
  'technology',
  'motivation',
  'implementation_migration',
  'other',
];

export interface CsvFiles {
  elements: string;
  relations: string;
  properties: string;
}

export interface CsvExportOptions {
  /** Comma (the default), semicolon or tab, the delimiters Archi offers. */
  delimiter?: ',' | ';' | '\t';
  /** Replace line breaks in text with a space, as Archi's "strip newlines" option does. */
  stripNewLines?: boolean;
  /** Start each file with a UTF-8 byte order mark, as Archi's "UTF-8 BOM" encoding does. */
  bom?: boolean;
}

/**
 * Writes the model as Archi's three CSV files: every field quoted, rows separated by CRLF, the model's own row first in
 * the elements file, elements and relationships sorted by type and then name, and the typed relationship and junction
 * fields as extra rows in the properties file. Views are not part of the format. Archi's "Excel compatible" option is
 * left out.
 *
 * Values are written as they are, as Archi writes them. A spreadsheet that opens the file reads a value starting with
 * `=`, `+`, `-` or `@` as a formula, so if the files can come from untrusted models and are opened in a spreadsheet,
 * prefix such values (for example with `'`) here. Archi would then import the prefix as part of the value.
 */
export function exportCsv(model: Archimate, options: CsvExportOptions = {}): CsvFiles {
  const text = (value: string | undefined) => {
    // Archi always turns tabs into spaces, and line breaks too when asked to.
    const noTabs = (value ?? '').replace(/\t/g, ' ');
    return options.stripNewLines ? noTabs.replace(/\r\n|\r|\n/g, ' ') : noTabs;
  };
  const write = (header: string[], rows: string[][]) =>
    (options.bom ? '﻿' : '') +
    stringify([header, ...rows.map(row => row.map(text))], {
      delimiter: options.delimiter ?? ',',
      quoted: true,
      quoted_empty: true,
      record_delimiter: '\r\n',
    })
      // Archi does not end the last row with a line break.
      .replace(/\r\n$/, '');

  const profileNames = new Map(model.getProfiles().map(profile => [profile.id, profile.name]));
  // Archi names the first specialization of a concept, its primary one.
  const specialization = (concept: Element) => profileNames.get(concept.profiles?.[0] ?? '') ?? '';

  // Elements of a type tsarchi does not know (kept from the file) are left out, as they have no folder to come from.
  const elements = model.listElements().filter(element => ELEMENT_FOLDERS.includes(elementTypeToFolderKey.get(element.type)!));
  const relationships = model.listRelationships();

  const elementRows = [[model.getId(), MODEL_TYPE, model.getName(), model.getPurpose() ?? '', '']];
  for (const folder of ELEMENT_FOLDERS) {
    for (const element of sortByTypeAndName(elements.filter(element => elementTypeToFolderKey.get(element.type) === folder))) {
      elementRows.push([element.id, element.type, element.name, element.documentation ?? '', specialization(element)]);
    }
  }

  const relationRows = sortByTypeAndName(relationships).map(relationship => [
    relationship.id,
    relationship.type,
    relationship.name,
    relationship.documentation ?? '',
    relationship.source,
    relationship.target,
    specialization(relationship),
  ]);

  const propertyRows = model.getProperties().map(property => [model.getId(), property.key ?? '', property.value ?? '']);
  for (const concept of [...elements, ...relationships]) {
    for (const property of concept.properties ?? []) propertyRows.push([concept.id, property.key ?? '', property.value ?? '']);
    const typed = typedFieldRow(concept);
    if (typed) propertyRows.push([concept.id, ...typed]);
  }

  return {
    elements: write(ELEMENTS_HEADER, elementRows),
    relations: write(RELATIONS_HEADER, relationRows),
    properties: write(PROPERTIES_HEADER, propertyRows),
  };
}

/** Sorts as Archi does in its CSV export: by type, then by name, both ignoring case. */
function sortByTypeAndName<T extends Element>(concepts: T[]): T[] {
  const key = (concept: Element) => [concept.type.toLowerCase(), concept.name.toLowerCase().trim()];
  return [...concepts].sort((a, b) => {
    const [typeA, nameA] = key(a);
    const [typeB, nameB] = key(b);
    if (typeA !== typeB) return typeA < typeB ? -1 : 1;
    return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
  });
}

/** The extra properties-file row Archi writes for a typed field, as [key, value], or null. */
function typedFieldRow(concept: Element): [string, string] | null {
  switch (concept.type) {
    case 'InfluenceRelationship':
      return concept.strength ? [INFLUENCE_STRENGTH, concept.strength] : null;
    case 'AccessRelationship':
      return [ACCESS_TYPE, ACCESS_TYPES[concept.accessType ?? AccessType.Write]];
    case 'AssociationRelationship':
      return [DIRECTED, concept.directed ? 'true' : 'false'];
    case 'Junction':
      return [JUNCTION_TYPE, concept.junctionType === 'or' ? 'Or' : 'And'];
    default:
      return null;
  }
}

export interface CsvImportReport {
  /** Ids of the elements, relationships and specializations the import added. */
  created: string[];
  /** Ids of the model, elements and relationships whose name, documentation, ends, specialization, typed fields or properties changed. */
  updated: string[];
}

/**
 * Merges Archi CSV files into a model. Any of the three files may be left out. The rules:
 *
 * - A row whose id is an element or relationship in the model updates it; any other row creates one. A blank id gets a
 *   new one. Nothing is deleted.
 * - The model's row (type `ArchimateModel`) sets the model's name and purpose; its id stands for the model in the
 *   properties file.
 * - The type of an existing concept cannot change, and an unknown type is an error.
 * - A relationship's source and target may be concepts in the model or rows of the same import, relationships
 *   included. Changed ends are applied; tsarchi refuses relationships Archi's rules do not allow.
 * - A specialization is found by name and concept type, and created when missing. It becomes the concept's first
 *   (primary) specialization. A blank specialization leaves the concept's specializations as they are.
 * - Property rows with the keys Archi uses for typed fields (`Influence_Strength`, `Access_Type`, `Directed`,
 *   `Junction_Type`) set those fields on concepts of the matching type. Other rows are matched to the concept's
 *   properties by key and position: the second row with a key updates the second property with that key, and rows
 *   beyond the existing ones are added. Properties without a row are kept.
 *
 * On any error the model is left as it was.
 */
export function importCsv(model: Archimate, files: Partial<CsvFiles>): CsvImportReport {
  const before = model.snapshot();
  try {
    return new CsvImport(model).run(files);
  } catch (error) {
    model.restore(before);
    throw error;
  }
}

class CsvImport {
  private readonly report: CsvImportReport = { created: [], updated: [] };
  /** Ids that stand for the model itself: its own, and the id of a model row. */
  private readonly modelIds: Set<string>;
  private profiles: Profile[];

  constructor(private readonly model: Archimate) {
    this.modelIds = new Set([model.getId()]);
    this.profiles = model.getProfiles();
  }

  run(files: Partial<CsvFiles>): CsvImportReport {
    if (files.elements !== undefined) this.importElements(readRows(files.elements, ELEMENTS_HEADER, 'elements'));
    if (files.relations !== undefined) this.importRelations(readRows(files.relations, RELATIONS_HEADER, 'relations'));
    if (files.properties !== undefined) this.importProperties(readRows(files.properties, PROPERTIES_HEADER, 'properties', false));
    return this.report;
  }

  private importElements(rows: string[][]): void {
    for (const [rowId, type, name, documentation, specialization] of rows) {
      if (type === MODEL_TYPE) {
        this.updateModel(rowId, name, documentation);
        continue;
      }
      const folder = isArchimateModelType(type) ? elementTypeToFolderKey.get(type) : undefined;
      if (!folder || folder === 'relations' || folder === 'diagrams') throw new Error(`"${type}" is not an element type (row ${rowId}).`);
      this.upsertConcept(
        { id: this.id(rowId), type: type as ArchimateModelType, name, documentation: documentation || undefined },
        specialization
      );
    }
  }

  private updateModel(rowId: string, name: string, purpose: string): void {
    if (rowId) this.modelIds.add(checkId(rowId));
    if (this.model.getName() === name && (this.model.getPurpose() ?? '') === purpose) return;
    this.model.setName(name);
    this.model.setPurpose(purpose || undefined);
    this.markUpdated(this.model.getId());
  }

  private importRelations(rows: string[][]): void {
    const pending = rows.map(([rowId, type, name, documentation, source, target, specialization]) => {
      if (!(isArchimateModelType(type) && elementTypeToFolderKey.get(type) === 'relations')) {
        throw new Error(`"${type}" is not a relationship type (row ${rowId}).`);
      }
      const relationship: Relationship = {
        id: this.id(rowId),
        type: type as ArchimateRelationshipType,
        name,
        documentation: documentation || undefined,
        source,
        target,
      };
      return { relationship, specialization };
    });
    // A relationship may connect relationships created further down, so each pass adds those whose ends exist.
    while (pending.length > 0) {
      const ready = pending.filter(({ relationship }) => this.isConcept(relationship.source) && this.isConcept(relationship.target));
      if (ready.length === 0) {
        const { id, source, target } = pending[0].relationship;
        throw new Error(`Relationship ${id} refers to an unknown source or target (${source}, ${target}).`);
      }
      for (const entry of ready) {
        this.upsertConcept(entry.relationship, entry.specialization);
        pending.splice(pending.indexOf(entry), 1);
      }
    }
  }

  private importProperties(rows: string[][]): void {
    const rowsById = new Map<string, string[][]>();
    for (const row of rows) {
      const id = checkId(row[0]);
      rowsById.set(id, [...(rowsById.get(id) ?? []), row]);
    }
    for (const [id, idRows] of rowsById) {
      if (this.modelIds.has(id)) {
        const properties = mergeProperties(this.model.getProperties(), idRows);
        if (properties) {
          this.model.setProperties(properties);
          this.markUpdated(this.model.getId());
        }
        continue;
      }
      const concept = this.concept(id);
      if (!concept) throw new Error(`Properties refer to an unknown concept ${id}.`);
      const patch: Partial<Element> = {};
      const plainRows = idRows.filter(([, key, value]) => !applyTypedField(concept, key, value, patch));
      const properties = mergeProperties(concept.properties ?? [], plainRows);
      if (properties) patch.properties = properties;
      if (Object.keys(patch).length > 0) {
        this.model.updateElement(id, patch);
        this.markUpdated(id);
      }
    }
  }

  /** Adds a concept, or applies to the existing one the fields that differ from it. */
  private upsertConcept(row: Element, specialization: string): void {
    const existing = this.concept(row.id);
    if (existing && existing.type !== row.type) {
      throw new Error(`The type of ${row.id} cannot change from ${existing.type} to ${row.type}.`);
    }
    if (!existing && this.model.hasId(row.id))
      throw new Error(`${row.id} is already used by something that is not an element or relationship.`);

    const profiles = this.withSpecialization(existing?.profiles, row.type, specialization);
    if (!existing) {
      const concept = { ...row, ...(profiles ? { profiles } : {}) };
      if (row.type.endsWith('Relationship')) this.model.upsertRelationship(concept as Relationship);
      else this.model.upsertElement(concept);
      this.report.created.push(row.id);
      return;
    }
    const patch: Partial<Element> = {};
    for (const field of ['name', 'documentation', 'source', 'target'] as const) {
      if (row[field] !== existing[field]) patch[field] = row[field];
    }
    if (profiles && profiles.join(' ') !== (existing.profiles ?? []).join(' ')) patch.profiles = profiles;
    if (Object.keys(patch).length > 0) {
      this.model.updateElement(row.id, patch);
      this.markUpdated(row.id);
    }
  }

  /** The concept's specializations with the named one first, created if the model has none of that name and type. */
  private withSpecialization(current: string[] | undefined, conceptType: string, name: string): string[] | undefined {
    if (!name) return current;
    let profile = this.profiles.find(profile => profile.name === name && profile.conceptType === conceptType);
    if (!profile) {
      profile = { id: this.model.generateUniqueId(), name, conceptType };
      this.profiles = [...this.profiles, profile];
      this.model.setProfiles(this.profiles);
      this.report.created.push(profile.id);
    }
    const id = profile.id;
    return [id, ...(current ?? []).filter(other => other !== id)];
  }

  /** A row's id, or a new one when it is blank. */
  private id(rowId: string): string {
    return rowId ? checkId(rowId) : this.model.generateUniqueId();
  }

  private concept(id: string): Element | null {
    const element = this.model.getElement(id);
    return element && !isArchimateViewElement(element) ? element : null;
  }

  private isConcept(id: string): boolean {
    return this.concept(id) !== null;
  }

  private markUpdated(id: string): void {
    if (!this.report.updated.includes(id) && !this.report.created.includes(id)) this.report.updated.push(id);
  }
}

function isArchimateViewElement(element: Element): boolean {
  return elementTypeToFolderKey.get(element.type as ArchimateModelType) === 'diagrams';
}

/** Ids Archi accepts in CSV files. */
function checkId(id: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(id)) throw new Error(`Invalid id "${id}": use letters, digits, ".", "_" and "-".`);
  return id;
}

/**
 * Parses a CSV file in any of the delimiters Archi writes, with or without a byte order mark, and returns its rows
 * without the header. The header is required unless `headerRequired` is false, as Archi requires it for elements and
 * relations but not for properties.
 */
function readRows(text: string, header: string[], file: string, headerRequired = true): string[][] {
  const body = text.replace(/^﻿/, '');
  // The delimiter is the character after the first field of the header ("ID" or ID).
  const delimiter = /^(?:"ID"|ID)([,;\t])/i.exec(body)?.[1] ?? ',';
  const rows: string[][] = parse(body, { delimiter, relax_column_count: true });
  const hasHeader =
    rows.length > 0 && rows[0].length === header.length && rows[0].every((field, i) => field.toLowerCase() === header[i].toLowerCase());
  if (!hasHeader && headerRequired) throw new Error(`The ${file} file does not start with the header ${header.join(',')}.`);
  const records = hasHeader ? rows.slice(1) : rows;
  const wrong = records.find(row => row.length !== header.length);
  if (wrong) throw new Error(`A row of the ${file} file has ${wrong.length} fields instead of ${header.length}: ${wrong.join(',')}`);
  return records;
}

/**
 * Applies a property row with one of the keys Archi uses for typed fields to `patch`, when the concept has that field.
 * Returns false for any other row, which is then an ordinary property.
 */
function applyTypedField(concept: Element, key: string, value: string, patch: Partial<Element>): boolean {
  if (key === INFLUENCE_STRENGTH && concept.type === 'InfluenceRelationship') {
    if ((concept.strength ?? '') !== value) patch.strength = value || undefined;
    return true;
  }
  if (key === ACCESS_TYPE && concept.type === 'AccessRelationship') {
    const code = ACCESS_TYPES.indexOf(value);
    if (code < 0) throw new Error(`Unknown ${ACCESS_TYPE} "${value}" for ${concept.id}; expected one of ${ACCESS_TYPES.join(', ')}.`);
    // Write is the default, which the model leaves out.
    if ((concept.accessType ?? AccessType.Write) !== code) patch.accessType = code === AccessType.Write ? undefined : code;
    return true;
  }
  if (key === DIRECTED && concept.type === 'AssociationRelationship') {
    const directed = value.toLowerCase() === 'true';
    if ((concept.directed ?? false) !== directed) patch.directed = directed || undefined;
    return true;
  }
  if (key === JUNCTION_TYPE && concept.type === 'Junction') {
    // Any value but And is an OR junction, as in Archi.
    const junctionType = value === 'And' ? undefined : 'or';
    if (concept.junctionType !== junctionType) patch.junctionType = junctionType;
    return true;
  }
  return false;
}

/**
 * Matches property rows to existing properties by key and position, updates the values that differ and adds the rest.
 * Returns the new list, or null when nothing changed.
 */
function mergeProperties(existing: readonly Property[], rows: string[][]): Property[] | null {
  const properties = existing.map(property => ({ ...property }));
  const seen = new Map<string, number>();
  let changed = false;
  for (const [, key, value] of rows) {
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    const match = properties.filter(property => (property.key ?? '') === key)[occurrence];
    if (match) {
      if ((match.value ?? '') === value) continue;
      if (value) match.value = value;
      else delete match.value;
    } else {
      // An empty key or value is left out, as Archi leaves it out of the file.
      properties.push({ ...(key ? { key } : {}), ...(value ? { value } : {}) });
    }
    changed = true;
  }
  return changed ? properties : null;
}
