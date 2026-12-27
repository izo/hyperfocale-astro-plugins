/**
 * Frontières du contrat d'ingestion dans le paquet.
 *
 * - `./ingest`, `./ingest/dropbox` et `./ingest/webdav` s'importent dans un
 *   Worker : aucun module `node:*` (ni builtin nu) dans leur graphe d'imports ;
 * - l'intégration Astro (`.`) ne charge rien du contrat d'ingestion.
 *
 * Vérifié deux fois : sur les sources, et sur `dist/` (après build), où tsup a
 * pu redistribuer le code entre chunks partagés.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, relative, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf-8'));

// Imports et réexports à l'exécution — `import type` / `export type` exclus :
// TypeScript les efface.
const IMPORT = /(?:^|[;\s])(?:import|export)\s+(?!type\b)(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

// Imports statiques seulement : ce que charge l'import du module, sans `import()`.
const STATIC_IMPORT = /(?:^|[;\s])(?:import|export)\s+(?!type\b)(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+)['"]/g;

const BUILTINS = new Set(builtinModules);
const isNode = (specifier: string) => specifier.startsWith('node:') || BUILTINS.has(specifier.split('/')[0] as string);

/** Graphe d'imports relatifs depuis `entry` : fichiers atteints et spécificateurs externes. */
function graph(entry: string, resolveFile: (from: string, specifier: string) => string, pattern = IMPORT) {
  const files = new Set<string>();
  const external = new Map<string, string>();
  const visit = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    for (const match of readFileSync(file, 'utf-8').matchAll(pattern)) {
      const specifier = (match[1] ?? match[2]) as string;
      if (specifier.startsWith('.')) visit(resolveFile(file, specifier));
      else external.set(specifier, relative(ROOT, file));
    }
  };
  visit(entry);
  return { files, external };
}

const fromSource = (from: string, specifier: string) => resolve(dirname(from), specifier.replace(/\.js$/, '.ts'));
const fromDist = (from: string, specifier: string) => resolve(dirname(from), specifier);

const AGNOSTIC = ['index', 'dropbox', 'webdav'];

