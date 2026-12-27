/**
 * Arborescences (§1.13) : `hyperfocale.json`, dossiers jamais publiés, et les
 * codes `roots-invalid`, `entry-outside-roots`, `segment-invalid`,
 * `index-name-invalid`, `conflicted-copy`.
 */

import { describe, expect, it } from 'vitest';
import {
  createSnapshot,
  diffSnapshots,
  guardChangeSet,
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

describe('règles de §1.12 hors des racines jugées', () => {
  const PIEGE = '---\ntitle: T\ncover: "javascript:alert(2)"\nprivate: "true"\n---\n';
  const SECURITE = new Set(['x-index-mdx-forbidden', 'x-attachment-active-content', 'x-url-scheme-forbidden', 'x-private-type-invalid']);

  it('les pages et les fichiers hors racines que garde la projection restent contrôlés', async () => {
    const files = {
      'hyperfocale.json': CONFIG,
      'galleries/a/index.md': SERIE,
      'pages/contact/index.md': PIEGE,
      'pages/contact/index.mdx': 'x',
      'pages/media/x.svg': 'x',
      'pages/images.json': '{ "images": ["javascript:alert(1)", "../../x.jpg"] }',
      'egaree/index.mdx': 'x',
      'egaree/media/x.html': 'x',
    };
    const diagnostics = await validate(files);
    expect(codes(diagnostics)).toEqual([
      'error x-index-mdx-forbidden egaree/index.mdx',
      'warning x-attachment-active-content egaree/media/x.html',
      'error x-private-type-invalid pages/contact/index.md',
      'error x-url-scheme-forbidden pages/contact/index.md',
      'error x-index-mdx-forbidden pages/contact/index.mdx',
      'error x-reference-unsafe pages/images.json',
      'error x-url-scheme-forbidden pages/images.json',
      'warning x-attachment-active-content pages/media/x.svg',
    ]);
    // Tous ces fichiers se publient : c'est bien pour cela qu'ils sont jugés.
    const { snapshot } = await corpus(files);
    const projection = await publishable(snapshot, { roots: [{ path: 'galleries' }, { path: 'pages' }] });
    expect(projection.entries).toHaveLength(snapshot.entries.length);
  });

  it('ne juge ni une racine `other`, ni un dossier écarté de la publication', async () => {
    const diagnostics = await validate({
      'hyperfocale.json': CONFIG,
      'galleries/a/index.md': SERIE,
      'news/n/index.md': PIEGE,
      'news/n/index.mdx': 'x',
      'egaree/index.md': PIEGE,
      'egaree/index.mdx': 'x',
      'pages/bio.md': 'sans frontmatter',
    });
    expect(codes(diagnostics)).toEqual(['warning entry-outside-roots egaree/index.md']);
  });

  it('un frontmatter de page illisible ou trop gros ne passe pas sans contrôle', async () => {
    const diagnostics = await validate({
      'hyperfocale.json': CONFIG,
      'galleries/a/index.md': SERIE,
      'pages/a/index.md': '---\n: [\n---\n',
      'pages/b/index.md': `${PIEGE}${'x'.repeat(1_048_576)}`,
    });
    expect(codes(diagnostics)).toEqual([
      'error x-frontmatter-invalid pages/a/index.md',
      'error x-frontmatter-invalid pages/b/index.md',
    ]);
  });

  it('sans `hyperfocale.json` ou avec des `roots` fournies, aucun code `x-` de plus', async () => {
    const files = { 'galleries/a/index.md': SERIE, 'pages/contact/index.mdx': 'x' };
    const sans = await validate(files);
    const fournies = await validate({ ...files, 'hyperfocale.json': CONFIG }, { roots: [{ path: 'galleries' }] });
    expect(codes(sans)).toEqual(['error index-mdx-forbidden pages/contact/index.mdx']);
    expect(fournies.filter((d) => SECURITE.has(d.code))).toEqual([]);
  });
});

describe('guardChangeSet avec des racines : les comptes portent sur ce qui se publie', () => {
  const serie = (root: string, n: number): Record<string, string> =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`${root}/s${i}/index.md`, `---\ntitle: ${root} ${i}\ndate: 2024-01-01\n---\n`]),
    );

  async function guard(base: Record<string, string> | null, target: Record<string, string>, roots: Array<{ path: string }>) {
    const before = base === null ? null : await corpus(base);
    const baseSnapshot = before === null ? null : await publishable(before.snapshot);
    const after = await corpus(target);
    const changeSet = diffSnapshots(baseSnapshot, await publishable(after.snapshot, { roots }));
    const diagnostics = await guardChangeSet(changeSet, baseSnapshot, after.snapshot, {
      read: (side, path) => (side === 'base' ? (before as NonNullable<typeof before>) : after).read(path),
      policy: {},
      roots,
    });
    return diagnostics.map((d) => `${d.code} ${d.message}`);
  }

  it('une racine retirée ou mal saisie, dossiers inchangés : les séries comptent comme supprimées', async () => {
    const files = { ...serie('galleries', 40), ...serie('portfolio', 15) };
    expect(await guard(files, files, [{ path: 'galleries' }])).toEqual([
      'guard-mass-deletion 15 séries supprimées (seuil : 10).',
    ]);
    expect(await guard(files, files, [{ path: 'galleries' }, { path: 'portfolio' }])).toEqual([]);
  });

  it('toutes les séries écartées : `guard-snapshot-empty`, même si des pages survivent', async () => {
    const files = { ...serie('galleries', 30), 'pages/bio.md': 'x' };
    const roots = [{ path: 'gallerie' }, { path: 'pages' }];
    expect(await guard(files, files, roots)).toEqual([
      'guard-mass-deletion 30 séries supprimées (seuil : 10).',
      'guard-snapshot-empty Snapshot sans contenu : publication interdite.',
    ]);
    // Première publication : rien à supprimer, seul le vide retient.
    expect(await guard(null, files, roots)).toEqual(['guard-snapshot-empty Snapshot sans contenu : publication interdite.']);
    expect(await guard(null, serie('galleries', 3), [{ path: 'Galleries' }])).toEqual([
      'guard-snapshot-empty Snapshot sans contenu : publication interdite.',
    ]);
  });
});
