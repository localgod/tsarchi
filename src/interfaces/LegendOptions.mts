/**
 * The settings of a legend, Archi's Legend tab: which concepts of the view it lists and how. A legend is a note that
 * Archi draws as the list of the concepts shown in the view, with their icons and names; it is stored as the note's
 * `legend` feature. Archi versions without legends show it as a plain note.
 */
export interface LegendOptions {
  /** List the view's elements. Default: true. */
  elements: boolean;
  /** List the view's relationships. Default: true. */
  relations: boolean;
  /** List the specializations of the view's elements. Default: true. */
  specializedElements: boolean;
  /** List the specializations of the view's relationships. Default: true. */
  specializedRelations: boolean;
  /** Rows in each column, 1 to 100. Default: 15. */
  rowsPerColumn: number;
  /** Added to the width of each column, from -200 to 200, for fonts that need it. Default: 0. */
  widthOffset: number;
  /** Colours of the icons, one of `LegendColorScheme`. Default: `LegendColorScheme.Core`. */
  colorScheme: number;
  /** Order of the entries, one of `LegendSort`. Default: `LegendSort.Category`. */
  sort: number;
}
