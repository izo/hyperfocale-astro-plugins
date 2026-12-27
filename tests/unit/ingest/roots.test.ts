/**
 * Arborescences (§1.13) : `hyperfocale.json`, dossiers jamais publiés, et les
 * codes `roots-invalid`, `entry-outside-roots`, `segment-invalid`,
 * `index-name-invalid`, `conflicted-copy`.
 */

import { describe, expect, it } from 'vitest';
import {
  createSnapshot,
  isExcluded,
  isReservedName,
  parseCorpusConfig,
  publishable,
  rootOfPath,
  validateSnapshot,
} from '../../../src/ingest/index.js';
import type { Diagnostic, SnapshotEntry, ValidateSnapshotOptions } from '../../../src/ingest/index.js';
import { classifyPath } from '../../../src/ingest/paths.js';
import { hashBytes } from '../../../src/ingest/fs.js';

const SERIE = '---\ntitle: T\ndate: 2024-01-01\n---\n';
const CONFIG = JSON.stringify({
  version: 1,
  roots: [
    { path: 'galleries', kind: 'series' },
    { path: 'pages', kind: 'pages' },
    { path: 'news', kind: 'other' },
  ],
  reserved: ['bio', 'contact'],
});

async function corpus(files: Record<string, string>) {
  const encoder = new TextEncoder();
  const entries: SnapshotEntry[] = Object.entries(files).map(([path, content]) => {
    const bytes = encoder.encode(content);
    return { path, kind: classifyPath(path), size: bytes.length, hashes: hashBytes(bytes) };
  });
  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  const snapshot = await createSnapshot(entries, { complete: true });
  return { snapshot, read: async (path: string) => encoder.encode(files[path]) };
}

async function validate(files: Record<string, string>, options: Partial<ValidateSnapshotOptions> = {}) {
  const { snapshot, read } = await corpus(files);
  return validateSnapshot(snapshot, { read, ...options });
}

const codes = (diagnostics: readonly Diagnostic[]) => diagnostics.map((d) => `${d.severity} ${d.code} ${d.path}`);

describe('parseCorpusConfig', () => {
  it('lit les racines et les noms réservés, et ignore les clés inconnues', () => {
    const result = parseCorpusConfig(
      '\uFEFF{ "version": 1, "x": 2, "roots": [{ "path": "a/b", "kind": "series", "y": 1 }] }',
    );
    expect(result).toEqual({ status: 'ok', config: { version: 1, roots: [{ path: 'a/b', kind: 'series' }], reserved: [] } });
  });

  it.each([
    ['JSON illisible', '{'],
    ['non objet', '[]'],
    ['version absente', '{ "roots": [{ "path": "a", "kind": "series" }] }'],
    ['version inconnue', '{ "version": 2, "roots": [{ "path": "a", "kind": "series" }] }'],
    ['roots absent', '{ "version": 1 }'],
    ['roots vide', '{ "version": 1, "roots": [] }'],
    ['kind inconnu', '{ "version": 1, "roots": [{ "path": "a", "kind": "blog" }] }'],
    ['reserved non liste', '{ "version": 1, "roots": [{ "path": "a", "kind": "series" }], "reserved": "bio" }'],
  ])('refuse : %s', (_, text) => {
    expect(parseCorpusConfig(text).status).toBe('invalid');
  });

  it.each(['', '/a', '../a', 'a/../b', './a', 'a/', 'a//b', 'a\\b', '.cache', 'a/.b', '_todo', 'a/_b'])(
    'refuse le chemin « %s »',
    (path) => {
      const text = JSON.stringify({ version: 1, roots: [{ path, kind: 'series' }] });
      expect(parseCorpusConfig(text).status).toBe('invalid');
    },
  );

  it('retient la racine la plus profonde', () => {
    const roots = [{ path: 'a', kind: 'series' as const }, { path: 'a/b', kind: 'other' as const }];
    expect(rootOfPath('a/b/index.md', roots)?.path).toBe('a/b');
    expect(rootOfPath('a/bc/index.md', roots)?.path).toBe('a');
    expect(rootOfPath('c/index.md', roots)).toBeUndefined();
  });

  it('réserve media, page, _* et les noms du site, casse ignorée', () => {
    for (const name of ['media', 'Media', 'page', '_todo', 'Bio']) expect(isReservedName(name, ['bio']), name).toBe(true);
    for (const name of ['media-2', 'pages', 'bio-2']) expect(isReservedName(name, ['bio']), name).toBe(false);
  });
});

describe('dossiers jamais publiés (§4.2)', () => {
  it('écarte tout dossier en `_`, node_modules et __MACOSX, à toute profondeur', () => {
    for (const path of ['_todo/a.md', 'a/_drafts/index.md', 'a/b/_x/media/1.jpg', 'a/_x/', 'node_modules/x.md', 'a/__MACOSX/b']) {
      expect(isExcluded(path), path).toBe(true);
    }
  });

  it('garde un fichier dont le nom commence par `_` (photos `_DSC0001.jpg`)', () => {
    for (const path of ['a/media/_DSC0001.jpg', '_notes.md', 'a/node_modules.md']) expect(isExcluded(path), path).toBe(false);
  });
});

