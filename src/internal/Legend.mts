import type { LegendOptions } from '../interfaces/LegendOptions.mjs';
import { LegendColorScheme, LegendSort } from '../constants/archi-codes.mjs';
import { assertCode } from './Codes.mjs';

/** The note feature that makes a note a legend. */
export const legendFeature = 'legend';

/** The default size of a legend in Archi. */
export const legendDefaultSize = { width: 210, height: 320 } as const;

/** Archi's settings for a new legend. */
export const legendDefaults: Readonly<LegendOptions> = Object.freeze({
  elements: true,
  relations: true,
  specializedElements: true,
  specializedRelations: true,
  rowsPerColumn: 15,
  widthOffset: 0,
  colorScheme: LegendColorScheme.Core,
  sort: LegendSort.Category,
});

/** The bit of each flag in the `display` value. */
const displayBits = [
  ['elements', 1],
  ['relations', 2],
  ['specializedElements', 4],
  ['specializedRelations', 8],
] as const;

const ranges = {
  rowsPerColumn: [1, 100],
  widthOffset: [-200, 200],
} as const;

const codes = { colorScheme: LegendColorScheme, sort: LegendSort } as const;

const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(Math.max(value, min), max);

/** The integer after `key=` in the feature value, or `fallback` when there is none or it does not fit in 32 bits. */
function readInteger(value: string, key: string, fallback: number): number {
  const match = new RegExp(`${key}=\\s*(-?\\d+)\\s*`).exec(value);
  if (!match) return fallback;
  const number = Number(match[1]);
  return number >= -(2 ** 31) && number < 2 ** 31 ? number : fallback;
}

/**
 * Reads the `legend` feature as Archi does: a setting that is missing or not a number takes its default, and one out of
 * range is brought within it.
 */
export function readLegendOptions(value: string): LegendOptions {
  const display = readInteger(value, 'display', 15);
  return {
    elements: (display & 1) !== 0,
    relations: (display & 2) !== 0,
    specializedElements: (display & 4) !== 0,
    specializedRelations: (display & 8) !== 0,
    rowsPerColumn: clamp(readInteger(value, 'rows', legendDefaults.rowsPerColumn), ranges.rowsPerColumn),
    widthOffset: clamp(readInteger(value, 'offset', legendDefaults.widthOffset), ranges.widthOffset),
    colorScheme: clamp(readInteger(value, 'color', legendDefaults.colorScheme), [0, 2]),
    sort: clamp(readInteger(value, 'sort', legendDefaults.sort), [0, 1]),
  };
}

/** Writes the `legend` feature as Archi does, with every setting. */
export function writeLegendOptions(options: LegendOptions): string {
  const display = displayBits.reduce((bits, [name, bit]) => (options[name] ? bits | bit : bits), 0);
  return `display=${display},rows=${options.rowsPerColumn},offset=${options.widthOffset},color=${options.colorScheme},sort=${options.sort}`;
}

/** Throws when a setting is unknown or invalid. */
export function checkLegendOptions(options: Partial<LegendOptions>): void {
  for (const [name, value] of Object.entries(options)) {
    if (value === undefined) continue;
    if (displayBits.some(([flag]) => flag === name)) {
      if (typeof value !== 'boolean') throw new Error(`Invalid legend ${name} ${JSON.stringify(value)}; expected true or false.`);
    } else if (name === 'rowsPerColumn' || name === 'widthOffset') {
      const [min, max] = ranges[name];
      if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
        throw new Error(`Invalid legend ${name} ${JSON.stringify(value)}; expected a whole number from ${min} to ${max}.`);
      }
    } else if (name === 'colorScheme' || name === 'sort') {
      assertCode(`legend ${name}`, value, codes[name]);
    } else {
      throw new Error(`Unknown legend setting ${JSON.stringify(name)}.`);
    }
  }
}

/** The settings with the ones given replaced, leaving out undefined values. */
export function mergeLegendOptions(base: LegendOptions, options: Partial<LegendOptions>): LegendOptions {
  const defined = Object.entries(options).filter(([, value]) => value !== undefined);
  return { ...base, ...Object.fromEntries(defined) };
}
