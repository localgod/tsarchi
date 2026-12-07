import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Archimate } from '../src/Archimate.mjs';
import { loadModel, saveModel } from '../src/node/ModelFiles.mjs';
import { exportCsv, importCsv } from './csv.mjs';
import type { CsvFiles } from './csv.mjs';

const usage = `Usage:
  node sample03.mjs export -i <model.archimate> -d <directory> [--prefix <prefix>] [--delimiter , | ; | tab]
  node sample03.mjs import -d <directory> [--prefix <prefix>] [-i <model.archimate>] -o <output.archimate>

Export writes <prefix>elements.csv, <prefix>relations.csv and <prefix>properties.csv, as Archi does.
Import reads those of them that exist into the input model, or into a new model when -i is left out.`;

const fileNames = (prefix: string) => ({
  elements: `${prefix}elements.csv`,
  relations: `${prefix}relations.csv`,
  properties: `${prefix}properties.csv`,
});

// Simple argument parser
function parseArgs() {
  const [command, ...args] = process.argv.slice(2);
  const options: Record<string, string> = {};
  const names: Record<string, string> = {
    '-i': 'input',
    '-o': 'output',
    '-d': 'directory',
    '--prefix': 'prefix',
    '--delimiter': 'delimiter',
  };
  for (let i = 0; i < args.length; i++) {
    const name = names[args[i]] ?? args[i].replace(/^--/, '');
    if (i + 1 < args.length) options[name] = args[++i];
  }
  const valid =
    options.directory &&
    ((command === 'export' && options.input) || (command === 'import' && options.output)) &&
    [undefined, ',', ';', 'tab'].includes(options.delimiter);
  if (!valid) {
    console.error(usage);
    process.exit(1);
  }
  return {
    command,
    input: options.input,
    output: options.output,
    directory: options.directory,
    prefix: options.prefix ?? '',
    delimiter: options.delimiter,
  };
}

async function main() {
  const options = parseArgs();
  console.log('TSArchi Sample 03: CSV export and import');
  const files = fileNames(options.prefix);

  if (options.command === 'export') {
    const model = await loadModel(options.input!);
    const delimiter = options.delimiter === 'tab' ? '\t' : (options.delimiter as ',' | ';' | undefined);
    const csv = exportCsv(model, { delimiter });
    for (const key of Object.keys(files) as (keyof CsvFiles)[]) {
      const file = path.join(options.directory, files[key]);
      await writeFile(file, csv[key], 'utf8');
      console.log(`Wrote ${file}`);
    }
    return;
  }

  const model = options.input ? await loadModel(options.input) : new Archimate();
  const csv: Partial<CsvFiles> = {};
  for (const key of Object.keys(files) as (keyof CsvFiles)[]) {
    const file = path.join(options.directory, files[key]);
    if (existsSync(file)) csv[key] = await readFile(file, 'utf8');
  }
  const report = importCsv(model, csv);
  console.log(`Created ${report.created.length}, updated ${report.updated.length}`);
  await saveModel(model, options.output!);
  console.log(`Saved ${options.output}`);
}

main().catch(error => {
  console.error('Error:', error);
  process.exit(1);
});
