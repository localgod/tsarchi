/**
 * Named values for the codes and fixed strings that Archi writes in .archimate files, so callers can pick one by name
 * instead of typing a number or string. Each object is frozen: a misspelt name is `undefined`. The values are Archi's
 * own, from `com.archimatetool.model` (the Java interface each comes from is named on it).
 */

/** The top-level folders of a model, as taken by `findElementsByFolder`, `getFolder` and the other folder methods. */
export const TopLevelFolder = Object.freeze({
  Strategy: 'strategy',
  Business: 'business',
  Application: 'application',
  Technology: 'technology',
  Motivation: 'motivation',
  ImplementationMigration: 'implementation_migration',
  Other: 'other',
  Relations: 'relations',
  Diagrams: 'diagrams',
} as const);

/** Which end of a relationship an element must be on, for `findRelationshipsForElement`. */
export const RelationshipDirection = Object.freeze({ Source: 'source', Target: 'target', Both: 'both' } as const);

/** Which way `findReachableElements` follows relationships: from source to target, from target to source, or either way. */
export const TraversalDirection = Object.freeze({ Outgoing: 'outgoing', Incoming: 'incoming', Both: 'both' } as const);

/** `accessType` of an Access relationship (`IAccessRelationship`). Write is Archi's default and is not written. */
export const AccessType = Object.freeze({ Write: 0, Read: 1, Unspecified: 2, ReadWrite: 3 } as const);

/** `textAlignment` of a diagram object, group or note (`ITextAlignment`). Center is Archi's default. */
export const TextAlignment = Object.freeze({ Left: 1, Center: 2, Right: 4 } as const);

/** `figure` of an ArchiMate diagram object (`type` in the file, `IDiagramModelArchimateObject`): the box or Archi's alternate figure. Default is Archi's default and is not written. */
export const DiagramObjectFigure = Object.freeze({ Default: 0, Alternate: 1 } as const);

/** `textPosition` of a diagram object, group or note (`ITextPosition`). */
export const TextPosition = Object.freeze({ Top: 0, Center: 1, Bottom: 2 } as const);

/** `textPosition` of a view connection: where along the line its name is drawn (`IDiagramModelConnection`). Middle is Archi's default. */
export const ConnectionTextPosition = Object.freeze({ Source: 0, Middle: 1, Target: 2 } as const);

/** `connectionRouterType` of a view (`IDiagramModel`). Manual (bendpoints) is Archi's default. */
export const ConnectionRouterType = Object.freeze({ Manual: 0, Manhattan: 2 } as const);

/** `borderType` of a group (`IDiagramModelGroup`). Tabbed is Archi's default. */
export const GroupBorderType = Object.freeze({ Tabbed: 0, Rectangle: 1 } as const);

/** `borderType` of a note (`IDiagramModelNote`). Dog-ear is Archi's default. */
export const NoteBorderType = Object.freeze({ DogEar: 0, Rectangle: 1, None: 2 } as const);

/** `lineWidth` of a diagram object or view connection (`ILineObject`): Archi's Normal, Medium and Heavy. Normal is Archi's default. */
export const LineWidth = Object.freeze({ Normal: 1, Medium: 2, Heavy: 3 } as const);

/** `lineStyle` feature of a diagram object (`IDiagramModelObject`). Default draws the type's own line and is Archi's default. */
export const LineStyle = Object.freeze({ Default: -1, Solid: 0, Dashed: 1, Dotted: 2, None: 3 } as const);

/** `gradient` feature of a diagram object (`IDiagramModelObject`): the side the fill fades towards. None is Archi's default. */
export const Gradient = Object.freeze({ None: -1, Top: 0, Left: 1, Right: 2, Bottom: 3 } as const);

/** `iconVisible` feature of a diagram object (`IDiagramModelObject`). IfNoImage is Archi's default. */
export const IconVisible = Object.freeze({ IfNoImage: 0, Always: 1, Never: 2 } as const);

/** `imagePosition` of a diagram object, group, note, view reference or sticky (`IIconic`). TopRight is Archi's default. */
export const ImagePosition = Object.freeze({
  TopLeft: 0,
  TopCentre: 1,
  TopRight: 2,
  MiddleLeft: 3,
  MiddleCentre: 4,
  MiddleRight: 5,
  BottomLeft: 6,
  BottomCentre: 7,
  BottomRight: 8,
  Fill: 9,
} as const);

/**
 * `lineStyle` of a connection that shows no relationship (`type` in the file, `IDiagramModelConnection`): flags to add
 * together, such as `Dashed + ArrowFillTarget`. Solid with no arrows (0) is Archi's default. A connection that shows a
 * relationship is drawn in that relationship's notation instead.
 */
export const ConnectionLineStyle = Object.freeze({
  Solid: 0,
  ArrowFillTarget: 1,
  Dashed: 2,
  Dotted: 4,
  ArrowFillSource: 8,
  ArrowHollowTarget: 16,
  ArrowHollowSource: 32,
  ArrowLineTarget: 64,
  ArrowLineSource: 128,
} as const);

/** `textRelativePosition` feature of a view connection (`IDiagramModelConnection`): where its name sits relative to the line. Center is Archi's default. */
export const TextRelativePosition = Object.freeze({
  Center: 2,
  North: 1,
  South: 4,
  West: 8,
  East: 16,
  NorthEast: 17,
  NorthWest: 9,
  SouthEast: 20,
  SouthWest: 12,
} as const);

/** The ArchiMate viewpoints Archi offers for a view (`viewpoints.xml`), as taken by `createView`. Leave the viewpoint out for none. */
export const Viewpoint = Object.freeze({
  Organization: 'organization',
  BusinessProcessCooperation: 'business_process_cooperation',
  Product: 'product',
  ApplicationCooperation: 'application_cooperation',
  ApplicationStructure: 'application_structure',
  ApplicationUsage: 'application_usage',
  ImplementationDeployment: 'implementation_deployment',
  Technology: 'technology',
  TechnologyUsage: 'technology_usage',
  InformationStructure: 'information_structure',
  ServiceRealization: 'service_realization',
  Physical: 'physical',
  Stakeholder: 'stakeholder',
  GoalRealization: 'goal_realization',
  RequirementsRealization: 'requirements_realization',
  Motivation: 'motivation',
  Strategy: 'strategy',
  Capability: 'capability',
  ValueStream: 'value_stream',
  OutcomeRealization: 'outcome_realization',
  Resource: 'resource',
  Project: 'project',
  Migration: 'migration',
  ImplementationMigration: 'implementation_migration',
  Layered: 'layered',
} as const);
