// Token launch radar (token-radar-01), round 6: a Node 22 program, standard library only.
//
// It reads the sealed DefiLlama snapshot (--input <file|dir>, default /input/snapshot.json),
// prices every protocol that records no token with the model in lib/model.ts — launch value
// from the clean comps, capped at their P80 cap, times token odds from the peers' record —
// and writes the ranked board to board.json, the dashboard's data to data.js, copies
// dashboard/ and screenshots/ across, and finishes with dossier.json, built by the vendored
// make.fun library from the very outputs the scorer will rebuild it from. Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditLine, auditRadar } from './lib/audit.ts';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536; // the dossier text cap the judge reads the dashboard's source through
const SHOT_CAPS = { max: 4, max_bytes: 524_288 }; // three shots, each well under the cap
const DASH_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read `--name value` or `--name=value` from the arguments, else the fallback. */
function option(name: string, fallback: string): string {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at !== -1 && at + 1 < args.length) return args[at + 1]!;
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const inputArg = option('input', '/input');
const inputPath = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputPath)) {
  process.stderr.write(`token radar: no snapshot at ${inputPath} — pass --input <snapshot.json|dir> or mount the sealed /input\n`);
  process.exit(2);
}
const outDir = option('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: refusing to hand in a board the gate rejects: ${issue}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));
const audit = auditRadar(radar);
writeFileSync(join(outDir, 'audit.json'), `${JSON.stringify(audit, null, 2)}\n`);

/** Copy a directory tree of plainly named regular files, skipping dot names; returns the file count. */
function copyTree(from: string, to: string): number {
  if (!existsSync(from)) return 0;
  mkdirSync(to, { recursive: true });
  let count = 0;
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (statSync(src).isDirectory()) {
      count += copyTree(src, join(to, name));
    } else {
      copyFileSync(src, join(to, name));
      count += 1;
    }
  }
  return count;
}

const dashFiles = copyTree(join(root, 'dashboard'), join(outDir, 'dashboard'));
const shotDir = join(root, 'screenshots');
const shotNames = existsSync(shotDir) ? readdirSync(shotDir).filter((n) => !n.startsWith('.')) : [];
for (const name of shotNames) {
  if (!PLAIN_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name} is not a plain file name (letters, digits, . _ -, 1 to 128 characters)\n`);
    process.exit(1);
  }
}
copyTree(shotDir, join(outDir, 'screenshots'));
if (shotNames.length < 3 || shotNames.length > 4) {
  process.stderr.write(`token radar: screenshots/ holds ${shotNames.length} images — hand in 3 or 4: the board, a detail view, a filtered view\n`);
  process.exit(1);
}

// Written last, from the finished /output, so the scorer's rebuild matches byte for byte.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SHOT_CAPS, dashboard: DASH_CAPS }),
);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols read, ${snapshot.watchlist.length} on the watchlist, ` +
    `${board.length} pre-token rows ranked, ${radar.live_size} set aside in the ledger (token-bearing yardsticks and custody products)\n` +
    `token radar: wrote board.json, data.js, dashboard/ (${dashFiles} files), screenshots/ (${shotNames.length} images), dossier.json in ${outDir}\n`,
);
process.stdout.write(auditLine(audit));
