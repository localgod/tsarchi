# Changelog

All notable changes to this project will be documented in this file.

This project adheres to [Semantic Versioning](http://semver.org/).

This project adheres to [Keep a CHANGELOG](http://keepachangelog.com/)

## [Unreleased]

## [6.1.0] - 2026-12-10

### Added

- `updateGroup(viewId, groupId, { name, documentation })` renames a group or changes its documentation, and `updateNote(viewId, noteId, { content })` changes a note's text, keeping the id, nested children and connections, so an editor can offer rename without removing and recreating the group. A setting left out is not changed. A group's name may be empty, as in a file Archi writes. `null` or `''` removes a group's documentation, and `''` removes a note's text, as `addNote` writes an empty note. Both return false when the view or the child is not found, and throw for the wrong kind of child, or for a legend, whose text Archi draws itself. Every setting is checked before any is applied ([#636](https://github.com/localgod/tsarchi/issues/636)).

### Changed

- Development tooling: `vite-plus` and the `vite` alias move from 1.4.0 to 1.5.1, which fixes two high-severity advisories in Vite+ ([GHSA-5qr3-w62x-jmwx](https://github.com/advisories/GHSA-5qr3-w62x-jmwx), [GHSA-p79r-mf8q-r78h](https://github.com/advisories/GHSA-p79r-mf8q-r78h)): a project `.npmrc` could make `vp` download and run an unverified package manager, or put shell commands into the output of `vp env use`. `ws`, a dependency of the test tooling, moves to 8.23.2 ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)). The published package is unchanged.
- Development tooling: `vite-plus` moves to 1.10.0 and the `vite` alias to `@voidzero-dev/vite-plus-core` 8.4.2000, with vitest 5.1.2, oxlint 1.97.0 and oxfmt 0.82.0. Since `vite-plus` 1.7.0 the core's version encodes the bundled Vite version instead of matching `vite-plus`, so `npm run upgrade:vite-plus` now reads it from `vite-plus`, and it re-resolves the toolchain's lockfile entries, as npm otherwise refuses the upgrade when a tool such as vitest moves. Type-aware lint now runs on tsrs, the Rust port of the TypeScript 7 compiler that ships with `vite-plus`; `dist/` is still built by `tsc`. The published package is unchanged.

## [6.0.0] - 2026-12-07

### Added

- ⚠️ Breaking: `validateModel()` checks specializations as Archi does. A concept with a specialization whose concept type is not the concept's type, or that has no concept type, is an error (new code `element-profile-type-mismatch`), and so is a concept with more than one specialization (`element-multiple-profiles`): Archi opens such a model but refuses to save it, so `toXml()` now refuses it too. Two specializations with the same name, ignoring case, and the same concept type are a warning (`duplicate-profile`): Archi saves them but does not let the user create them ([#611](https://github.com/localgod/tsarchi/issues/611)).
- `addLegend(viewId, bounds, options)` creates a legend on an ArchiMate view: the list of the concepts shown in the view, with their icons and names, that Archi keeps up to date. As in Archi, it is a note named "Legend" with a `legend` feature, left-aligned, placed as `addNote` places a note. Its settings (`LegendOptions`: elements, relations and their specializations, `rowsPerColumn`, `widthOffset`, `colorScheme` from `LegendColorScheme`, `sort` from `LegendSort`) take Archi's defaults when left out, and the usual appearance settings apply, except those Archi does not offer on a legend (text alignment and position, border, image, label expression). `getLegendOptions(viewId, objectId)` reads a legend's settings as Archi does, and `setLegendOptions(viewId, objectId, options)` changes them. Legends already round-tripped; a fixture now covers them ([#598](https://github.com/localgod/tsarchi/issues/598)).
- `addNote(viewId, content, bounds, options)` creates a note on an ArchiMate view and returns it (`ViewNote`). Like Archi, it puts notes only on ArchiMate views, at the top level or inside a group or an ArchiMate diagram object, makes a new note left-aligned, and writes no `<content>` for an empty one. It takes `parentId`, `id`, `index` and the appearance settings of `DiagramObjectStyle` that a note has, among them `borderType` (`NoteBorderType`). `addConnection` without a relationship connects it to other objects ([#600](https://github.com/localgod/tsarchi/issues/600)).
- `removeDiagramObject` and `removeFromView` take `{ keepChildren: true }` to remove a diagram object but keep what is nested in it, as Archi's "Delete from View (keep children)" does. The children move to the end of the removed object's parent (the view, for a top-level object), with their bounds shifted so they stay where they were drawn, and keep their own children and connections; only the removed object's connections, and those attached to them, are removed. `removeFromView` removes the ids one after another in the order given, as Archi does for a selection ([#605](https://github.com/localgod/tsarchi/issues/605)).
- `findViewsForConcept(id)` lists the views that show an element or relationship, in model order, each with the ids of the diagram objects or view connections that show it in file order, including objects nested in others and a concept shown more than once in a view. It is empty for an unknown id, a view, or a concept no view shows ([#609](https://github.com/localgod/tsarchi/issues/609)).
- `allowedElementTypesForViewpoint(viewpoint)` lists the element types a viewpoint allows, from Archi's viewpoint definitions: Junction and Grouping in every viewpoint, every type for no viewpoint and for Layered, and null for a viewpoint Archi does not have. Every viewpoint allows every relationship type. The data is generated from Archi's `viewpoints.xml` by `npm run generate:viewpoints`. `validateModel()` warns about a diagram object, at any depth, whose element the view's viewpoint does not allow (new code `diagram-object-not-in-viewpoint`): Archi greys it out but keeps it, so it is a warning, and `addDiagramObject` does not refuse it ([#610](https://github.com/localgod/tsarchi/issues/610)).
- `setConnectionRoute(viewId, connectionId, points)` makes a view connection bend at absolute points on the view, and `getConnectionRoute(viewId, connectionId)` returns where it bends (`Point`). The points are stored as Archi stores bendpoints, as offsets from the whole-pixel centres of both ends (with Archi's default size for an object that stores none, and nested objects placed inside their parents), so Archi draws them there; an empty list removes them. For a connection that ends on another connection, the midpoint of that connection's line stands in for where Archi measures from, so the points can be slightly off. `bendpoints` in `ConnectionStyle` sets the same bendpoints in the relative form Archi writes, through `addConnection` and `updateConnectionStyle`; `null` or an empty list removes them and their `<bendpoint>` elements ([#607](https://github.com/localgod/tsarchi/issues/607)).
- `addViewReference(viewId, targetViewId, bounds, options)` adds a view reference, the figure Archi adds when a view is dropped on a diagram, and returns it (`ViewReference`). Like Archi, it puts one on an ArchiMate, sketch or canvas view, at the top level or inside any container (a group, an ArchiMate diagram object, a sketch sticky or a canvas block), and refuses a reference from a view to itself. It takes `parentId`, `id`, `index` and the appearance settings of `DiagramObjectStyle` that a view reference has, as `addGroup` does. Deleting the target view removes the reference ([#601](https://github.com/localgod/tsarchi/issues/601)).
- `addConnection` takes a view connection as source or target, to draw a relationship whose source or target is a relationship. The new connection is stored as Archi writes it, inside the connection it starts on, and the connection it ends on lists it in `targetConnections`; removing either connection removes it. As in Archi, an ArchiMate view does not take a connection from one connection to another ([#602](https://github.com/localgod/tsarchi/issues/602)).
- An example of CSV export and import in the layout of Archi's CSV files (elements, relations and properties), using the `csv` package: `examples/csv.mts`, and `examples/sample03.mts` to run it. tsarchi itself does not handle CSV ([#621](https://github.com/localgod/tsarchi/issues/621)).
- `changeType(ids, type)` changes the type of elements or relationships, keeping their ids, and fixes what the new type breaks, as Archi does: a relationship attached to a changed concept that the relationships matrix no longer allows becomes an Association (ends changed together are checked with their new types), specializations whose `conceptType` is not the new type are removed, a relationship drops `accessType`, `strength` or `directed` when its new type does not have them, and diagram objects of a changed element lose their alternate figure. A relationship's new type must be allowed between its ends. As in Archi, a Junction does not change type and nothing becomes one. `changeTypeImpact(ids, type)` works out the same without changing the model (`TypeChangeImpact`) ([#603](https://github.com/localgod/tsarchi/issues/603)).
- `reverseRelationship(id)` swaps a relationship's source and target, and reverses every view connection that shows it: the connection moves to the object of the new source and keeps its route (bendpoints) and the end its name is drawn at. It throws, leaving the model unchanged, when the reversed relationship is not allowed, and returns null for an id that is not a relationship ([#604](https://github.com/localgod/tsarchi/issues/604)).
- `checkRelationship(input)` runs the checks `upsertRelationship` runs, without changing the model, and returns why it would reject the relationship (`RelationshipIssue`: a `code` and the `message` it would throw), or null. The codes are those `validateModel` reports for the same problem, plus `unknown-access-type`. `upsertRelationship` now uses it, so the two always agree ([#595](https://github.com/localgod/tsarchi/issues/595)).
- `allowedRelationshipTypesBetween(sourceId, targetId)` lists the relationship types `upsertRelationship` accepts between two elements or relationships, in `archimateRelationshipTypes` order, with the same check: besides the relationships matrix, the Junction rules (every relationship on a Junction has the same type, and stays allowed between the concepts it links) and that a relationship cannot connect to itself or to one of its own endpoints. It returns an empty list for an unknown id or a view ([#579](https://github.com/localgod/tsarchi/issues/579)).
- `deleteImpact(ids)` and `deleteFolderImpact(folderId)` work out what a delete would remove without changing the model (`DeleteImpact`): the folders, elements, relationships and views deleted, including relationships attached to a deleted one, and per view the diagram children and connections removed, so a caller can confirm a delete with the user ([#580](https://github.com/localgod/tsarchi/issues/580)).
- `updateDiagramObjectStyle` takes every appearance setting Archi offers for a diagram child (`DiagramObjectStyle`): besides fill, line and font colour, text alignment and figure, also `font`, `lineWidth`, `alpha`, `lineAlpha`, `lineStyle`, `deriveElementLineColor`, `gradient`, `textPosition`, `borderType`, `borderColor`, `imagePath`, `imagePosition`, `iconVisible`, `iconColor` and `labelExpression`. `null` removes a setting, so Archi's default applies again. `addDiagramObject` and `addGroup` take the same settings ([#582](https://github.com/localgod/tsarchi/issues/582)).
- `updateConnectionStyle(viewId, connectionId, style)` changes the appearance of a view connection at any depth (`ConnectionStyle`): line colour and width, font and font colour, text alignment and position, `textRelativePosition`, `nameVisible`, `labelExpression`, and `lineStyle` for a connection that shows no relationship. `addConnection` takes the same settings ([#582](https://github.com/localgod/tsarchi/issues/582)).
- `labelExpression` on diagram children and view connections, read from and written to Archi's `labelExpression` feature ([#582](https://github.com/localgod/tsarchi/issues/582)).
- Code constants `LineWidth`, `LineStyle`, `ConnectionLineStyle`, `Gradient`, `IconVisible`, `ImagePosition` and `TextRelativePosition`, with Archi's values ([#582](https://github.com/localgod/tsarchi/issues/582)).
- `addDiagramObject`, `addGroup` and `addConnection` take an `id` option, used instead of a generated id, so an editor can redo an undone add with the same id; it throws when the id is empty or already used in the model. `addDiagramObject` and `addGroup` also take `index`, the position among the parent's children and so the z-order (default: the end), which throws a RangeError when out of range, as in `moveDiagramObject` ([#581](https://github.com/localgod/tsarchi/issues/581)).

### Changed

- ⚠️ Breaking: style settings are checked. A colour must be `#rrggbb`, `lineWidth` one of Archi's 1–3, and every code one of its constant's values. A setting on a kind of shape that does not have it throws, such as `textPosition` on an image or `borderType` on an ArchiMate diagram object, as does `lineStyle` on a connection that shows a relationship. Every setting is checked before any is applied, so a refused style changes nothing ([#582](https://github.com/localgod/tsarchi/issues/582)).
- ⚠️ Breaking: in `updateDiagramObjectStyle`, a setting given as `undefined` is left as it is; use `null` to remove it ([#582](https://github.com/localgod/tsarchi/issues/582)).
- `deleteImpact` and `deleteFolderImpact` copy only the views that change, instead of every view when a view is deleted. `getConnectionRoute` and `setConnectionRoute` read the view in place instead of copying it, and `removeFromView` with `keepChildren` removes the objects and their connections in one pass over the view.
- `addGroup` left-aligns a new group (`textAlignment="1"`), as Archi does for a group it creates, unless `textAlignment` is given; `null` keeps the centred default. A group added without `textAlignment` used to be written without it, so Archi drew its name centred ([#626](https://github.com/localgod/tsarchi/issues/626)).
- `toDrawio` places bendpoints from the whole-pixel centres of both ends, as Archi does, instead of half-pixel centres ([#607](https://github.com/localgod/tsarchi/issues/607)).
- A setting equal to Archi's default is not written, as Archi does: for example `textAlignment` Center, `lineWidth` 1 or a connection's `textPosition` Middle, set through `addDiagramObject`, `addGroup`, `addConnection` or `updateDiagramObjectStyle` ([#582](https://github.com/localgod/tsarchi/issues/582)).

### Fixed

- ⚠️ Breaking: `updateElement` runs the checks of `checkRelationship` on a relationship whose type, source or target it changes, and throws with the same message as `upsertRelationship`, leaving the model unchanged. Before, it stored relationships the relationships matrix or the Junction rules do not allow. A patch that keeps the type and ends is not checked, so a loaded relationship that breaks the rules can still be renamed ([#617](https://github.com/localgod/tsarchi/issues/617)).
- ⚠️ Breaking: `updateElement` throws for an element given a relationship type or the other way round, and for a Junction's type change; it used to move the concept into the other folder ([#603](https://github.com/localgod/tsarchi/issues/603)).
- ⚠️ Breaking: `updateElement`, `upsertRelationship` and `checkRelationship` reject a new source or target for a relationship when a view connection that shows it would then start or end on an object showing another concept, which Archi does not open (`view-connection-relationship-mismatch`). Remove the connection first, or use `reverseRelationship` to swap the ends ([#604](https://github.com/localgod/tsarchi/issues/604)).
- ⚠️ Breaking: a view connection must show a relationship between the concepts at its ends, as Archi requires. `addConnection` throws when the source or target object does not show the relationship's source or target, and `validateModel` reports a loaded connection whose end shows another concept as the error `view-connection-relationship-mismatch`, so `toXml()` no longer saves a file Archi refuses to open. An end on another connection is compared with the relationship that connection shows. As in Archi, an end that shows no concept (a note, a group or a plain connection) is not checked on load ([#608](https://github.com/localgod/tsarchi/issues/608)).
- ⚠️ Breaking: `addConnection` without a relationship creates the plain connection Archi draws between notes, groups and other objects, instead of an ArchiMate connection with no relationship: written without `xsi:type` on an ArchiMate or sketch view, as Archi writes it, and as `canvas:CanvasModelConnection` on a canvas. A relationship on a sketch or canvas view, which cannot show one, now throws ([#583](https://github.com/localgod/tsarchi/issues/583)).
- `addDiagramObject` throws for an id that is a relationship or a view, and `addConnection` for a `relationshipId` that is not a relationship, with an error that says so. Before, a diagram object could show a relationship or a view, and `addConnection` failed with a message about an `undefined` source.
- `addConnection` with an empty `relationshipId` throws, as for any id not in the model. On an ArchiMate view it used to write `archimateRelationship=""`. `validateModel` reports an empty `archimateRelationship` or `archimateElement` as a missing relationship or element.
- `updateDiagramObjectStyle`, `updateConnectionStyle` and the `add…` methods report a style key inherited from `Object.prototype`, such as `constructor`, as an unknown setting, instead of failing with a `TypeError` or accepting it with `null`.
- `updateElement` throws, changing nothing, when a JavaScript caller's patch changes both the `id` and the `type`. Before, it failed halfway through the type change.
- `updateElement` with a new `type` for an element or relationship changes it as `changeType` does, so it no longer leaves relationships the new type does not allow or specializations of the old type. A `profiles`, `accessType`, `strength` or `directed` given in the same patch is kept ([#603](https://github.com/localgod/tsarchi/issues/603)).
- `deleteElement` and `deleteElements` on a view remove what `deleteView` removes: the diagram model references to it in other views, with their connections. Before, the references stayed and pointed at a missing view, so `toXml()` threw a validation error ([#591](https://github.com/localgod/tsarchi/issues/591)).
- `addDiagramObject` and `addGroup` no longer leave an empty child list on the parent when they throw ([#581](https://github.com/localgod/tsarchi/issues/581)).
- A view without children has no `child` list in `getElement(viewId)` after `createView`, after a lookup that finds nothing, or after its last child is removed, as when it is loaded, instead of an empty list. A group or diagram object whose last child is moved out loses its list too. A view and its copy loaded back now compare equal ([#587](https://github.com/localgod/tsarchi/issues/587)).
- An element, relationship or view without properties has no `properties` after loading from a file, a snapshot or JSON, as when it was made in code, instead of an empty list; diagram objects, connections, folders and the model already did this. A view and its copy loaded back now compare equal. `properties` was already optional in the types ([#584](https://github.com/localgod/tsarchi/issues/584)).

## [5.0.0] - 2026-11-28

### Added

- A stable, lossless JSON format for a model: `toJson()` and `Archimate.fromJson()`, `loadModelJson()` and `saveModelJson()` in `tsarchi/node`, the `ModelJson` types and a JSON Schema (`modelJsonSchema`, `tsarchi/schema/model-v1.json`). Concepts are flat lists sorted by id, folders list their members, codes are named, and the text is the same for the same model, for storing models in git. `ArchimateParseError` has a new kind, `not-json` ([#550](https://github.com/localgod/tsarchi/issues/550)).
- `addDiagramObject` takes a `parentId` option to add the diagram object into a group or an ArchiMate diagram object at any depth, with bounds relative to it ([#559](https://github.com/localgod/tsarchi/issues/559)).
- `addGroup` takes the same `parentId` option, to add a group into a group or an ArchiMate diagram object at any depth, as Archi allows ([#569](https://github.com/localgod/tsarchi/issues/569)).
- `getProperty`, `getPropertyValues`, `getPropertyKeys`, `setProperty`, `addProperty` and `removeProperty` read a `properties` list and return changed copies, following jArchi's `prop()` and `removeProp()` ([#551](https://github.com/localgod/tsarchi/issues/551)).

### Changed

- ⚠️ Breaking: `properties` on models, folders, elements, relationships, views, diagram objects and view connections is a `Property[]` of `{ key, value }`, in file order, instead of a `Map<string, string>`, so a key can appear more than once, as Archi allows. `getProperties()` returns and `setProperties()` takes a list, and `updateElement()` and `upsertElement()` replace the whole list instead of merging it by key. See "Upgrading from 4.x" in the README ([#551](https://github.com/localgod/tsarchi/issues/551)).
- ⚠️ Breaking: `getMetadata()` returns and `setMetadata()` takes a `Property[]` instead of a `Map<string, string>`, as `ModelContent.metadata` now holds, so the property helpers work on it ([#553](https://github.com/localgod/tsarchi/issues/553)).
- ⚠️ Breaking: `Element.child`, `Child.sourceConnection` and `SourceConnection.sourceConnection` are arrays only (`Child[]`, `SourceConnection[]`), no longer a single object or an array. A single child or connection loads as a one-item array ([#555](https://github.com/localgod/tsarchi/issues/555)).
- ⚠️ Breaking: `Element.profiles`, `Child.targetConnections` and `SourceConnection.targetConnections` are `string[]` instead of space-separated strings, as `ViewChild.targetConnections` already was. Files are written as before, with the ids joined by single spaces ([#557](https://github.com/localgod/tsarchi/issues/557)).
- ⚠️ Breaking: `addDiagramObjectToGroup` is removed; use `addDiagramObject` with `parentId` ([#559](https://github.com/localgod/tsarchi/issues/559)).
- ⚠️ Breaking: the `TsArchi` class is replaced by two functions from `tsarchi/node`: `loadModel(path)` and `saveModel(model, path)`, which saves any model rather than the one the instance last loaded ([#561](https://github.com/localgod/tsarchi/issues/561)).
- Faster edits on large models: `removeDiagramObject`, `removeConnection`, `removeFromView`, `deleteView`, `deleteElement`, `deleteRelationship` and `duplicateView` keep the model's id lookups current instead of rebuilding them, and `findRelationshipsBetween` looks relationships up by endpoint. On a model with 20k elements and 200 views, removing a diagram object went from 3.8 ms to 0.03 ms, deleting an element from 5.6 ms to 1.3 ms and `findRelationshipsBetween` from 0.36 ms to 0.006 ms. Loading skips decoding for values with nothing to decode ([#563](https://github.com/localgod/tsarchi/issues/563)).
- `deleteElement` and `deleteRelationship` visit only the views that show the element or relationship, which the model's index now records, instead of every view: on a model with 200 views, deleting an element went from 1.0 ms to 0.25 ms ([#570](https://github.com/localgod/tsarchi/issues/570)).
- Internal simplifications with no change to the public API or to saved files: the attribute, connection and bounds mappers are plain functions, `ViewManager` takes its id source and index as required arguments, and the schema types match what fast-xml-parser returns. `npm run format` passes again ([#565](https://github.com/localgod/tsarchi/issues/565)).
- The README describes the 5.0 API: a new introduction and feature list, a table of contents that matches its sections, a Browser Use section, accurate Error Handling, and the 1.x and 2.x upgrade notes left to this changelog. CONTRIBUTING describes `npm run format` and `npx vp check` correctly ([#567](https://github.com/localgod/tsarchi/issues/567)).
- Tests share their helpers in `tests/helpers.mts` instead of copies in each file, and the unused `tests/compare.mts` is removed: 354 fewer lines of test code, the same 513 tests ([#571](https://github.com/localgod/tsarchi/issues/571)).

### Fixed

- A `<metadata>` entry key that appears more than once, as Archi allows, is no longer lost on load ([#553](https://github.com/localgod/tsarchi/issues/553)).
- A property key that appears more than once is no longer lost on load: every property is saved again in file order, and kept through `snapshot()` / `restore()` ([#551](https://github.com/localgod/tsarchi/issues/551)).

## [4.5.0] - 2026-11-02

### Added

- `moveDiagramObject(viewId, diagramObjectId, parentId, bounds, options?)` moves a diagram child of any kind to another parent in the same view: a group, an ArchiMate diagram object, a sketch sticky or a canvas block, or the view itself when `parentId` is null. It keeps its id, nested children, style and connections, goes at `options.index` among the parent's other children (default: the end, as Archi's drag does), and takes `bounds` relative to the new parent. It returns the old parent and index, so a second call undoes the move exactly, or null when the view, child or parent is not found or the parent can't contain it ([#539](https://github.com/localgod/tsarchi/issues/539)).

### Changed

- `npm run upgrade:vite-plus [-- <version>]` upgrades `vite-plus` and the `vite` alias to `@voidzero-dev/vite-plus-core` together, which must match or the build fails. Dependabot no longer opens `vite-plus` PRs, since it can't update the alias, and the `vite` override follows the alias with `$vite`. The published package is unchanged ([#543](https://github.com/localgod/tsarchi/pull/543)).

### Fixed

- The licence is MIT, as `package.json` and the README have always said. `LICENSE.md`, which held BSD-3-Clause text under a Markdown heading, is replaced by a plain `LICENSE` file with the standard MIT text, so npm, GitHub and the licence file agree ([#542](https://github.com/localgod/tsarchi/issues/542)).

## [4.4.0] - 2026-10-28

### Added

- `duplicateView(viewId, options?)` copies a view, as Archi's Duplicate does: every diagram object, group, note, view reference and connection at any depth, with bounds, bendpoints, styles, features, properties, documentation, the view's own attributes and unrecognized content. The copy and every object in it get new ids; connections, `targetConnections`, ids in unrecognized content and a view reference to the view itself point into the copy. It refers to the same elements, relationships and other views, goes at the end of the original's folder, and is named `options.name` or `"<name> (copy)"`. Returns the copy, or `null` when there is no view with that id ([#533](https://github.com/localgod/tsarchi/issues/533)).
- `removeFromView(viewId, ids)` takes several diagram children and connections off a view at once, such as an editor's selection. It removes the same as calling `removeDiagramObject` or `removeConnection` for each id, but in one pass over the view: removing 500 of 2,000 diagram objects takes about 3 ms instead of 255 ms. Ids not found are skipped, and it returns the ids of everything removed ([#534](https://github.com/localgod/tsarchi/issues/534)).
- `removeDiagramObject(viewId, diagramObjectId)` takes a diagram child of any kind (diagram object, group, note, view reference, sketch or canvas object) off a view, with the children nested in it and every connection to or from any of them. `removeConnection(viewId, connectionId)` takes a connection off a view, with the connections attached to it. Both leave the elements and relationships in the model, and return the ids of everything removed, empty when the view or id is not found or the id is of the other kind ([#532](https://github.com/localgod/tsarchi/issues/532)).

### Changed

- `tsarchi/bundle` is built with `vp pack` (tsdown) from the `pack` block in `vite.config.ts`, which replaces `scripts/build-bundle.js`. The bundle's code and API are unchanged ([#527](https://github.com/localgod/tsarchi/issues/527)).
- `npm run lint` and `vp check` type-check the code, tests included, and run oxlint's type-aware rules ([#526](https://github.com/localgod/tsarchi/issues/526)).
- Development tooling runs through [Vite+](https://viteplus.dev): the `vite-plus` dev dependency replaces `oxlint`, `oxfmt` and `vitest`, and `vite.config.ts` replaces `.oxlintrc.json` and `.oxfmtrc.json`. The published package is unchanged ([#525](https://github.com/localgod/tsarchi/issues/525)).

### Fixed

- `hasId` and `generateUniqueId` missed the ids of view connections nested in another connection, where Archi stores a connection that starts on a connection, so `hasId` returned `false` for them ([#533](https://github.com/localgod/tsarchi/issues/533)).
- The `tsarchi/bundle` header carried only fast-xml-parser's license, although the bundle also includes its dependencies (strnum, anynum, fast-xml-builder, path-expression-matcher, is-unsafe, @nodable/entities and xml-naming). It now lists the license notice of every package the bundle includes ([#527](https://github.com/localgod/tsarchi/issues/527)).
- `RelationshipInput` no longer requires `name`, since relationships in Archi are often unnamed. `upsertRelationship()` stores a missing name as `''`, as loading does, and it is not written on save ([#526](https://github.com/localgod/tsarchi/issues/526)).

## [4.3.0] - 2026-10-17

### Added

- `toDrawio(viewId, options?)` writes a view as a draw.io file (mxGraph XML): diagram objects, groups and notes as vertices at their bounds, nested ones inside their parent, and connections as edges with their bendpoints and their relationship's ArchiMate line and arrow style. `{ stencils: true }` draws elements with draw.io's ArchiMate 3 shapes instead of plain rectangles ([#516](https://github.com/localgod/tsarchi/issues/516)).
- `updateDiagramObjectStyle` takes `figure` to switch an ArchiMate diagram object between its box and Archi's alternate figure, named by the new `DiagramObjectFigure` constant. The default figure writes no `type` attribute, as in Archi. It throws on a value other than 0 or 1, and on a diagram child that is not an ArchiMate diagram object, such as a group or note ([#515](https://github.com/localgod/tsarchi/issues/515)).
- `addDiagramObject` and `addDiagramObjectToGroup` take `figure` as an option, so an object can be added as Archi's alternate figure. As with `updateDiagramObjectStyle`, the default figure writes no `type` attribute and a value other than 0 or 1 throws ([#519](https://github.com/localgod/tsarchi/issues/519)).
- `findReachableElements(elementId, hops, options?)` finds the elements within `hops` relationships of an element (`Infinity` for everything connected), breadth-first: the start element first, then the others by distance. `direction` (`TraversalDirection.Outgoing`, `Incoming` or `Both`, the default) and `relationshipTypes` limit which relationships are followed; relationships that end on another relationship are not. It throws on an unknown start, a start that is a relationship or view, an invalid `hops`, or an unknown direction or relationship type ([#512](https://github.com/localgod/tsarchi/issues/512)).
- `tsarchi/bundle` (`dist/bundle/tsarchi.mjs`): the package API as one self-contained ES module with fast-xml-parser included, for QuickJS and other engines that cannot resolve `node_modules`. The README has a QuickJS section on loading and saving files with QuickJS's `std` module ([#506](https://github.com/localgod/tsarchi/issues/506)).

### Changed

- `updateElement` and `upsertElement` throw on an `accessType`, `viewpoint` or `connectionRouterType` that Archi does not know, as `upsertRelationship` and `createView` do since 4.2.0, instead of writing it. Fields left out or set to `undefined` are not checked, so a loaded view with a viewpoint Archi no longer offers can still be renamed ([#507](https://github.com/localgod/tsarchi/issues/507)).

## [4.2.0] - 2026-10-11

### Added

- `deleteElements(ids)` deletes several elements, relationships or views at once and returns the ids it found. It removes the same as calling `deleteElement` for each id, but in one pass over the model and its views: deleting 1,000 of 10,000 elements in a model with 200 views takes about 16 ms instead of 2.9 s ([#501](https://github.com/localgod/tsarchi/issues/501)).
- `ArchimateType` names every element, relationship and view type, e.g. `ArchimateType.ApplicationComponent`, so JavaScript callers without TypeScript's type checks (such as QuickJS scripts) can pick a type without typing its string. It is frozen: a misspelt name is `undefined` ([#505](https://github.com/localgod/tsarchi/issues/505)).
- Named constants for the other codes and fixed strings Archi writes, with Archi's own values: `TopLevelFolder` (folder keys), `RelationshipDirection`, `Viewpoint`, `AccessType`, `TextAlignment`, `TextPosition`, `ConnectionTextPosition`, `ConnectionRouterType`, `GroupBorderType` and `NoteBorderType`, e.g. `TextAlignment.Left` instead of `1`. They are frozen like `ArchimateType` ([#505](https://github.com/localgod/tsarchi/issues/505)).

### Changed

- `findElementsByType` throws on a type that is not an ArchiMate element, relationship or view type, including `undefined`, instead of returning an empty array. TypeScript callers could not pass such a type without a cast; JavaScript callers now get an error for a misspelt type instead of silently finding nothing ([#505](https://github.com/localgod/tsarchi/issues/505)).
- The other methods that take one of these values throw on a value that is not in the list, naming the allowed ones, instead of returning nothing, failing with a `TypeError` or writing a value Archi does not know: the folder key of `findElementsByFolder`, `getFolders`, `getFolder` and `updateFolder`; the direction of `findRelationshipsForElement`; the relationship type of `findRelationshipsBetween`; the view type of `listViews`; the viewpoint of `createView`; the `textAlignment` of `addDiagramObject`, `addDiagramObjectToGroup`, `addGroup` and `updateDiagramObjectStyle`; the `textPosition` of `addConnection`; and the `accessType` of `upsertRelationship`. Options left out or set to `undefined` are still ignored ([#505](https://github.com/localgod/tsarchi/issues/505)).

### Fixed

- tsarchi could not create or update elements or relationships, or copy views, in JavaScript engines without `structuredClone`, such as QuickJS: `upsertElement` threw `ReferenceError: 'structuredClone' is not defined`. Model data is now copied with an internal deep copy, which is also about twice as fast on view trees. A test runs the bundled package in QuickJS (`quickjs-emscripten-core`), and lint rejects `structuredClone` in `src/` ([#504](https://github.com/localgod/tsarchi/issues/504)).
- The getters that return copies of elements, relationships and views (`listElements`, `listRelationships`, `getElement`, `findElementsByType` and the other `find…` methods) were up to 25× slower than in 3.0.0 on large models, as every copy went through `structuredClone`. They now copy the Maps of strings directly and use `structuredClone` only for a view's children and `unrecognized` XML: `listElements()` on 5,000 elements takes about 0.5 ms instead of 4 ms. Copies are still deep ([#500](https://github.com/localgod/tsarchi/issues/500)).
- Building a model took time that grew with the square of its size: every new element, relationship, view, diagram object, connection and folder walked every id in the model to check the new id was unused, so adding 10,000 diagram objects with their connections took about 30 s. Ids, elements by id and relationships by endpoint are now looked up in an index built once and kept current as the model changes, so the same build takes about 30 ms. `getElement`, `getRelationship`, `findRelationshipsForElement` and `upsertRelationship` use it too ([#500](https://github.com/localgod/tsarchi/issues/500)).
- `upsertRelationship` accepted an id already used by another element, view, diagram object or folder, which made the model fail validation with `duplicate-id` and could not be saved. It now throws, as `upsertElement` does ([#500](https://github.com/localgod/tsarchi/issues/500)).

## [4.1.0] - 2026-10-10

### Added

- `snapshot()`, `restore()` and `Archimate.fromSnapshot()` copy a model as plain, JSON-safe data and put it back, into the same instance or a new one, without going through XML: for undo steps, copies, comparisons and moving a model to a worker or sandbox. Equal models give equal snapshots. `restore()` checks the whole snapshot and throws an `ArchimateParseError` without changing the model when it is invalid. The `ModelSnapshot` type is exported but unstable: format changes will be listed here under **Changed** ([#497](https://github.com/localgod/tsarchi/issues/497)).

### Fixed

- A view connection with a single bendpoint at 0 (`<bendpoint/>`, as Archi writes one whose coordinates are all at their default) lost the bendpoint on load. In a list of several bendpoints it was already read ([#497](https://github.com/localgod/tsarchi/issues/497)).

## [4.0.0] - 2026-10-10

### Added

- Association relationships have a `directed` field, read from and written to Archi's `directed="true"` attribute. Undirected associations leave it unset, as Archi does. It used to be kept only as `'@_directed'` in `unrecognized` ([#490](https://github.com/localgod/tsarchi/issues/490)).
- Influence relationships have a `strength` field, read from and written to Archi's free-text `strength` attribute (for example `+` or `--`). It used to be kept only as `'@_strength'` in `unrecognized` ([#490](https://github.com/localgod/tsarchi/issues/490)).

### Changed

- ⚠️ Elements, relationships, nested folders and profiles are returned as copies: `getElement()`, `getRelationship()`, `listElements()`, `listRelationships()`, `findElementsByName()`, `findElementsByType()`, `findElementsByFolder()`, `findElementInFolderByName()`, `findRelationshipsForElement()`, `findRelationshipsBetween()`, `getFolders()`, `getProfiles()`, `getProfile()`, and the return values of `upsertElement()`, `upsertRelationship()` and `updateElement()`. Changing a returned object used to change the model without validation or the folder moves `updateElement()` does. `setProfiles()` stores copies of the profiles it is given ([#493](https://github.com/localgod/tsarchi/issues/493)).
- ⚠️ `upsertElement()` and `upsertRelationship()` match an existing element or relationship only on `id`. Without an `id` they always add a new one: an element used to be matched on `name` and `type`, and a relationship on `name`, `type`, `source` and `target`, which merged distinct elements that share a name ([#492](https://github.com/localgod/tsarchi/issues/492)).

### Removed

- ⚠️ `generateViewFromElements()`, `createViewByElementType()` and `createViewByFolder()` are removed. Laying out a view is not part of the ArchiMate exchange format, and tsarchi only loads, edits and saves models. Build views with `createView()`, `addDiagramObject()` and `addGroup()` with explicit bounds, and `addConnection()`; `findElementsByType()` and `findElementsByFolder()` still find the elements to place ([#492](https://github.com/localgod/tsarchi/issues/492)).
- ⚠️ Short relationship names such as `Flow` are no longer accepted by `upsertRelationship()` and `findRelationshipsBetween()`; use the full type (`FlowRelationship`). `archimateRelationshipAliasTypes`, `ArchimateRelationshipAliasType` and `resolveRelationshipType()` are removed ([#492](https://github.com/localgod/tsarchi/issues/492)).
- ⚠️ `TsArchi.load()` and `TsArchi.save()`, which read and wrote the raw XML-shaped schema without validation, are removed. Use `loadModel()` and `saveModel()` ([#492](https://github.com/localgod/tsarchi/issues/492)).
- ⚠️ `Archimate.parse()` and `serialize()` are private, so the schema shape stays out of the public API. Use `Archimate.fromXml()` and `toXml()` ([#492](https://github.com/localgod/tsarchi/issues/492)).
- ⚠️ `ViewManager`, `relationshipMatrixKeys` and `relationshipsMatrix` are no longer exported. The view methods on `Archimate` and `allowedRelationshipTypes()` cover them, and `ViewManager.deleteView()` skipped the clean-up that `Archimate.deleteView()` does ([#492](https://github.com/localgod/tsarchi/issues/492)).
- ⚠️ `generateRandomId()` is private. `generateUniqueId()` returns an id that is not in use ([#492](https://github.com/localgod/tsarchi/issues/492)).

### Fixed

- `upsertElement()`, `upsertRelationship()` and `updateElement()` store copies of what they are given. `upsertElement()` used to store the caller's object and set its `id`, so passing the same object again updated the element instead of adding one, and changing the object, or a `properties`, `features` or `profiles` value passed in, changed the model without going through the API ([#492](https://github.com/localgod/tsarchi/issues/492)).

## [3.0.0] - 2026-10-05

### Changed

- ⚠️ `getView()`, `listViews()`, `createView()`, `addDiagramObject()`, `addGroup()`, `addDiagramObjectToGroup()` and `addConnection()` return copies in one shape for views loaded from a file and views built with the API: nested objects in `children`, connections in `sourceConnections` and the ids of connections ending on an object or connection in `targetConnections`, all three always present as arrays. Loaded views used to come back in the stored shape (`child`, `sourceConnection`, space-separated `targetConnections`), and changing a returned view no longer changes the model; use the view methods. The stored shape is still available through `getElement(viewId).child` ([#483](https://github.com/localgod/tsarchi/issues/483)).
- ⚠️ `ViewChild` and `ViewConnection` have every field of `Child` and `SourceConnection`. `ViewChild.type` is a `string` (it was `'Group' | 'DiagramObject' | 'Note'`), `children`, `sourceConnections` and `targetConnections` are required, `ViewConnection.type` is a `string` and `View.children` is required ([#483](https://github.com/localgod/tsarchi/issues/483)).
- Views built with the API are stored like views loaded from a file, so the model holds one shape of diagram children ([#483](https://github.com/localgod/tsarchi/issues/483)).
- `Meaning` and `Value` are motivation elements, as in Archi (and ArchiMate since 3.1): `upsertElement()` files new ones in the Motivation folder instead of Business, and `updateElement()` moves an element changed to either type there. They move from `archimateBusinessElementTypes` and `ArchimateBusinessElementType` to `archimateMotivationElementTypes` and `ArchimateMotivationElementType`. Elements already in a file stay in the folder they were loaded from ([#474](https://github.com/localgod/tsarchi/issues/474)).
- `deleteFolder()` deletes the elements, relationships or views in a folder in one pass instead of one at a time, and `generateViewFromElements()`, `createViewByElementType()` and `createViewByFolder()` collect the model's ids once instead of for every new id. On a model with 10,000 elements and 20,000 relationships, deleting a folder of 1,000 elements takes about 8 ms instead of 1 s, and a view of 1,000 elements about 30 ms instead of 140 ms. Deleting an element or relationship finds the relationships attached to it in a single pass.

### Fixed

- The view methods work on views loaded from a file: `addConnection()` no longer throws `targetConnections.push is not a function` when the target already has connections, objects nested in a group or another object are found by `addConnection()`, `addDiagramObjectToGroup()` and `updateDiagramObjectStyle()`, and an object added to a loaded group is seen by `validateModel()`, `hasId()` and the delete operations together with the objects loaded with it ([#483](https://github.com/localgod/tsarchi/issues/483)).
- Character references are read as the characters they stand for and written so that Archi reads them back. `&#xD;`, which Archi writes in multi-line documentation saved on Windows, and `&#x9;`/`&#xA;` in names and other attribute values were kept as text and saved as `&amp;#xD;`, which grew with every save. Literal line breaks and attribute whitespace are read as an XML parser reads them (`\r\n` in text is a line break, a tab in an attribute value is a space) ([#485](https://github.com/localgod/tsarchi/issues/485)).
- Leading and trailing whitespace is kept on load and save, as Archi writes it: names, property keys and values, documentation, a note's content and the model's purpose used to be trimmed (`name=" A "` was read as `"A"`), and whitespace-only documentation was dropped ([#481](https://github.com/localgod/tsarchi/issues/481)).
- Text that looks like a number or boolean is kept as written on load and save: `<documentation>1.50</documentation>` used to be read as the number `1.5` (and `0x1A` as `26`, `true` as a boolean) and saved changed. This affected the documentation of elements, relationships, views, folders, diagram objects and connections, a note's content, and the model's purpose. Element and folder `documentation` are now always strings, also when `parse()` is given a schema read with fast-xml-parser's defaults ([#478](https://github.com/localgod/tsarchi/issues/478)).
- Views built with `createView()`, `addDiagramObject()`, `addGroup()`, `addDiagramObjectToGroup()` and `addConnection()` (or `generateViewFromElements()`) are saved completely. Diagram objects inside a group and every connection added with `addConnection()` used to be missing from `toXml()`, and an object's `targetConnections` is now written as space-separated ids, as Archi does ([#477](https://github.com/localgod/tsarchi/issues/477)).
- `updateElement()` updates an element or relationship of a type tsarchi does not know (such as `archimate:Bogus1`, kept from the file since 2.1) in place instead of throwing `Unknown element type`. Changing an element to an unknown type still throws. An element whose type is unchanged now stays in the folder it was loaded from, instead of moving to the default folder for its type ([#467](https://github.com/localgod/tsarchi/issues/467)).

## [2.2.0] - 2026-10-03

### Added

- `upsertElement()` returns the inserted or updated element, as stored in the model, instead of `void` ([#460](https://github.com/localgod/tsarchi/issues/460)).

### Changed

- `updateElement()` removes a field whose key is set to `undefined` in the patch, as `updateFolder()` does, so an optional field such as `documentation`, `properties` or `features` can be removed and a name can be cleared (`name: undefined` makes it empty). Keys left out are still unchanged, and `id` and `type` are kept. A patch that set keys to `undefined` used to leave those fields unchanged ([#454](https://github.com/localgod/tsarchi/issues/454)).
- A model loaded without a `name` attribute has an empty name (`getName()` returns `''`) instead of `'Unnamed Model'`, so saving it no longer adds a name it did not have ([#456](https://github.com/localgod/tsarchi/issues/456)).

### Fixed

- `deleteElement()` removes the relationships it deletes along with an element from the nested folders that list them, and `deleteView()` (on `Archimate` or `ViewManager`) removes the view from its nested folder, so `getFolders()` no longer reports ids of deleted relationships and views. `deleteFolder()` is fixed along with them ([#459](https://github.com/localgod/tsarchi/issues/459)).
- `upsertElement()` no longer writes `Added element …` or `Updated element …` to the console ([#460](https://github.com/localgod/tsarchi/issues/460)).
- A model with an empty name is saved without a `name` attribute on `<archimate:model>` instead of with `name=""`, as Archi does ([#456](https://github.com/localgod/tsarchi/issues/456)).
- An element or relationship with an empty name is saved without a `name` attribute instead of with `name=""`, as Archi does: Archi does not write an empty name. An element or relationship loaded without a `name` attribute now has `name: ''` instead of `undefined`, matching its `string` type ([#455](https://github.com/localgod/tsarchi/issues/455)).

## [2.1.0] - 2026-10-03

### Added

- `validateModel()` reports an element or relationship without an `xsi:type` with the new `missing-type` error code. Such elements used to be saved with an invented `xsi:type="archimate:Unknown"`, and are now saved without one ([#449](https://github.com/localgod/tsarchi/issues/449)).

### Changed

- `unknown-type` is a warning instead of an error, so a model with element or relationship types tsarchi does not know (from a newer Archi or a plugin) can be saved with `toXml()`, and those elements and relationships are written back unchanged. Namespace declarations on folders, elements, relationships, diagram children and view connections are kept on save, so a prefixed type such as `vendor:Widget` stays bound. `upsertElement()` and `upsertRelationship()` still throw for an unknown type ([#449](https://github.com/localgod/tsarchi/issues/449)).

### Fixed

- `<bounds>` keeps the attributes Archi omits. Archi does not write `x`/`y` when they are 0 or `width`/`height` when they are -1 (its defaults), and saving used to add `x="0" y="0"`. Missing attributes now load as those defaults, so a missing `width` or `height` loads as -1 instead of 0, and attributes equal to a default are no longer written ([#450](https://github.com/localgod/tsarchi/issues/450)).

## [2.0.0] - 2026-10-02

### Added

- `Archimate.getFolders(folderKey)` returns the nested folders of a top-level folder, and the new `Folder` interface describes them. Top-level folders in `Model` now share the `ModelFolder` interface, which adds optional `documentation`, `properties` and `folders`.
- Sketch (`SketchModel`) and canvas (`CanvasModel`) views are recognised as view types, so models containing them validate and can be saved ([#382](https://github.com/localgod/tsarchi/issues/382)). Canvas types are stored without their `canvas:` prefix (`CanvasModel`, `CanvasModelBlock`, ...) and get it back on save, and `xmlns:canvas` is declared when canvas views are added to a model that lacks it.
- Diagram children now keep the style and content Archi writes for ArchiMate, sketch and canvas views: `lineColor`, `lineWidth`, `font`, `fontColor`, `alpha`, `textPosition`, `borderType`, `borderColor`, `imagePath`, `imagePosition`, `locked`, `hintTitle`, `hintContent`, `content`, `notes`, properties and features.
- View connections now keep `name`, the line style (`type` attribute, exposed as `lineStyle`), font, line and text attributes, `locked`, documentation, bendpoints, properties and features.
- Views keep their `viewpoint`, `background` and `connectionRouterType` attributes.
- Load and save keep the remaining content Archi writes in its test models ([#386](https://github.com/localgod/tsarchi/issues/386)): the model `<purpose>` (new `getPurpose()` / `setPurpose()`), `accessType` on access relationships (`Element.accessType`, also accepted by `upsertRelationship`), the alternate figure of a diagram object (`type` attribute, exposed as `Child.figure`), and the view a `DiagramModelReference` points to (`Child.model`).
- View connections expose the label settings Archi stores as `<feature>` entries as typed properties: `SourceConnection.nameVisible` and `SourceConnection.textRelativePosition`. They are read from a connection's features, and saved back as features in place, with `SourceConnection.features` keeping every feature in file order ([#419](https://github.com/localgod/tsarchi/issues/419)).
- Model-level properties, metadata and specializations are kept on load and save ([#410](https://github.com/localgod/tsarchi/issues/410)). New `getProperties()` / `setProperties()`, `getMetadata()` / `setMetadata()` and `getProfiles()` / `getProfile()` / `setProfiles()` on `Archimate`, and a new `Profile` interface. Elements and relationships keep the profiles applied to them (`Element.profiles`), and `validateModel()` reports a reference to a profile that does not exist with the new `element-missing-profile` code. Other attributes and child elements of `<archimate:model>` that tsarchi does not map, such as model features, are written back unchanged.
- Folders (top-level and nested), elements, relationships and views keep their `<feature>` entries on load and save, as a new `features` map on `Element`, `Folder`, `ModelFolder` and `View` ([#422](https://github.com/localgod/tsarchi/issues/422)). Attributes and child elements that tsarchi does not map on these nodes, and on diagram children and view connections, are kept in a new `unrecognized` field and written back unchanged.
- `Archimate.getFolder(folderKey)` returns the id, name, documentation, properties and features of a top-level folder, as a new `ModelFolderDetails` type, and `Archimate.updateFolder(folderKey, patch)` changes them ([#425](https://github.com/localgod/tsarchi/issues/425)).
- `Archimate.getFolderById(folderId)` and `Archimate.updateFolderById(folderId, patch)` read and change the name, documentation, properties and features of any folder by id, nested at any depth or top-level, as a new `FolderDetails` type. They follow the semantics of `getFolder` / `updateFolder` ([#428](https://github.com/localgod/tsarchi/issues/428)).
- `Archimate.createFolder(parentFolderId, details)`, `moveFolder(folderId, parentFolderId)`, `deleteFolder(folderId)` and `moveElementToFolder(elementId, folderId)` create, move and delete nested folders and move elements, relationships and views between folders. Moves stay within one top-level folder, as in Archi, and deleting a folder deletes its content like `deleteElement` and `deleteView` do ([#429](https://github.com/localgod/tsarchi/issues/429)).
- `validateModel()` checks relationships that have another relationship as their source or target against Archi's relationships matrix, and reports a disallowed combination with the new `relationship-endpoint-not-allowed` code. `upsertRelationship()` throws for the same combinations. Only an association may connect an element and a relationship, except that a Grouping, Location or Plateau may also aggregate or compose a relationship. A relationship may not connect to another relationship, to a Junction, to itself or to one of its own endpoints ([#403](https://github.com/localgod/tsarchi/issues/403)).
- `validateModel()` checks every relationship type against Archi's relationships matrix, and `upsertRelationship()` throws for a type the matrix does not allow ([#432](https://github.com/localgod/tsarchi/issues/432)). This includes Archi's Junction rules: every relationship on a Junction has the same type, except aggregation or composition from a Grouping or Location, and the relationships on either side of a Junction must be allowed between the concepts it links. New validation codes are `relationship-type-not-allowed` and `junction-relationship-type-mismatch`. The matrix is generated from Archi's `relationships.xml` by `npm run generate:relationships` and is exported as `relationshipsMatrix`, with a new `allowedRelationshipTypes(sourceType, targetType)` helper.
- `ApplicationEvent`, `Equipment` and `Product` are recognised element types, so models that contain them validate and `upsertElement()` accepts them ([#437](https://github.com/localgod/tsarchi/issues/437)).
- `Archimate.getName()` / `setName()`, `getId()` and `getVersion()` expose the model's name, id and file format version, and `Archimate.listElements()` and `listRelationships()` list every element (without relationships and views) and every relationship in the model ([#380](https://github.com/localgod/tsarchi/issues/380)).
- `Archimate.fromXml(text)` loads a model from the text of an `.archimate` file and `archimate.toXml()` returns it as text, so models can be loaded and saved without a file path. `toXml()` validates the model first, as saving does. Loading failures throw the new `ArchimateParseError`, whose `kind` is `not-xml` (with `line` and `column`), `not-archimate` or `invalid-structure` (with the underlying error as `cause`). `TsArchi` uses the same code ([#379](https://github.com/localgod/tsarchi/issues/379)).

### Changed

- ⚠️ `TsArchi` moved from `tsarchi` to the new `tsarchi/node` entry point (`import { TsArchi } from "tsarchi/node"`), so the `tsarchi` entry point no longer imports `fs/promises` and can be bundled for the browser. The package is marked `"sideEffects": false` so bundlers can tree-shake it ([#378](https://github.com/localgod/tsarchi/issues/378)).
- `chalk` moved from `dependencies` to `devDependencies`, as only the round-trip scripts in `tests/` use it, so installing `tsarchi` no longer installs `chalk`. A test checks that the runtime dependencies are exactly the packages `src/` imports ([#446](https://github.com/localgod/tsarchi/issues/446)).
- ⚠️ `TsArchi.load()` and `loadModel()` throw instead of logging the error and returning `{}` or an empty model: an `ArchimateParseError` for text that is not an Archi model, and the read error for a file that cannot be read. `load()` now returns `Promise<Schema>`. XML that is not well-formed is now rejected; before, the check never failed. `loadModel()` replaces the model that `getModel()` returns with a new `Archimate` instead of loading into the existing one ([#379](https://github.com/localgod/tsarchi/issues/379)).
- ⚠️ Internal helpers are no longer part of the public API ([#395](https://github.com/localgod/tsarchi/issues/395)). `Parser`, `Serializer`, `BoundsMapper`, `SourceConnectionMapper` and `DiagramAttributeMapper` (with its attribute tables) moved to `src/internal/`, which the generated index skips. Use `Archimate` and `TsArchi` to load and save models. The unused `sketchModelChildTypes` / `SketchModelChildType` exports are removed.
- ⚠️ The relationship type lists are the relationship types Archi writes ([#439](https://github.com/localgod/tsarchi/issues/439)). `UsedByRelationship` (ArchiMate 2, which Archi converts to `ServingRelationship` on load), `RepresentationRelationship` and `MaterialRelationship`, which Archi never writes, are removed from `archimateRelationshipTypes` and `ArchimateRelationshipType`, so a model that contains them reports `unknown-type`. The short names in `archimateRelationshipAliasTypes` (`Flow`, `Serving`, ...) are no longer model types: they are removed from `archimateModelTypes`, `ArchimateModelType`, `elementTypeToFolderKey` and `Relationship['type']`. `upsertRelationship()` and `findRelationshipsBetween()` still accept them, and `upsertRelationship()` stores the full type, so models no longer save with an `xsi:type` Archi cannot load. `UsedBy` is no longer a short name, and `Access` and `Assignment` are new ones. The new `resolveRelationshipType()` turns a short name into the full type.
- ⚠️ The element type lists are the element types Archi writes ([#437](https://github.com/localgod/tsarchi/issues/437)). `Stage`, `Actor`, `BusinessProduct` and `TechnologyObject`, which Archi never writes, are removed from the exported lists and from `ArchimateElementType`. `Material` is removed from `archimateRelationshipAliasTypes` and `ArchimateRelationshipAliasType`: it clashed with the `Material` element, and `upsertElement()` put Material elements in the Relations folder.
- ⚠️ `ValidationIssue` has a new required `severity` field (`'error' | 'warning'`, type `ValidationSeverity`). `assertValidModel()`, and so saving, now fails only on errors, and `ArchimateValidationError.issues` holds only the errors. `missing-name`, `relationship-endpoint-not-allowed`, `relationship-type-not-allowed` and `junction-relationship-type-mismatch` are warnings, because Archi opens and saves such models ([#398](https://github.com/localgod/tsarchi/issues/398)).
- ⚠️ `Junction` moved from `archimateRelationshipTypes` / `ArchimateRelationshipType` to the new `archimateConnectorTypes` / `ArchimateConnectorType`, which is part of `ArchimateElementType`. New junctions are placed in the `other` folder, as Archi does, and `upsertRelationship` no longer accepts `Junction` as a relationship type ([#397](https://github.com/localgod/tsarchi/issues/397)).
- ⚠️ `View.background` is now a `number`, matching `Element.background` and the integer Archi writes; `createView()` takes `background` as a number too ([#393](https://github.com/localgod/tsarchi/issues/393)).
- ⚠️ `'Diagram'` is no longer in `archimateViewTypes` / `ArchimateViewType`, as Archi never writes it, and `View['type']` is now `ArchimateViewType`. `getView()` returns `null` and `listViews()` skips elements in the Views folder whose type is not a view type, instead of returning them as views. The new `isArchimateViewType()` type guard checks a type ([#394](https://github.com/localgod/tsarchi/issues/394)).
- ⚠️ `upsertElement` matches on `id` when one is given, like `upsertRelationship`, instead of on `name` + `type`. Without an `id`, only named elements are matched by `name` + `type`, so unnamed elements such as junctions are always added instead of being merged into the first one. It throws when the given `id` is already used by something other than an element in the target folder ([#414](https://github.com/localgod/tsarchi/issues/414)).
- `View.type` now also allows `'SketchModel'` and `'CanvasModel'`, and `getView()` reports the actual view type.
- `Child.sourceConnection` is now typed `SourceConnection | SourceConnection[]`, matching the XML when a diagram child has several connections. Code that reads it as a single object must handle the array case.
- `SourceConnection.archimateRelationship` is now optional, since note and sketch connections have no underlying relationship.
- The schema `Model` interface now extends a new `ModelAttributes` interface, which accepts any `@_xmlns:*` namespace attribute.
- ⚠️ The schema `Model.folder` is now typed `Folder | Folder[]`, matching what fast-xml-parser returns for a model with one top-level folder. `serialize()` still writes an array, but code that reads `folder` from a parsed file must handle the single-object case ([#434](https://github.com/localgod/tsarchi/issues/434)).
- The npm package contains only the compiled library (`dist/src`). The compiled round-trip test scripts and examples are no longer published.

### Fixed

- Loading a model with a single top-level `<folder>` no longer throws `folder?.find is not a function` ([#434](https://github.com/localgod/tsarchi/issues/434)).
- Diagram children expose the style settings Archi stores as `<feature>` entries as typed properties: `lineAlpha`, `gradient`, `iconVisible`, `iconColor`, `deriveElementLineColor` and `lineStyle`. They are read from the features of files written by Archi, and saved as `<feature name="…" value="…"/>` in place of the previous XML attributes, which Archi ignores. Clearing one of these properties removes its feature, and `Child.features` keeps every feature in file order ([#391](https://github.com/localgod/tsarchi/issues/391)).
- `listViews()` returns sketch and canvas views too, matching `getView()`. Pass `{ type: 'ArchimateDiagramModel' }` to list only ArchiMate views, as before ([#416](https://github.com/localgod/tsarchi/issues/416)).
- `getView()` and `listViews()` return a view's `viewpoint`, `background` and `connectionRouterType` ([#393](https://github.com/localgod/tsarchi/issues/393)).
- `createView()` and `generateViewFromElements()` store the `viewpoint` and `background` they are given, so they are saved. Adding diagram objects, groups or connections to a view, or restyling them, no longer drops these attributes from the view ([#392](https://github.com/localgod/tsarchi/issues/392)).
- OR junctions stay OR junctions: the junction `type` attribute (`type="or"`) is kept on load and save, exposed as `Element.junctionType`. Junctions without it are AND junctions, Archi's default, and are still saved without the attribute ([#402](https://github.com/localgod/tsarchi/issues/402)).
- Deleting an element now removes its diagram objects at any nesting depth, including objects nested in other diagram objects, together with the objects nested in them, every connection from or to anything removed, and every `targetConnections` reference to those connections. Before, only objects at the top level or in a `Group` were removed, and `validateModel()` reported `diagram-object-missing-element` for the rest ([#407](https://github.com/localgod/tsarchi/issues/407)).
- Deleting a view now also removes the diagram model references to it in other views, at any nesting depth, together with the connections attached to them and every `targetConnections` reference to those connections, as Archi does. `validateModel()` reports a reference to a view that does not exist with the new `diagram-reference-missing-view` code ([#409](https://github.com/localgod/tsarchi/issues/409)).
- Relationships can use another relationship as their source or target, as ArchiMate 3 allows: `validateModel()` no longer reports `relationship-missing-source` / `relationship-missing-target` for them, and `upsertRelationship` accepts them. Views are no longer accepted as relationship endpoints. Deleting an element or relationship also removes relationships attached to the removed relationships ([#383](https://github.com/localgod/tsarchi/issues/383)).
- View connections drawn onto other connections are no longer lost: nested `sourceConnection`s and a connection's `targetConnections` are loaded and saved in place (`SourceConnection.sourceConnection`, `SourceConnection.targetConnections`). `validateModel()` checks connection endpoints against both diagram objects and connections, so it no longer reports `view-connection-missing-target` / `view-target-connection-missing-source` for them ([#384](https://github.com/localgod/tsarchi/issues/384)).
- Deleting a relationship now also removes its view connections in models loaded from a file, including connections nested in diagram objects or in other connections and connections drawn onto a removed connection. Every `targetConnections` reference to a removed connection is dropped, keeping the other ids in a space-separated list ([#405](https://github.com/localgod/tsarchi/issues/405)).
- Relationships can use a junction as their source or target: `upsertRelationship` no longer throws `Relationship target element ... not found` for junction endpoints ([#397](https://github.com/localgod/tsarchi/issues/397)).
- `Location` and `Grouping` are recognised element types in the `other` folder, so models using them no longer fail validation with `unknown-type`. They are exported as `archimateOtherElementTypes` / `ArchimateOtherElementType` and included in `ArchimateElementType` ([#381](https://github.com/localgod/tsarchi/issues/381)).
- Nested folders are no longer dropped. Their elements are loaded into the top-level folder's `elements` list, and the folders are saved back in place with their name, id, documentation and properties ([#376](https://github.com/localgod/tsarchi/issues/376)).
- Top-level folders keep their name and documentation on save instead of being reset to the default name.
- `validateModel()` no longer reports `missing-name` for relationships and junctions, which Archi saves without a name by default, so models with unnamed relationships can be saved ([#377](https://github.com/localgod/tsarchi/issues/377)).
- Parsing no longer throws on view connections without `xsi:type` (as written by Archi in sketch and canvas models). They default to `Connection` and are saved without the attribute ([#375](https://github.com/localgod/tsarchi/issues/375)).
- Diagram children with multiple `sourceConnection` entries are now parsed and serialized.
- Space-separated `targetConnections` are validated as individual connection ids.
- Saving keeps every namespace declaration on the model root (such as `xmlns:canvas`), and `xsi:type` values keep the prefix they were loaded with instead of being written as `archimate:canvas:...` ([#387](https://github.com/localgod/tsarchi/issues/387)).

## [1.0.3] - 2026-07-24

### Added

- `Archimate.getElement()`, `findElementsByName()`, `findElementsByType()`, `findElementsByFolder()`, `updateElement()` and `deleteElement()` read, change and delete elements.
- `Archimate.upsertRelationship()`, `getRelationship()`, `findRelationshipsForElement()`, `findRelationshipsBetween()` and `deleteRelationship()` work with relationships, described by a new `Relationship` interface. `upsertRelationship()` also accepts short type names such as `Flow`.
- Views can be created and edited: `createView()`, `getView()`, `listViews()`, `addDiagramObject()`, `addGroup()`, `addDiagramObjectToGroup()`, `addConnection()`, `updateDiagramObjectStyle()` and `deleteView()`, and views can be generated with `generateViewFromElements()`, `createViewByElementType()` and `createViewByFolder()`. New `View` and `ViewChild` interfaces describe them.
- `Archimate.validateModel()` returns a `ValidationIssue` for each duplicate or missing id, missing name, unknown type, and relationship, diagram object or view connection that refers to something missing. `assertValidModel()` throws an `ArchimateValidationError` holding them.
- `Archimate.hasId()` and `generateUniqueId()`, for ids that do not collide with ids already in the model.
- Typed lists of ArchiMate types per layer (`archimateBusinessElementTypes`, ..., `archimateRelationshipTypes`, `archimateViewTypes`, `archimateModelTypes`), the matching types (`ArchimateElementType`, `ArchimateRelationshipType`, `ArchimateModelType`, ...) and `isArchimateModelType()`.
- `TsArchi.getModel()` returns the loaded `Archimate` model.

### Changed

- ⚠️ `Archimate.addElement()` is replaced by `upsertElement()`, which updates the element with the same name and type when there is one, merging its properties, instead of adding a duplicate. It generates an id when none is given, and throws for an unknown type instead of logging a warning and skipping the element. `TsArchi.addElementToModel()` is removed: use `getModel().upsertElement()`.
- ⚠️ `TsArchi.saveModel()` validates the model first and throws an `ArchimateValidationError` instead of saving an invalid model.
- ⚠️ The `tsarchi` command-line tool and the `commander` dependency are removed. The sample it ran is now `examples/sample01.mts`.
- `Archimate.parse()` and `serialize()` are typed with the `Schema` interface instead of `object`.

### Fixed

- Importing the package no longer runs the command-line tool, which read the process arguments and exited when `-i` and `-o` were missing.
- Diagram children without `<bounds>` load with zero bounds instead of throwing.
- `TsArchi.loadModel()` keeps an empty model and logs a warning when the file is not an Archi model.

## [1.0.2] - 2025-08-13

### Added

- The package is published as compiled ES modules with TypeScript declarations, with a single entry point: `import { Archimate, TsArchi } from "tsarchi"`.
- `Archimate.addElement()` adds an element to the folder for its type, `findElementInFolderByName()` finds an element by name, and `generateRandomId()` is public. `TsArchi.addElementToModel()` adds an element to the loaded model.
- `folderType` and `elementTypeToFolderKey` map folders to their names and element types to their folders.
- The `sync` script is published as a `tsarchi` command-line tool. Its `bin` entry points to a file that is not in the package.

## [1.0.1] - 2025-08-12 [YANKED]

Unpublished from npm. Its changes were released in 1.0.2.

## [1.0.0] - 2025-06-03

### Added

- `Archimate.parse()` loads a parsed `.archimate` file (folders, elements, properties, diagram children with their bounds and source connections) and `serialize()` builds it back.
- `TsArchi` reads and writes `.archimate` files with `load()`, `loadModel()`, `saveModel()` and `save()`.
- A `sync` command-line script that loads a model from `-i` and saves it to `-o`.
- The package contains the TypeScript sources only, without compiled JavaScript.

[Unreleased]: https://github.com/localgod/tsarchi/compare/6.1.0...HEAD
[6.1.0]: https://github.com/localgod/tsarchi/compare/6.0.0...6.1.0
[6.0.0]: https://github.com/localgod/tsarchi/compare/5.0.0...6.0.0
[5.0.0]: https://github.com/localgod/tsarchi/compare/4.5.0...5.0.0
[4.5.0]: https://github.com/localgod/tsarchi/compare/4.4.0...4.5.0
[4.4.0]: https://github.com/localgod/tsarchi/compare/4.3.0...4.4.0
[4.3.0]: https://github.com/localgod/tsarchi/compare/4.2.0...4.3.0
[4.2.0]: https://github.com/localgod/tsarchi/compare/4.1.0...4.2.0
[4.1.0]: https://github.com/localgod/tsarchi/compare/4.0.0...4.1.0
[4.0.0]: https://github.com/localgod/tsarchi/compare/3.0.0...4.0.0
[3.0.0]: https://github.com/localgod/tsarchi/compare/2.2.0...3.0.0
[2.2.0]: https://github.com/localgod/tsarchi/compare/2.1.0...2.2.0
[2.1.0]: https://github.com/localgod/tsarchi/compare/2.0.0...2.1.0
[2.0.0]: https://github.com/localgod/tsarchi/compare/1.0.3...2.0.0
[1.0.3]: https://github.com/localgod/tsarchi/releases/tag/1.0.3
[1.0.2]: https://github.com/localgod/tsarchi/releases/tag/1.0.2
[1.0.1]: https://github.com/localgod/tsarchi/tree/1.0.1
[1.0.0]: https://github.com/localgod/tsarchi/releases/tag/1.0.0
