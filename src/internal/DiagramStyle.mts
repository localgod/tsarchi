import type { Child } from '../interfaces/Child.mjs';
import type { ConnectionStyle, DiagramObjectStyle } from '../interfaces/DiagramStyle.mjs';
import type { SourceConnection } from '../interfaces/SourceConnection.mjs';
import type { ViewBendpoint } from '../interfaces/View.mjs';
import {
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
} from '../constants/archi-codes.mjs';
import { assertCode } from './Codes.mjs';
import { type AttributeSpec, childFeatures, connectionFeatures, writeFeatures } from './DiagramAttributeMapper.mjs';

type StyleValue = string | number | boolean;

/** How one appearance setting is checked and stored. */
interface Setting {
  /** Archi's default: setting this value removes the attribute or feature, as Archi leaves defaults out of the file. */
  readonly default?: StyleValue;
  /** Throws when the value is not one Archi writes for this setting on a shape of this type. */
  readonly check: (name: string, value: unknown, type: string) => void;
  /** The types Archi offers the setting on; every type when left out. */
  readonly types?: ReadonlySet<string>;
  /** Whether the setting applies to this particular object, when its type alone does not tell. */
  readonly appliesTo?: (target: { archimateRelationship?: string }) => boolean;
  /** Text after "is a <type>; " when the setting is refused, instead of naming the types. */
  readonly refusal?: string;
  /** The value to store for a checked value, or undefined to remove the setting; the value itself when left out. */
  readonly store?: (value: unknown) => unknown;
}

const describe = (value: unknown) => JSON.stringify(value);

const colour = (name: string, value: unknown) => {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new Error(`Invalid ${name} ${describe(value)}; expected a colour such as "#ff0000".`);
  }
};

const text = (name: string, value: unknown) => {
  if (typeof value !== 'string' || value === '') throw new Error(`Invalid ${name} ${describe(value)}; expected a non-empty string.`);
};

const anyText = (name: string, value: unknown) => {
  if (typeof value !== 'string') throw new Error(`Invalid ${name} ${describe(value)}; expected a string.`);
};

const flag = (name: string, value: unknown) => {
  if (typeof value !== 'boolean') throw new Error(`Invalid ${name} ${describe(value)}; expected true or false.`);
};

const byte = (name: string, value: unknown) => {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 255) {
    throw new Error(`Invalid ${name} ${describe(value)}; expected a whole number from 0 to 255.`);
  }
};

const bendpointKeys = ['startX', 'startY', 'endX', 'endY'] as const;

const bendpoints = (name: string, value: unknown) => {
  const expected = `expected an array of { startX, startY, endX, endY } with whole numbers`;
  if (!Array.isArray(value)) throw new Error(`Invalid ${name} ${describe(value)}; ${expected}.`);
  value.forEach((point: unknown, i) => {
    const valid =
      typeof point === 'object' &&
      point !== null &&
      Object.keys(point).every(key => (bendpointKeys as readonly string[]).includes(key)) &&
      bendpointKeys.every(key => Number.isSafeInteger((point as Record<string, unknown>)[key]));
    if (!valid) throw new Error(`Invalid ${name}[${i}] ${describe(point)}; ${expected}.`);
  });
};

/** A copy of the bendpoints, so later changes to the caller's array do not reach the model; none removes them. */
const copyBendpoints = (value: unknown) => {
  const list = value as ViewBendpoint[];
  return list.length > 0 ? list.map(({ startX, startY, endX, endY }) => ({ startX, startY, endX, endY })) : undefined;
};

const code =
  (codes: Readonly<Record<string, string | number>>) =>
  (name: string, value: unknown): void =>
    assertCode(name, value, codes);

/** Shapes that Archi lets show an image and set a text position. */
const iconic = ['DiagramObject', 'Group', 'Note', 'DiagramModelReference', 'SketchModelSticky', 'CanvasModelSticky', 'CanvasModelBlock'];

