/**
 * `ICloudDriveProvider` — sans macOS ni iCloud : le témoin `.x.icloud` est un
 * fichier ordinaire du test, et le fichier « sans bloc » de Sonoma est simulé en
 * remplaçant `isDataless`, `hashContent` et `readBytes`.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createSnapshot, diffSnapshots, validateSnapshot } from '../../../src/ingest/index.js';
import type { HashMap } from '../../../src/ingest/index.js';
import { ICloudDriveProvider, iCloudDrivePath } from '../../../src/ingest/icloud.js';
import type { ICloudDriveProviderOptions } from '../../../src/ingest/icloud.js';
import { dropboxHash, sha256, snapshot } from './helpers.js';

let work: string;
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'hf-ingest-icloud-'));
});
afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

function tree(files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    const abs = join(work, path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
}

const bytes = (text: string) => new TextEncoder().encode(text);
const STUB = 'bplist00 témoin';
const hang = () => new Promise<never>(() => {});

/** Dans ces tests, un fichier de 1000 octets ou plus est resté dans iCloud. */
class Simulated extends ICloudDriveProvider {
  readonly hashed: string[] = [];
  constructor(
    options: ICloudDriveProviderOptions,
    private readonly download: 'ok' | 'hang' | 'fail' = 'ok',
  ) {
    super(options);
  }
  protected override isDataless(info: { size: number; blocks: number }): boolean {
    return info.size >= 1000;
  }
  protected override async hashContent(abs: string): Promise<{ size: number; hashes: HashMap }> {
    this.hashed.push(abs.slice(work.length + 1));
    const remote = /cloud\d*\.jpg$/.test(abs);
    if (remote && this.download === 'hang') return hang();
    if (remote && this.download === 'fail') throw new Error('EDEADLK');
    return super.hashContent(abs);
  }
  protected override readBytes(path: string): Promise<Uint8Array> {
    return this.download === 'hang' ? hang() : super.readBytes(path);
  }
}

const big = 'x'.repeat(1000);

describe('ICloudDriveProvider — capacités', () => {
  it('local, conscient de la matérialisation, sha256 et dropbox', () => {
    const provider = new ICloudDriveProvider({ root: work });
    expect(provider.type).toBe('icloud');
    expect(provider.capabilities).toEqual({
      localRead: true,
      localWrite: true,
      remoteRead: false,
      remoteWrite: false,
      incrementalChanges: false,
      stableIdentity: false,
      serverWebhook: false,
      clientChangeObservation: false,
      materializationAware: true,
      hashAlgorithms: ['sha256', 'dropbox'],
    });
  });

  it('un dossier local se lit comme avec le provider filesystem, et s\'écrit', async () => {
    tree({ 's/index.md': '---\ntitle: T\n---\n', 's/media/01.jpg': 'jpg' });
    const provider = new ICloudDriveProvider({ root: work });
    const listing = await provider.list();
    expect(listing.complete).toBe(true);
    expect(listing.entries.map((e) => [e.path, e.state, e.hashes?.sha256])).toEqual([
      ['s/index.md', undefined, sha256('---\ntitle: T\n---\n')],
      ['s/media/01.jpg', undefined, sha256('jpg')],
    ]);
    expect(await provider.read('s/media/01.jpg')).toEqual(bytes('jpg'));
    expect((await provider.write('s/media/02.jpg', bytes('b'))).hashes?.sha256).toBe(sha256('b'));
  });

  it('diff vide contre un snapshot publié depuis Dropbox (empreinte dropbox seule, identity)', async () => {
    const files = { 's/index.md': '---\ntitle: T\n---\n', 's/media/01.jpg': 'jpg' };
    tree(files);
    const published = await snapshot(
      Object.entries(files).map(([path, content], i) => ({
        path,
        kind: path.endsWith('.md') ? ('content' as const) : ('media' as const),
        size: bytes(content).length,
        hashes: { dropbox: dropboxHash(bytes(content)) },
        identity: `id:${i}`,
      })),
    );
    const listing = await new ICloudDriveProvider({ root: work }).list();
    const change = diffSnapshots(published, await createSnapshot(listing.entries, { complete: listing.complete }));
    expect(change).toMatchObject({ added: [], modified: [], deleted: [], moved: [], diagnostics: [] });
  });
});

