// `npm run guides:pdf` : guides utilisateurs de chaque espace (06-IMPLEMENTATION-PLAN étape 9.8) convertis en PDF par
// LibreOffice, depuis leur source HTML (`docs/guides/*.html`) vers `docs/guides/pdf/`. Le programme LibreOffice est
// celui de `LIBREOFFICE_BIN` (même variable que le backend), sinon `soffice` du PATH : aucun chemin en dur.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = 'docs/guides';
const OUTPUT = join(SOURCE, 'pdf');
const binary = process.env.LIBREOFFICE_BIN?.trim() || 'soffice';
const guides = readdirSync(SOURCE)
  .filter((name) => name.endsWith('.html'))
  .map((name) => join(SOURCE, name));

if (guides.length === 0) {
  throw new Error(`Aucun guide HTML dans ${SOURCE}.`);
}

mkdirSync(OUTPUT, { recursive: true });
console.log(`Conversion de ${String(guides.length)} guide(s) avec ${binary}`);

const result = spawnSync(
  binary,
  ['--headless', '--convert-to', 'pdf:writer_web_pdf_Export', '--outdir', OUTPUT, ...guides],
  { stdio: 'inherit' },
);

if (result.error !== undefined || result.status !== 0) {
  throw new Error(
    `LibreOffice a échoué (${result.error?.message ?? `code ${String(result.status)}`}) : renseigner LIBREOFFICE_BIN.`,
  );
}
console.log(`Guides PDF écrits dans ${OUTPUT}`);
