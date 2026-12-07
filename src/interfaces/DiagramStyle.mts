import type { ViewBendpoint } from './View.mjs';

/**
 * Appearance settings of a diagram child, as Archi offers them in its Properties view. A setting left out is not
 * changed; `null` removes it, so Archi's default applies again. A value equal to Archi's default is not written to the
 * file, as Archi does. Colours are `#rrggbb`. The comment on each setting names the shapes it applies to; setting it on
 * any other kind of shape throws.
 */
export interface DiagramObjectStyle {
  /** Fill colour. */
  fillColor?: string | null;
  /** Fill opacity, 0 (transparent) to 255 (Archi's default). */
  alpha?: number | null;
  /** Line colour. Archi draws it only when `deriveElementLineColor` is false. */
  lineColor?: string | null;
  /** Line width, one of `LineWidth`. */
  lineWidth?: number | null;
  /** Line opacity, 0 to 255 (Archi's default). */
  lineAlpha?: number | null;
  /** Border line style, one of `LineStyle`. */
  lineStyle?: number | null;
  /** Whether the line colour is a darker shade of the fill colour; Archi's default is true. */
  deriveElementLineColor?: boolean | null;
  /** Gradient fill, one of `Gradient`. */
  gradient?: number | null;
  /** Font, in the form Archi writes it, such as `1|Arial|9.0|1|WINDOWS|…`. */
  font?: string | null;
  /** Font colour. */
  fontColor?: string | null;
  /** Horizontal text alignment, one of `TextAlignment`. */
  textAlignment?: number | null;
  /** Vertical text position, one of `TextPosition`. Not on images or sketch actors. */
  textPosition?: number | null;
  /** Border, one of `GroupBorderType` for a group or `NoteBorderType` for a note. Groups and notes only. */
  borderType?: number | null;
  /** Border colour. Images, and canvas images, stickies and blocks only. */
  borderColor?: string | null;
  /** Path of an image in the model's archive, such as `images/abc.png`. Not on sketch actors. */
  imagePath?: string | null;
  /** Where the image is drawn, one of `ImagePosition`. Not on images or sketch actors. */
  imagePosition?: number | null;
  /** When the type icon is shown, one of `IconVisible`. */
  iconVisible?: number | null;
  /** Colour of the type icon. */
  iconColor?: string | null;
  /** Label expression drawn instead of the name, such as `${name}\n${property:Owner}`. */
  labelExpression?: string | null;
  /** Box or Archi's alternate figure, one of `DiagramObjectFigure`. ArchiMate diagram objects only. */
  figure?: number | null;
}

/**
 * Appearance settings of a view connection, as Archi offers them in its Properties view. A setting left out is not
 * changed; `null` removes it, so Archi's default applies again. A value equal to Archi's default is not written to the
 * file, as Archi does. Colours are `#rrggbb`.
 */
export interface ConnectionStyle {
  /** Line colour. */
  lineColor?: string | null;
  /** Line width, one of `LineWidth`. */
  lineWidth?: number | null;
  /**
   * Line style and arrow heads, `ConnectionLineStyle` flags added together. Only for a connection that shows no
   * relationship: one that does is drawn in its relationship's notation.
   */
  lineStyle?: number | null;
  /** Font, in the form Archi writes it, such as `1|Arial|9.0|1|WINDOWS|…`. */
  font?: string | null;
  /** Font colour. */
  fontColor?: string | null;
  /** Text alignment, one of `TextAlignment`. */
  textAlignment?: number | null;
  /** Where along the line the name is drawn, one of `ConnectionTextPosition`. */
  textPosition?: number | null;
  /** Where the name sits relative to the line, one of `TextRelativePosition`. */
  textRelativePosition?: number | null;
  /** Whether the name is shown; Archi's default is true. */
  nameVisible?: boolean | null;
  /** Label expression drawn instead of the name. */
  labelExpression?: string | null;
  /**
   * The points the line bends at, from source to target, in the form Archi writes them: each is an offset in whole
   * pixels from the centre of the source (`startX`, `startY`) and from the centre of the target (`endX`, `endY`).
   * `setConnectionRoute` and `getConnectionRoute` work with absolute points on the view instead. The list replaces
   * every bendpoint; `null` or an empty list removes them, so the line runs straight.
   */
  bendpoints?: ViewBendpoint[] | null;
}
