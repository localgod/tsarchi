# Archi test models

Unmodified models from the [Archi](https://github.com/archimatetool/archi) test suite (MIT licensed), used to check that files produced by Archi itself can be parsed.

- `Archisurance.archimate` — `tests/com.archimatetool.testsupport/testdata/models/Archisurance.archimate`
- `test.archimate` — `tests/com.archimatetool.reports.tests/testdata/test.archimate`
- `testCopySnapshot.archimate` — `tests/com.archimatetool.editor.tests/testdata/models/testCopySnapshot.archimate`
- `testDeleteHandler.archimate` — `tests/com.archimatetool.editor.tests/testdata/models/testDeleteHandler.archimate`
- `Archisurance-xmlexchange.archimate` — `tests/org.opengroup.archimate.xmlexchange.tests/testdata/Archisurance.archimate`
- `modelimporter-test.archimate` — `tests/com.archimatetool.modelimporter.tests/testdata/test.archimate`
- `compatibility_test3.archimate` — `tests/com.archimatetool.editor.tests/testdata/models/compatibility_test3.archimate`
- `testmodel1.archimate` — `tests/com.archimatetool.editor.tests/testdata/models/testmodel1.archimate`
- `viewpoints.xml` — `com.archimatetool.model/model/viewpoints.xml` at commit `6d236081d9460f063076dbb6225f8645c5f5a7a5`, the viewpoint definitions `src/internal/viewpoints.mts` is generated from, which `tests/Viewpoints.test.mts` checks it against. Not a model.
- `csv/test1-elements.csv`, `csv/test1-relations.csv`, `csv/test1-properties.csv` — `tests/com.archimatetool.csv.tests/testdata/`, CSV files in the layout Archi exports, read by the CSV example (`tests/CsvExample.test.mts`). `.gitattributes` keeps their CRLF line breaks.