const objectSettings: Readonly<Record<keyof DiagramObjectStyle, Setting>> = {
  fillColor: { check: colour },
  alpha: { check: byte, default: 255 },
  lineColor: { check: colour },
  lineWidth: { check: code(LineWidth), default: LineWidth.Normal },
  lineAlpha: { check: byte, default: 255 },
  lineStyle: { check: code(LineStyle), default: LineStyle.Default },
  deriveElementLineColor: { check: flag, default: true },
  gradient: { check: code(Gradient), default: Gradient.None },
  font: { check: text },
  fontColor: { check: colour },
  textAlignment: { check: code(TextAlignment), default: TextAlignment.Center },
  textPosition: { check: code(TextPosition), default: TextPosition.Top, types: new Set(iconic) },
  borderType: {
    check: (name, value, type) => assertCode(name, value, type === 'Group' ? GroupBorderType : NoteBorderType),
    default: 0,
    types: new Set(['Group', 'Note']),
  },
  borderColor: { check: colour, types: new Set(['DiagramModelImage', 'CanvasModelImage', 'CanvasModelSticky', 'CanvasModelBlock']) },
  imagePath: { check: text, types: new Set([...iconic, 'DiagramModelImage', 'CanvasModelImage']) },
  imagePosition: { check: code(ImagePosition), default: ImagePosition.TopRight, types: new Set(iconic) },
  iconVisible: { check: code(IconVisible), default: IconVisible.IfNoImage },
  iconColor: { check: colour },
  labelExpression: { check: anyText, default: '' },
  figure: {
    check: code(DiagramObjectFigure),
    default: DiagramObjectFigure.Default,
    types: new Set(['DiagramObject']),
    refusal: 'only an ArchiMate diagram object has an alternate figure',
  },
};

const connectionSettings: Readonly<Record<keyof ConnectionStyle, Setting>> = {
  lineColor: { check: colour },
  lineWidth: { check: code(LineWidth), default: LineWidth.Normal },
  lineStyle: {
    // The flags of ConnectionLineStyle add up to 255, so every whole number from 0 to 255 is a combination of them.
    check: byte,
    default: 0,
    appliesTo: connection => connection.archimateRelationship === undefined,
    refusal: 'it shows a relationship, which is drawn in its own notation',
  },
  font: { check: text },
  fontColor: { check: colour },
  textAlignment: { check: code(TextAlignment), default: TextAlignment.Center },
  textPosition: { check: code(ConnectionTextPosition), default: ConnectionTextPosition.Middle },
  textRelativePosition: { check: code(TextRelativePosition), default: TextRelativePosition.Center },
  nameVisible: { check: flag, default: true },
  labelExpression: { check: anyText, default: '' },
  bendpoints: { check: bendpoints, store: copyBendpoints },
};

function applyStyle(
  target: { id: string; type: string; archimateRelationship?: string; features?: Map<string, string> },
  style: object,
  settings: Readonly<Record<string, Setting>>,
  features: readonly AttributeSpec[],
  noun: string
): void {
  const entries = Object.entries(style).filter(([, value]) => value !== undefined);
  for (const [name, value] of entries) {
    // Own keys only, so names such as `constructor` or `__proto__` are unknown settings too.
    const setting = Object.prototype.hasOwnProperty.call(settings, name) ? settings[name] : undefined;
    if (!setting) throw new Error(`Unknown style setting ${describe(name)}.`);
    if (setting.types && !setting.types.has(target.type)) {
      const reason = setting.refusal ?? `${name} applies only to ${[...setting.types].join(', ')}`;
      throw new Error(`${noun} ${target.id} is a ${target.type}; ${reason}`);
    }
    if (setting.appliesTo && !setting.appliesTo(target)) {
      throw new Error(`${noun} ${target.id} has no ${name}: ${setting.refusal ?? 'it does not apply'}.`);
    }
    if (value !== null) setting.check(name, value, target.type);
  }

  const record = target as Record<string, unknown>;
  for (const [name, value] of entries) {
    const setting = settings[name];
    const stored = value === null ? undefined : setting.store ? setting.store(value) : value;
    if (stored === undefined || stored === setting.default) delete record[name];
    else record[name] = stored;
  }
  if (entries.some(([name]) => features.some(([property]) => property === name))) {
    const written = writeFeatures(target, target.features, features);
    if (written.size > 0) target.features = written;
    else delete target.features;
  }
}

/**
 * Checks every setting of `style` against the diagram child, then applies them all, or throws before changing anything.
 */
export function applyDiagramObjectStyle(child: Child, style: DiagramObjectStyle): void {
  applyStyle(child, style, objectSettings, childFeatures, 'Diagram object');
}

/**
 * Checks every setting of `style` against the view connection, then applies them all, or throws before changing anything.
 */
export function applyConnectionStyle(connection: SourceConnection, style: ConnectionStyle): void {
  applyStyle(connection, style, connectionSettings, connectionFeatures, 'Connection');
}
