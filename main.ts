// Starfall Survey — hand-in program.
// Copies game/ and screenshots/ from this repository into the output directory
// and writes /output/dossier.json with make.fun's buildDossier, exactly as the
// scorer rebuilds it. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output. Standard library only; runs on Node 22 as-is, no build, no install.
import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const GAME_DIR = join(REPO_ROOT, 'game');
const SHOTS_DIR = join(REPO_ROOT, 'screenshots');

function requireDir(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`Starfall Survey: missing ${label} directory: ${path}`);
  }
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function handIn(): void {
  requireDir(GAME_DIR, 'game');
  requireDir(SHOTS_DIR, 'screenshots');

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  cpSync(GAME_DIR, join(OUT_DIR, 'game'), { recursive: true });
  cpSync(SHOTS_DIR, join(OUT_DIR, 'screenshots'), { recursive: true });

  const dossier = buildDossier(OUT_DIR, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);

  console.log(`dossier.json: ${dossier.length} bytes sha256 ${sha256Hex(dossier)}`);
  console.log(`hand-in complete: ${OUT_DIR}`);
}

handIn();
