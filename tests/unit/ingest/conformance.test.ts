/**
 * Conformité aux fixtures cross-language de la couche 4 (izo/hyperfocale-spec,
 * fixtures/ingestion/), copiées à une ref épinglée sous
 * tests/fixtures/spec-ingestion/ par scripts/sync-spec-fixtures.mjs.
 *
 * Chaque fixture du dossier est parcourue : en ajouter une côté spec, puis
 * resynchroniser, l'ajoute ici sans toucher à ce fichier. Les règles de
 * comparaison sont celles du README des fixtures — diagnostics par triplet
 * code + severity + path, jamais le message.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  classifyPath,
  collisionKey,
  compareCanonical,
  computeSnapshotId,
  createSnapshot,
  diffSnapshots,
  dropboxContentHash,
  guardChangeSet,
  isExcluded,
  isReservedName,
  normalizePath,
  parseCorpusConfig,
  parseSnapshot,
  publishable,
  sha256Hex,
  validateSnapshot,
} from '../../../src/ingest/index.js';
import type { ContentSnapshot, Diagnostic, SnapshotEntry, ValidationRoot } from '../../../src/ingest/index.js';
import { FilesystemProvider, hashBytes } from '../../../src/ingest/fs.js';
import { ICloudDriveProvider } from '../../../src/ingest/icloud.js';

const FIXTURES = resolve(__dirname, '../../fixtures/spec-ingestion');

function cases(dir: string): Array<[string, any]> {
  return readdirSync(join(FIXTURES, dir))
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => [name.replace(/\.json$/, ''), JSON.parse(readFileSync(join(FIXTURES, dir, name), 'utf-8'))]);
}

// Triplet code + severity + path, plus les champs propres à un code quand la
// spec en définit (`count` et `bytes` de `guard-originals-excluded`, §4.11).
const triples = (diagnostics: readonly Diagnostic[]) =>
  diagnostics.map(({ code, severity, path, count, bytes }) => ({
    code,
    severity,
    path,
    ...(count !== undefined ? { count } : {}),
    ...(bytes !== undefined ? { bytes } : {}),
  }));

describe('fixtures de la spec — présence', () => {
  it('la copie est épinglée à un commit de izo/hyperfocale-spec', () => {
    const source = readFileSync(join(FIXTURES, 'SOURCE'), 'utf-8');
    expect(source).toMatch(/^commit=[0-9a-f]{40}$/m);
  });

  it.each(['corpora', 'snapshots', 'providers', 'publishable', 'validation', 'diff', 'guard', 'snapshot-id', 'paths', 'hashes', 'roots'])('%s/ est présent', (dir) => {
    expect(existsSync(join(FIXTURES, dir))).toBe(true);
  });
});

describe('fixtures — hashes/vectors.json (§4.4)', () => {
  const { vectors } = JSON.parse(readFileSync(join(FIXTURES, 'hashes', 'vectors.json'), 'utf-8'));
  for (const vector of vectors) {
    it(vector.name, async () => {
      const bytes =
        vector.input.utf8 !== undefined
          ? new TextEncoder().encode(vector.input.utf8)
          : new Uint8Array(vector.input.repeat.count).fill(vector.input.repeat.byte);
      expect(bytes.length).toBe(vector.size);
      expect(await sha256Hex(bytes)).toBe(vector.sha256);
      expect(await dropboxContentHash(bytes)).toBe(vector.dropbox);
      expect(hashBytes(bytes)).toEqual({ sha256: vector.sha256, dropbox: vector.dropbox });
    });
  }
});

describe('fixtures — paths/ (§4.1–4.3)', () => {
  for (const [name, fixture] of cases('paths')) {
    it(`${name} — ${fixture.description}`, () => {
      const actual = (fixture.input as string[]).map((input) => {
        const { path, valid } = normalizePath(input);
        const excluded = isExcluded(path);
        return { path, valid, kind: valid && !excluded ? classifyPath(path) : null, excluded };
      });
      expect(actual).toEqual(fixture.expected);

      if (fixture.collisions !== undefined) {
        const retained = [...new Set(actual.filter((e) => e.valid && !e.excluded).map((e) => e.path))].sort(compareCanonical);
        const seen = new Set<string>();
        const collisions = retained.filter((path) => {
          const key = collisionKey(path);
          if (seen.has(key)) return true;
          seen.add(key);
          return false;
        });
        expect(collisions).toEqual(fixture.collisions);
      }
    });
  }
});

describe('fixtures — snapshot-id/ (§4.6)', () => {
  for (const [name, fixture] of cases('snapshot-id')) {
    it(`${name} — ${fixture.description}`, async () => {
      expect(await computeSnapshotId(fixture.entries)).toBe(fixture.expectedId);
    });
  }
});

/** Snapshot d'un corpus par le FilesystemProvider, daté comme les fixtures. */
async function snapshotOfCorpus(name: string): Promise<ContentSnapshot> {
  const listing = await new FilesystemProvider({ root: join(FIXTURES, 'corpora', name) }).list();
  return createSnapshot(listing.entries, { complete: listing.complete, createdAt: '1970-01-01T00:00:00.000Z' });
}

