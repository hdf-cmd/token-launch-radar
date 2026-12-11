// Token launch radar entry point (Node 22, standard library only).
//
// Reads the sealed snapshot (default /input/snapshot.json, or --input
// <file|dir>), builds the ranked pre-token board with lib/model.ts, and
// writes into the output directory (default /output, or --output /
// MAKEFUN_OUTPUT_DIR):
//   board.json    the ranked board the gate checks
//   dashboard/    copied from this repository, plus zdata.js written
//                 into it (window.RADAR_DATA; the name sorts last so
//                 the dossier text shows the page code before data)
//   screenshots/  copied from this repository
//   dossier.json  written last with the vendored buildDossier, so the
//                 scorer's rebuild matches byte for byte
//
// The program is deterministic: no clock, no randomness, no locale
// formatting; two runs write identical bytes.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4194304 };
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function flagValue(name: string, fallback: string): string {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === `--${name}` && i + 1 < argv.length) return argv[i + 1]!;
    if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3);
  }
  return fallback;
}

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = flagValue('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory>`);
}
const outDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snapshot);
const issue = boardIssue(radar.rows, snapshot);
if (issue !== null) fail(`the model produced a board the gate refuses: ${issue}`);
if (radar.watchlist_covered !== radar.watchlist_total) {
  fail(`watchlist coverage ${radar.watchlist_covered}/${radar.watchlist_total} is incomplete`);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: radar.rows })}\n`);

function copyPlainFiles(fromDir: string, toDir: string, label: string): string[] {
  if (!existsSync(fromDir)) fail(`${label}/ is missing from the repository`);
  mkdirSync(toDir, { recursive: true });
  const names = readdirSync(fromDir).filter((n) => !n.startsWith('.')).sort();
  const copied: string[] = [];
  for (const name of names) {
    const source = join(fromDir, name);
    if (!statSync(source).isFile()) continue;
    if (!PLAIN_NAME.test(name)) fail(`${label}/${name}: file names are letters, digits and . _ -, 1-128 characters`);
    copyFileSync(source, join(toDir, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyPlainFiles(join(repoRoot, 'dashboard'), join(outDir, 'dashboard'), 'dashboard');
if (!dashFiles.includes('index.html')) fail('dashboard/index.html is missing');
writeFileSync(join(outDir, 'dashboard', 'zdata.js'), dataScript(radar));
dashFiles.push('zdata.js');
const shots = copyPlainFiles(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), 'screenshots');
if (shots.length !== 3) fail(`screenshots/ holds ${shots.length} images: hand in exactly 3 (board, detail, filtered)`);

// Dossier last: it is rebuilt by the scorer from dashboard/ + screenshots/.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS }),
);

process.stdout.write(
  `token radar: scanned ${radar.scanned} protocols (${radar.trading_count} already trading, ${radar.accounting.products} traded-token products excluded), ` +
    `ranked ${radar.rows.length} genuine pre-token rows, watchlist ${radar.watchlist_covered}/${radar.watchlist_total}\n` +
    `token radar: wrote board.json, dashboard/ (${dashFiles.length} files incl. zdata.js), screenshots/ (${shots.length} images), dossier.json into ${outDir}\n`,
);
