/**
 * Les dossiers en `_` ne se publient jamais (§4.2) — côté intégration Astro : la
 * collection du module virtuel et les globs de médias des helpers.
 *
 * La collection reste sur `glob()` : `seriesLoader` donnerait d'autres
 * identifiants, donc d'autres URL, à un corpus existant.
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { glob } from 'astro/loaders';
import type { LoaderContext } from 'astro/loaders';
import { parseFrontmatter } from 'astro/markdown';
import picomatch from 'picomatch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import hyperfocale from '../../src/index.js';
import { seriesLoader } from '../../src/loader.js';

/** Motifs `pattern:` de la collection, tels que le module virtuel les écrit. */
function virtualPattern(): string[] {
  let plugins: Array<{ load?: (id: string) => unknown }> = [];
  const setup = hyperfocale().hooks['astro:config:setup'] as (options: unknown) => void;
  setup({
    injectRoute: () => {},
    injectScript: () => {},
    updateConfig: (config: { vite?: { plugins?: typeof plugins } }) => void (plugins = config.vite?.plugins ?? plugins),
    logger: { info: () => {}, warn: () => {} },
    config: { root: new URL('file:///tmp/hyperfocale-test/') },
  });
  const source = plugins.map((p) => p.load?.('\0virtual:hyperfocale/collection')).find((s) => typeof s === 'string') as string;
  const list = /pattern: \[([^\]]+)\]/.exec(source)?.[1] as string;
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'hf-underscore-'));
  const files: Record<string, string> = {
    'a/index.md': '',
    'archives/2024/b/index.md': '',
    '_todo/index.md': '',
    'a/_brouillon/index.md': '',
    'x/_y/z/index.md': '',
    'node_modules/p/index.md': '',
    'Mes Séries/Été/index.md': '',
    'c/index.md': 'slug: autre\n',
  };
  for (const [path, extra] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), `---\ntitle: T\n${extra}---\n`);
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Identifiants qu'un loader Content Layer met au store. */
async function idsOf(loader: ReturnType<typeof glob>): Promise<string[]> {
  const ids: string[] = [];
  const context = {
    collection: 'series',
    config: { root: pathToFileURL(`${dir}/`), srcDir: pathToFileURL(`${dir}/src/`) },
    logger: { info: () => {}, warn: () => {}, error: () => {} },
    store: { get: () => undefined, set: ({ id }: { id: string }) => void ids.push(id), delete: () => {}, keys: () => [], clear: () => {} },
    parseData: async ({ data }: { data: unknown }) => data,
    renderMarkdown: async () => ({ html: '', metadata: {} }),
    generateDigest: (value: string) => value,
    entryTypes: new Map([
      ['.md', { getEntryInfo: async ({ contents }: { contents: string }) => ({ body: '', data: parseFrontmatter(contents).frontmatter }) }],
    ]),
  };
  await loader.load(context as unknown as LoaderContext);
  return ids.sort();
}

describe('collection du module virtuel', () => {
  it('écarte les dossiers en `_` et node_modules sans changer les autres identifiants', async () => {
    expect(await idsOf(glob({ pattern: virtualPattern(), base: pathToFileURL(`${dir}/`).href }))).toEqual([
      'a',
      'archives/2024/b',
      'autre',
      'mes-séries/été',
    ]);
  });

  it('`seriesLoader` donnerait d\'autres identifiants : la collection reste sur `glob()`', async () => {
    expect(await idsOf(seriesLoader({ base: dir, render: false }))).toEqual(['Mes Séries/Été', 'a', 'archives/2024/b', 'c']);
  });
});

describe('globs de médias des helpers', () => {
  const source = readFileSync(resolve(__dirname, '../../src/helpers/index.ts'), 'utf-8');
  const exclusion = '!/src/content/*/**/_*/**/*';
  const excluded = picomatch(exclusion.slice(1));

  it('les trois globs portent l\'exclusion', () => {
    expect(source.split(`'${exclusion}'`)).toHaveLength(4);
  });

  it('exclut un dossier en `_` sous une collection, pas un fichier en `_`', () => {
    for (const path of ['/src/content/series/_x/media/01.jpg', '/src/content/series/a/_x/images.json']) {
      expect(excluded(path), path).toBe(true);
    }
    for (const path of ['/src/content/series/a/media/_DSC0001.jpg', '/src/content/_series/a/media/01.jpg']) {
      expect(excluded(path), path).toBe(false);
    }
  });
});