describe('ingest — exports du paquet', () => {
  it.each(['', '/fs', '/dropbox', '/webdav', '/icloud'])('./ingest%s est exporté avec ses types', (suffix) => {
    const file = suffix === '' ? 'index' : suffix.slice(1);
    expect(pkg.exports[`./ingest${suffix}`]).toEqual({
      types: `./dist/ingest/${file}.d.ts`,
      import: `./dist/ingest/${file}.js`,
    });
  });

  it.each(['index', 'fs', 'dropbox', 'webdav', 'icloud'])('dist/ingest/%s.js et .d.ts existent (après build)', (file) => {
    expect(existsSync(resolve(ROOT, 'dist/ingest', `${file}.js`))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/ingest', `${file}.d.ts`))).toBe(true);
  });

  it('js-yaml est une dépendance déclarée, pas une peer ni une dev', () => {
    expect(pkg.dependencies['js-yaml']).toBeDefined();
  });
});

describe('ingest — aucun module node:* hors ./ingest/fs et ./ingest/icloud', () => {
  for (const name of AGNOSTIC) {
    it(`src/ingest/${name}.ts`, () => {
      const { external } = graph(resolve(ROOT, 'src/ingest', `${name}.ts`), fromSource);
      const offenders = [...external].filter(([specifier]) => isNode(specifier) || specifier.startsWith('astro'));
      expect(offenders).toEqual([]);
    });

    it(`dist/ingest/${name}.js (après build)`, () => {
      const { external } = graph(resolve(ROOT, 'dist/ingest', `${name}.js`), fromDist);
      expect([...external].filter(([specifier]) => isNode(specifier))).toEqual([]);
    });
  }

  it('le scanner détecte bien node:* là où il y en a (ingest/fs)', () => {
    const { external } = graph(resolve(ROOT, 'src/ingest/fs.ts'), fromSource);
    expect([...external.keys()].some(isNode)).toBe(true);
  });
});

describe('ingest — zod n\'est chargé qu\'avec astroSchema', () => {
  it('src/ingest/index.ts n\'atteint pas src/schema.ts par un import statique', () => {
    const { files, external } = graph(resolve(ROOT, 'src/ingest/index.ts'), fromSource, STATIC_IMPORT);
    expect([...files].map((f) => relative(ROOT, f))).not.toContain('src/schema.ts');
    expect(external.has('zod')).toBe(false);
  });

  it('dist/ingest/index.js ne charge pas zod à l\'import (après build)', () => {
    const { external } = graph(resolve(ROOT, 'dist/ingest/index.js'), fromDist, STATIC_IMPORT);
    expect([...external.keys()].sort()).toEqual(['js-yaml']);
  });
});

describe('ingest — l\'intégration Astro n\'en charge rien', () => {
  it('src/index.ts n\'atteint aucun fichier de src/ingest/', () => {
    const { files } = graph(resolve(ROOT, 'src/index.ts'), fromSource);
    expect([...files].map((f) => relative(ROOT, f)).filter((f) => f.startsWith('src/ingest/'))).toEqual([]);
  });

  it('dist/index.js n\'atteint aucun code d\'ingestion (après build)', () => {
    const { files } = graph(resolve(ROOT, 'dist/index.js'), fromDist);
    const leaking = [...files].filter((file) => /hyperfocale\.(snapshot|changeset)/.test(readFileSync(file, 'utf-8')));
    expect(leaking.map((f) => relative(ROOT, f))).toEqual([]);
  });

  it('le bin n\'importe les commandes d\'ingestion qu\'à la demande', () => {
    const source = readFileSync(resolve(ROOT, 'src/cli/main.ts'), 'utf-8');
    expect(source).toMatch(/await import\('\.\/ingest\.js'\)/);
    const { files } = graph(resolve(ROOT, 'src/cli/init-config.ts'), fromSource);
    expect([...files].some((f) => f.includes('/ingest/'))).toBe(false);
  });
});

describe('/media et /loader (#130)', () => {
  it.each(['media', 'loader'])('./%s est exporté avec ses types', (name) => {
    expect(pkg.exports[`./${name}`]).toEqual({ types: `./dist/${name}.d.ts`, import: `./dist/${name}.js` });
  });

  it('src/media.ts : ni node:*, ni astro, ni zod — importable dans un Worker', () => {
    const { external } = graph(resolve(ROOT, 'src/media.ts'), fromSource);
    expect([...external.keys()]).toEqual([]);
  });

  it('dist/media.js : aucune dépendance externe (après build)', () => {
    const { external } = graph(resolve(ROOT, 'dist/media.js'), fromDist);
    expect([...external.keys()]).toEqual([]);
  });

  // Sur dist/ : l'exemple JSDoc de la source porte des `import` que le scanner prendrait au mot.
  // js-yaml : le lecteur de la validation, dont le loader se sert pour refuser ce que la
  // validation refuse et pour lire la date telle qu'écrite (dépendance déclarée du paquet).
  it('dist/loader.js ne dépend que de Node, d\'astro/markdown et de js-yaml (après build)', () => {
    const { external } = graph(resolve(ROOT, 'dist/loader.js'), fromDist);
    expect([...external.keys()].filter((s) => !isNode(s)).sort()).toEqual(['astro/markdown', 'js-yaml']);
  });

  it('l\'intégration Astro ne charge ni /media ni /loader', () => {
    const { files } = graph(resolve(ROOT, 'src/index.ts'), fromSource);
    const reached = [...files].map((f) => relative(ROOT, f));
    expect(reached).not.toContain('src/media.ts');
    expect(reached).not.toContain('src/loader.ts');
  });
});

describe('/i18n (#136)', () => {
  it('./i18n est exporté avec ses types', () => {
    expect(pkg.exports['./i18n']).toEqual({ types: './dist/i18n.d.ts', import: './dist/i18n.js' });
  });

  it('src/i18n.ts : ni node:*, ni astro, ni zod', () => {
    const { external } = graph(resolve(ROOT, 'src/i18n.ts'), fromSource);
    expect([...external.keys()]).toEqual([]);
  });

  it('dist/i18n.js et dist/components/runtime.js : aucune dépendance externe (après build)', () => {
    for (const file of ['dist/i18n.js', 'dist/components/runtime.js']) {
      const { external } = graph(resolve(ROOT, file), fromDist);
      expect([...external.keys()], file).toEqual([]);
    }
  });
});

describe('/delivery (profil Livraison)', () => {
  it('./delivery et ./components/poll-client sont exportés avec leurs types', () => {
    expect(pkg.exports['./delivery']).toEqual({ types: './dist/delivery.d.ts', import: './dist/delivery.js' });
    expect(pkg.exports['./components/poll-client']).toEqual({
      types: './dist/components/poll-client.d.ts',
      import: './dist/components/poll-client.js',
    });
  });

  it('src/delivery.ts et le script client : ni node:*, ni astro, ni zod — chargeables dans un Worker et un navigateur', () => {
    for (const file of ['src/delivery.ts', 'src/components/poll-client.ts']) {
      const { external } = graph(resolve(ROOT, file), fromSource);
      expect([...external.keys()], file).toEqual([]);
    }
  });

  it('dist/delivery.js et dist/components/poll-client.js : aucune dépendance externe (après build)', () => {
    for (const file of ['dist/delivery.js', 'dist/components/poll-client.js']) {
      const { external } = graph(resolve(ROOT, file), fromDist);
      expect([...external.keys()], file).toEqual([]);
    }
  });
});