describe('validateSnapshot avec hyperfocale.json', () => {
  it('signale les index hors racines sans les juger', async () => {
    expect(
      codes(
        await validate({
          'hyperfocale.json': CONFIG,
          'galleries/a/index.md': SERIE,
          'egaree/index.md': 'sans frontmatter',
          'egaree/index.en.md': 'sans frontmatter',
          'index.md': 'sans frontmatter',
          'pages/bio.md': 'x',
          'news/n/index.md': 'sans frontmatter',
        }),
      ),
    ).toEqual([
      'warning entry-outside-roots egaree/index.en.md',
      'warning entry-outside-roots egaree/index.md',
      'warning entry-outside-roots index.md',
    ]);
  });

  it('signale un rangement hors [a-z0-9-] ; un dossier porteur reste `slug-invalid`', async () => {
    expect(
      codes(
        await validate({
          'hyperfocale.json': CONFIG,
          'galleries/Mes Séries/2024/a/index.md': SERIE,
          'galleries/B/index.md': SERIE,
        }),
      ),
    ).toEqual(['error slug-invalid galleries/B', 'warning segment-invalid galleries/Mes Séries']);
  });

  it('sans le fichier, ni `entry-outside-roots` ni `segment-invalid`', async () => {
    expect(codes(await validate({ 'Mes Séries/a/index.md': SERIE }))).toEqual([]);
  });

  it.each(['{', '{ "version": 1, "roots": [] }', '{ "version": 1, "roots": [{ "path": "..", "kind": "series" }] }'])(
    'fichier refusé (%s) : `roots-invalid`, sans repli sur tout le corpus',
    async (text) => {
      expect(codes(await validate({ 'hyperfocale.json': text, 'a/index.md': 'sans frontmatter' }))).toEqual([
        'error roots-invalid hyperfocale.json',
      ]);
    },
  );

  it('les racines fournies l\'emportent pour le jugement ; le fichier dit toujours ce qui sort', async () => {
    expect(
      codes(
        await validate(
          { 'hyperfocale.json': CONFIG, 'galleries/a/index.md': '---\ntitle: T\n---\n', 'x/index.md': 'sans' },
          { roots: [{ path: 'galleries', dateRequired: false }] },
        ),
      ),
    ).toEqual(['warning entry-outside-roots x/index.md']);
  });
});

describe('noms d\'index et copies de conflit', () => {
  const files = {
    'a/index.md': SERIE,
    'a/index 2.md': 'x',
    'a/index.en 2.md': 'x',
    'b/Index.md': 'x',
    'c/index.markdown': 'x',
    'd/index.md': SERIE,
    'd/Media/01.jpg': 'x',
    'paris 2010/x/index.md': SERIE,
  };

  it('signale les variantes, sans hyperfocale.json', async () => {
    expect(codes(await validate(files))).toEqual([
      'warning conflicted-copy a/index 2.md',
      'warning conflicted-copy a/index.en 2.md',
      'warning index-name-invalid b/Index.md',
      'warning index-name-invalid c/index.markdown',
      'warning index-name-invalid d/Media',
    ]);
  });

  it('signale un dossier `<slug> 2`, et non une année', async () => {
    expect(codes(await validate({ 'serie/index.md': SERIE, 'serie 2/index.md': SERIE }))).toEqual([
      'warning conflicted-copy serie 2',
      'error slug-invalid serie 2',
    ]);
  });

  it('ne juge pas une racine `other`, juge une racine `pages`', async () => {
    expect(
      codes(await validate({ 'hyperfocale.json': CONFIG, 'news/index 2.md': 'x', 'pages/index 2.md': 'x', 'galleries/a/index.md': SERIE })),
    ).toEqual(['warning conflicted-copy pages/index 2.md']);
  });
});

describe('publishable avec des racines', () => {
  it('retire les dossiers porteurs hors racines, garde le reste', async () => {
    const { snapshot } = await corpus({
      'hyperfocale.json': CONFIG,
      'README.md': 'x',
      'index.md': SERIE,
      'media/01.jpg': 'x',
      'egaree/index.md': SERIE,
      'egaree/media/01.jpg': 'x',
      'galleries/a/index.md': SERIE,
      'pages/bio.md': 'x',
    });
    const projection = await publishable(snapshot, { roots: [{ path: 'galleries' }, { path: 'pages' }] });
    expect(projection.entries.map((e) => e.path)).toEqual(['README.md', 'galleries/a/index.md', 'hyperfocale.json', 'pages/bio.md']);
    expect(projection.id).not.toBe(snapshot.id);
    expect((await publishable(snapshot)).entries).toHaveLength(8);
  });

  it('ne retire rien de ce qu\'une racine contient, même sous un index égaré', async () => {
    const { snapshot } = await corpus({ 'sites/index.md': SERIE, 'sites/galleries/a/index.md': SERIE });
    const projection = await publishable(snapshot, { roots: [{ path: 'sites/galleries' }] });
    expect(projection.entries.map((e) => e.path)).toEqual(['sites/galleries/a/index.md']);
  });
});