const comparable = (snapshot: ContentSnapshot) => ({
  format: snapshot.format,
  version: snapshot.version,
  id: snapshot.id,
  complete: snapshot.complete,
  entries: snapshot.entries.map(({ path, kind, size, hashes }: SnapshotEntry) => ({ path, kind, size, hashes })),
});

describe('fixtures — snapshots/ ← corpora/ (§4.5)', () => {
  const corpora = readdirSync(join(FIXTURES, 'corpora')).sort();

  it('chaque corpus a son snapshot attendu, et réciproquement', () => {
    expect(cases('snapshots').map(([name]) => name)).toEqual(corpora);
  });

  for (const [name, expected] of cases('snapshots')) {
    it(name, async () => {
      expect(comparable(await snapshotOfCorpus(name))).toEqual(comparable(parseSnapshot(expected)));
    });
  }
});

describe('fixtures — providers/ (§4.0)', () => {
  // Un dépôt, une archive ou un checkout Windows ne conservent pas les liens :
  // le test crée l'arbre, et saute le cas où la plateforme ne sait pas en créer.
  const canSymlink = (() => {
    const probe = mkdtempSync(join(tmpdir(), 'hf-symlink-probe-'));
    try {
      symlinkSync('cible', join(probe, 'lien'));
      return true;
    } catch {
      return false;
    } finally {
      rmSync(probe, { recursive: true, force: true });
    }
  })();

  for (const [name, fixture] of cases('providers')) {
    // §4.12 : un cas sans lien tourne partout. Les deux providers lisent un dossier.
    it.skipIf(!canSymlink && fixture.symlinks.length > 0).each([FilesystemProvider, ICloudDriveProvider])(`${name} (%o) — ${fixture.description}`, async (Provider) => {
      const dir = mkdtempSync(join(tmpdir(), 'hf-provider-fixture-'));
      try {
        const write = (base: string, files: Array<{ path: string; content: string }>) => {
          for (const { path, content } of files) {
            mkdirSync(dirname(join(base, path)), { recursive: true });
            writeFileSync(join(base, path), content);
          }
        };
        const corpus = join(dir, 'corpus');
        mkdirSync(corpus);
        write(corpus, fixture.files);
        write(join(dir, 'outside'), fixture.outside ?? []);
        for (const { path, target } of fixture.symlinks as Array<{ path: string; target: string }>) {
          symlinkSync(target, join(corpus, ...path.split('/')));
        }
        const listing = await new Provider({ root: corpus }).list();
        expect(listing.entries.map((entry) => entry.path)).toEqual(fixture.expected.entries);
        const placeholders = listing.entries.filter((entry) => entry.state === 'placeholder').map((entry) => entry.path);
        expect(placeholders).toEqual(fixture.expected.placeholders ?? []);
        expect(triples(listing.diagnostics ?? [])).toEqual(fixture.expected.diagnostics);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

describe('fixtures — publishable/ (§4.11)', () => {
  for (const [name, fixture] of cases('publishable')) {
    it(`${name} — ${fixture.description}`, async () => {
      const snapshot = parseSnapshot(
        fixture.corpus !== undefined
          ? readFileSync(join(FIXTURES, 'snapshots', `${fixture.corpus}.json`), 'utf-8')
          : fixture.snapshot,
      );
      const projection = await publishable(snapshot);
      const expected = parseSnapshot(fixture.expected);
      expect(comparable(projection)).toEqual(comparable(expected));
      expect(Object.hasOwn(projection, 'source')).toBe(false);
      expect(projection.entries.map((entry) => entry.identity)).toEqual(expected.entries.map((entry) => entry.identity));
    });
  }
});

describe('fixtures — validation/ (§4.10)', () => {
  for (const [name, fixture] of cases('validation')) {
    it(`${name} — ${fixture.description}`, async () => {
      let snapshot: ContentSnapshot;
      let read: (path: string) => Promise<Uint8Array>;
      if (fixture.corpus !== undefined) {
        const corpus = join(FIXTURES, 'corpora', fixture.corpus);
        snapshot = parseSnapshot(readFileSync(join(FIXTURES, 'snapshots', `${fixture.corpus}.json`), 'utf-8'));
        read = async (path) => new Uint8Array(readFileSync(join(corpus, ...path.split('/'))));
      } else {
        // Snapshot inline, éventuellement mal formé (rejet structurel) : passé tel quel.
        snapshot = fixture.snapshot;
        const files: Record<string, string> = fixture.files ?? {};
        read = async (path) => {
          if (!Object.hasOwn(files, path)) throw new Error(`lecture hors de \`files\` : ${path}`);
          return new TextEncoder().encode(files[path]);
        };
      }
      const diagnostics = await validateSnapshot(snapshot, { read, roots: fixture.roots as ValidationRoot[] });
      expect(triples(diagnostics)).toEqual(fixture.expected);
    });
  }
});

describe('fixtures — roots/ (§1.13)', () => {
  const load = (name: string) => JSON.parse(readFileSync(join(FIXTURES, 'roots', `${name}.json`), 'utf-8'));

  it.each(load('declaration').cases as any[])('declaration — $name', ({ file, expected }) => {
    // `file: null` : le fichier est absent, il n'y a rien à lire.
    if (file === null) return expect(expected.status).toBe('absent');
    const result = parseCorpusConfig(file);
    expect(
      result.status === 'ok'
        ? { status: 'declared', roots: result.config.roots, reserved: result.config.reserved }
        : { status: 'invalid' },
    ).toEqual(expected);
  });

  it('outside — fichiers index signalés et projection publiable', async () => {
    const fixture = load('outside');
    const dir = mkdtempSync(join(tmpdir(), 'hf-roots-fixture-'));
    try {
      for (const path of fixture.paths as string[]) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), path === 'hyperfocale.json' ? fixture.file : '---\ntitle: "T"\ndate: 2024-01-01\n---\n');
      }
      const provider = new FilesystemProvider({ root: dir });
      const listing = await provider.list();
      const snapshot = await createSnapshot(listing.entries, { complete: listing.complete });
      const diagnostics = await validateSnapshot(snapshot, { read: (path) => provider.read(path) });
      expect(diagnostics.filter((d) => d.code === 'entry-outside-roots').map((d) => d.path)).toEqual(fixture.expected.flagged);
      const config = parseCorpusConfig(fixture.file);
      if (config.status !== 'ok') throw new Error(config.reason);
      const projection = await publishable(snapshot, { roots: config.config.roots });
      expect(projection.entries.map((entry) => entry.path)).toEqual(fixture.expected.published);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // Le plugin n'écrit pas de série : de `writing.json`, seuls les noms réservés le concernent.
  it.each(load('writing').names as any[])('writing — « $name » réservé ou non', ({ name, reserved, expected }) => {
    expect(isReservedName(name, reserved)).toBe(expected !== name);
  });
});

describe('fixtures — diff/ (§4.7)', () => {
  for (const [name, fixture] of cases('diff')) {
    it(`${name} — ${fixture.description}`, () => {
      const base = fixture.base === null ? null : parseSnapshot(fixture.base);
      const actual = diffSnapshots(base, parseSnapshot(fixture.target));
      const { diagnostics, ...rest } = actual;
      const { diagnostics: expectedDiagnostics, ...expectedRest } = fixture.expected;
      expect(rest).toEqual(expectedRest);
      expect(triples(diagnostics)).toEqual(triples(expectedDiagnostics));
    });
  }

  // Recomposition (§4.8) : `apply(base, diff)` redonne target. Une entrée jugée
  // inchangée garde sa version de base : ces deux cas ne se comparent qu'au
  // chemin, à la classe et à la taille.
  for (const [name, fixture] of cases('diff')) {
    if (fixture.base === null) continue;
    it(`${name} — recomposition`, () => {
      const { deleted, moved, modified, added } = fixture.expected;
      const gone = new Set([...deleted, ...moved.map((m: any) => m.before), ...modified.map((m: any) => m.before)].map((e: any) => e.path));
      const entries: SnapshotEntry[] = [
        ...fixture.base.entries.filter((e: SnapshotEntry) => !gone.has(e.path)),
        ...added,
        ...moved.map((m: any) => m.after),
        ...modified.map((m: any) => m.after),
      ].sort((a, b) => compareCanonical(a.path, b.path));
      const loose = name === 'hash-preference' || name === 'provider-change';
      const view = (list: SnapshotEntry[]) => (loose ? list.map(({ path, kind, size }) => ({ path, kind, size })) : list);
      expect(view(entries)).toEqual(view(fixture.target.entries));
    });
  }
});

describe('fixtures — guard/ (§4.11)', () => {
  for (const [name, fixture] of cases('guard')) {
    it(`${name} — ${fixture.description}`, async () => {
      const files: Record<'base' | 'target', Record<string, string>> = { base: {}, target: {}, ...fixture.files };
      const read = async (side: 'base' | 'target', path: string) => {
        if (!Object.hasOwn(files[side], path)) throw new Error(`lecture hors de \`files.${side}\` : ${path}`);
        return new TextEncoder().encode(files[side][path]);
      };
      const base = fixture.base === null ? null : parseSnapshot(fixture.base);
      const target = parseSnapshot(fixture.target);
      // Le changeset fourni est celui du diff : on le vérifie au passage.
      // Le diff de publication va de base à la projection publiable (§4.11).
      const { roots } = fixture;
      const { diagnostics: _d, ...changeSet } = diffSnapshots(base, await publishable(target, { roots }));
      const { diagnostics: _e, ...expectedChangeSet } = fixture.changeSet;
      expect(changeSet).toEqual(expectedChangeSet);
      const diagnostics = await guardChangeSet(fixture.changeSet, base, target, { read, policy: fixture.policy, roots });
      expect(triples(diagnostics)).toEqual(fixture.expected);
    });
  }
});