describe('ICloudDriveProvider — témoin `.x.icloud`', () => {
  it('est l\'entrée `x`, placeholder, sans empreinte ni la taille du témoin ; le listing reste complet', async () => {
    tree({ 's/index.md': '---\ntitle: T\n---\n', 's/media/.01.jpg.icloud': STUB });
    const provider = new ICloudDriveProvider({ root: work });
    const listing = await provider.list();
    expect(listing.complete).toBe(true);
    expect(listing.entries[1]).toEqual({
      path: 's/media/01.jpg',
      kind: 'media',
      size: 0,
      modifiedAt: expect.any(String),
      state: 'placeholder',
    });
    await expect(provider.read('s/media/01.jpg')).rejects.toThrow(/marqueur iCloud/);
  });

  it('n\'est jamais vu comme une suppression, et la validation bloque', async () => {
    tree({ 's/index.md': '---\ntitle: T\n---\n', 's/media/01.jpg': 'jpg' });
    const provider = new ICloudDriveProvider({ root: work });
    const before = await provider.list();
    const published = await createSnapshot(before.entries, { complete: true });
    rmSync(join(work, 's/media/01.jpg'));
    tree({ 's/media/.01.jpg.icloud': STUB });
    const after = await provider.list();
    const target = await createSnapshot(after.entries, { complete: after.complete });
    const change = diffSnapshots(published, target);
    expect(change.deleted).toEqual([]);
    expect(change.added).toEqual([]);
    expect(change.modified.map((m) => m.path)).toEqual(['s/media/01.jpg']);
    const diagnostics = await validateSnapshot(target, { read: (path) => provider.read(path) });
    expect(diagnostics).toContainEqual(expect.objectContaining({ code: 'entry-not-materialized', path: 's/media/01.jpg' }));
  });

  it('le fichier réel gagne sur son témoin', async () => {
    tree({ 's/01.jpg': 'jpg', 's/.01.jpg.icloud': STUB });
    const listing = await new ICloudDriveProvider({ root: work }).list();
    expect(listing.entries.map((e) => [e.path, e.size, e.state])).toEqual([['s/01.jpg', 3, undefined]]);
  });

  it('les exclusions jugent le vrai chemin', async () => {
    tree({
      '.hidden.icloud': STUB,
      '..DS_Store.icloud': STUB,
      '_todo/.a.md.icloud': STUB,
      's/.brouillon.md.icloud': STUB,
      '.git/.config.icloud': STUB,
      's/.ok.md.icloud': STUB,
    });
    const listing = await new ICloudDriveProvider({ root: work, ignore: ['_todo/', 'brouillon.md'] }).list();
    expect(listing.entries.map((e) => e.path)).toEqual(['hidden', 's/ok.md']);
  });
});

