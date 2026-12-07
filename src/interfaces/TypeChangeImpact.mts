/**
 * What a type change does besides the new type, worked out without changing the model by `changeTypeImpact`, as
 * `changeType` and `updateElement` apply it. Ids are listed in model order.
 */
export interface TypeChangeImpact {
  /** The elements or relationships whose type changes. Ids not found, and concepts that already have the type, are left out. */
  concepts: string[];
  /**
   * The relationships attached to a changed concept that the relationships matrix no longer allows between their ends,
   * which become Associations, as Archi does.
   */
  associations: string[];
  /**
   * The specializations removed, per changed concept and per relationship that becomes an Association: the ids of the
   * profiles whose `conceptType` is not the new type. Only concepts that lose one are listed.
   */
  profiles: { id: string; profiles: string[] }[];
  /**
   * The diagram objects whose alternate figure (`figure`) is reset, per view, since the figures differ per type. Only
   * views with such objects are listed.
   */
  figures: { viewId: string; ids: string[] }[];
}
