// Dawn FC — hand-in program for make.fun's "Make the best soccer game" bounty.
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; it plays offline with no network requests). This program
// does the hand-in: it copies game/ and screenshots/ next to this file into
// the output directory and writes dossier.json there with buildDossier from
// the kit's vendored library, so the judge reads exactly the files the
// sealed scorer re-checks.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Local play: node serve.ts   (then open http://localhost:8080)

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Mirror the entry payload into the output directory.
mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// Caps the sealed scorer enforces; passing them here makes a local run fail
// the same way the gate would instead of failing silently at grading time.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
  console.log('dossier.json written');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; list every problem so one local
  // run shows all the fixes needed.
  console.error(refusalReport(outDir, caps, err));
  process.exitCode = 1;
}

/** Every cap or rule the output tree breaks, one line each. */
function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const num = (v: number): string => v.toLocaleString('en-US');
  const isDir = (p: string): boolean => {
    try { return lstatSync(p).isDirectory(); } catch { return false; }
  };
  const readDir = (p: string, shown: string) => {
    try { return readdirSync(p, { withFileTypes: true }); }
    catch { problems.push(`dossier: ${shown} cannot be read`); return []; }
  };

  // Walk game/ the way buildDossier does: count entries, sum file sizes,
  // flag links, over-long paths, and a missing or oversized index.html.
  const gameDir = join(dir, 'game');
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDir(gameDir)) {
    problems.push('dossier: game/ is missing or not a directory');
  } else {
    const files: { path: string; bytes: number }[] = [];
    let entries = 0;
    let sawIndexDir = false;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of readDir(rel === '' ? gameDir : join(gameDir, rel), rel === '' ? 'game/' : `game/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        if (Buffer.byteLength(path) > maxPath) {
          problems.push(`dossier cap: game/${path} path is ${num(Buffer.byteLength(path))} bytes (max ${num(maxPath)})`);
        }
        entries++;
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) { if (path === 'index.html') sawIndexDir = true; stack.push(path); }
        else if (st.isFile()) files.push({ path, bytes: st.size });
        else problems.push(`dossier: game/${path} is a symbolic link or special file`);
      }
    }
    if (entries > maxEntries) problems.push(`dossier cap: game/ has ${num(entries)} entries (max ${num(maxEntries)})`);
    const total = files.reduce((s, f) => s + f.bytes, 0);
    if (total > maxBytes) problems.push(`dossier cap: game/ files total ${num(total)} bytes (max ${num(maxBytes)})`);
    const index = files.find((f) => f.path === 'index.html');
    if (sawIndexDir) problems.push('dossier: game/index.html is a directory, not the page');
    else if (!index) problems.push('dossier: game/index.html is missing');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) problems.push(`dossier cap: game/index.html is ${num(index.bytes)} bytes (max ${num(INDEX_HTML_MAX_BYTES)})`);
  }

  // Screenshots: 1-4 plain PNG/JPEG files, each within the byte cap.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = readDir(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) problems.push('dossier: screenshots/ holds no image');
    if (shots.length > maxShots) problems.push(`dossier cap: screenshots/ has ${num(shots.length)} files (max ${num(maxShots)})`);
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const p = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`dossier: screenshots/${name} has an invalid name`);
      const size = lstatSync(p).size;
      if (size > maxShotBytes) problems.push(`dossier cap: screenshots/${name} is ${num(size)} bytes (max ${num(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try { readSync(fd, head, 0, 8, 0); } finally { closeSync(fd); }
      if (!head.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }
  return problems;
}

/** The stderr report printed when buildDossier refuses the entry. */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let problems: string[] = [];
  try { problems = collectRefusals(dir, caps); } catch { /* fall through to buildDossier's own words */ }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length} reason${problems.length === 1 ? '' : 's'}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