describe('ICloudDriveProvider — fichier sans bloc (Sonoma)', () => {
  it('par défaut il est lu, et sort matérialisé', async () => {
    tree({ 'cloud.jpg': big });
    const listing = await new Simulated({ root: work }).list();
    expect(listing.entries[0]).toMatchObject({ size: 1000, hashes: { sha256: sha256(big) } });
    expect(listing.entries[0]?.state).toBeUndefined();
  });

  it('`materialize: false` : placeholder avec sa taille, sans lecture', async () => {
    tree({ 'cloud.jpg': big, 'local.jpg': 'jpg' });
    const provider = new Simulated({ root: work, materialize: false });
    const listing = await provider.list();
    expect(listing.complete).toBe(true);
    expect(listing.entries[0]).toEqual({ path: 'cloud.jpg', kind: 'other', size: 1000, modifiedAt: expect.any(String), state: 'placeholder' });
    expect(provider.hashed).toEqual(['local.jpg']);
  });

  it('délai dépassé : placeholder, jamais omis, les fichiers locaux sont lus', async () => {
    // Plus de fichiers distants que de places de téléchargement : les suivants échouent sans lire.
    tree({ 'cloud1.jpg': big, 'cloud2.jpg': big, 'cloud3.jpg': big, 'cloud4.jpg': big, 'local.jpg': 'jpg' });
    const provider = new Simulated({ root: work, materializeTimeoutMs: 20 }, 'hang');
    const listing = await provider.list();
    expect(listing.complete).toBe(true);
    expect(listing.entries.map((e) => [e.path, e.state])).toEqual([
      ['cloud1.jpg', 'placeholder'],
      ['cloud2.jpg', 'placeholder'],
      ['cloud3.jpg', 'placeholder'],
      ['cloud4.jpg', 'placeholder'],
      ['local.jpg', undefined],
    ]);
    expect(provider.hashed.filter((path) => path.startsWith('cloud'))).toHaveLength(2);
  });

  it('erreur de lecture : placeholder, listing complet', async () => {
    tree({ 'cloud.jpg': big });
    const listing = await new Simulated({ root: work }, 'fail').list();
    expect(listing.complete).toBe(true);
    expect(listing.entries[0]?.state).toBe('placeholder');
  });

  it('`read` respecte le même délai', async () => {
    tree({ 'cloud.jpg': big });
    await expect(new Simulated({ root: work, materializeTimeoutMs: 20 }, 'hang').read('cloud.jpg')).rejects.toThrow(/après 20 ms/);
  });

  it('l\'annulation de l\'appelant interrompt l\'attente, même sans délai', async () => {
    tree({ 'cloud.jpg': big });
    const provider = new Simulated({ root: work, materializeTimeoutMs: 0 }, 'hang');
    await expect(provider.list({ signal: AbortSignal.timeout(20) })).rejects.toThrow(/timeout|aborted/i);
  });
});

describe('ICloudDriveProvider — racine et parcours', () => {
  it('une racine absente donne une erreur claire', async () => {
    await expect(new ICloudDriveProvider({ root: join(work, 'absent') }).list()).rejects.toThrow(/n'est pas un dossier/);
  });

  it.each(['/Users/x/Library/Mobile Documents/com~apple~CloudDocs/', '/Users/x/Library/Mobile Documents'])(
    'refuse %s comme racine',
    (root) => {
      expect(() => new ICloudDriveProvider({ root })).toThrow(/tout iCloud Drive/);
    },
  );

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('un dossier illisible rend le listing incomplet', async () => {
    tree({ 'a/x.md': 'x', 'b/y.md': 'y' });
    chmodSync(join(work, 'b'), 0o000);
    try {
      const listing = await new ICloudDriveProvider({ root: work }).list();
      expect(listing.complete).toBe(false);
      expect(listing.problems?.map((p) => p.path)).toEqual(['b']);
    } finally {
      chmodSync(join(work, 'b'), 0o755);
    }
  });
});

describe('iCloudDrivePath', () => {
  it('rend le chemin absolu dans iCloud Drive', () => {
    expect(iCloudDrivePath('Sites/MDR Content/', '/Users/x')).toBe(
      '/Users/x/Library/Mobile Documents/com~apple~CloudDocs/Sites/MDR Content',
    );
  });

  it.each(['', '.', '/etc', '~/x', '..', 'a/../b'])('refuse « %s »', (relative) => {
    expect(() => iCloudDrivePath(relative, '/Users/x')).toThrow(/chemin refusé/);
  });

  it.each(['iCloud.app.exemple.cms', 'iCloud~app~exemple~cms'])('vise le dossier Documents du conteneur %s', (container) => {
    expect(iCloudDrivePath('_content/site', '/Users/x', { container })).toBe(
      '/Users/x/Library/Mobile Documents/iCloud~app~exemple~cms/Documents/_content/site',
    );
    expect(iCloudDrivePath('', '/Users/x', { container })).toBe(
      '/Users/x/Library/Mobile Documents/iCloud~app~exemple~cms/Documents',
    );
  });

  it.each(['', 'com~apple~CloudDocs', 'iCloud', 'iCloud~a/..', 'iCloud~..'])('refuse le conteneur « %s »', (container) => {
    expect(() => iCloudDrivePath('a', '/Users/x', { container })).toThrow(/chemin refusé/);
  });
});
