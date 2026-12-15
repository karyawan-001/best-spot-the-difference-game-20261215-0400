// Twin Pictures — entrypoint for the make.fun program harness.
//
// Running `node main.ts` copies the static game (game/) and the
// screenshots (screenshots/) into the output directory and writes
// dossier.json there, built by the vendored kit helper. The output
// directory is $MAKEFUN_OUTPUT_DIR when set, otherwise /output.
//
// The game itself needs no build step: game/index.html plus two plain
// JavaScript files (scenes.js paints the pictures, game.js runs the
// shell) play offline in a desktop browser.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps handed to buildDossier: the source text budget for the dossier's
// "## Sources" section, and the screenshot limits for this bounty
// (at most 4 images, each at most 256 KiB).
const DOSSIER_CAPS = {
  text_max_bytes: 512 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
};

function copyTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true, force: true });
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  // Build the dossier from the repository root, where game/ and
  // screenshots/ sit side by side exactly as they do in the output.
  const dossier = buildDossier(repoRoot, DOSSIER_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    'Twin Pictures: wrote game/, screenshots/ and dossier.json (' +
      dossier.length + ' bytes) to ' + outputDir,
  );
}

main();
