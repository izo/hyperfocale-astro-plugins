/**
 * `@regrets/hyperfocale/ingest/icloud` — un dossier d'iCloud Drive, lu sur un Mac.
 *
 * Node uniquement. Le parcours, le hachage et le confinement sont ceux de
 * `FilesystemProvider` ; ce module n'ajoute que les fichiers qu'iCloud n'a pas
 * encore rapatriés.
 */

import { lstat, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { FilesystemProvider } from './fs.js';
import type { FilesystemProviderOptions, ListedFile } from './fs.js';
import { classifyPath } from './paths.js';
import type { ProviderCallOptions, ProviderCapabilities, ProviderListing, SnapshotEntry } from './types.js';

/** Options de l'`ICloudDriveProvider`. */
export interface ICloudDriveProviderOptions extends FilesystemProviderOptions {
  /**
   * Lire un fichier resté dans iCloud, ce qui suffit à le télécharger. Défaut
   * `true`. `false` : il est listé `placeholder` sans être lu.
   */
  readonly materialize?: boolean;
  /**
   * Délai maximal de lecture d'un tel fichier, en millisecondes. Défaut
   * 120 000 ; `0` : aucun.
   */
  readonly materializeTimeoutMs?: number;
}

const DEFAULT_MATERIALIZE_TIMEOUT_MS = 120_000;

// Lectures qui attendent un téléchargement, au plus. Chacune bloque un fil du
// pool libuv (4 par défaut) : en laisser la moitié aux fichiers locaux.
const MAX_DOWNLOADS = 2;

const MOBILE_DOCUMENTS = ['Library', 'Mobile Documents'] as const;

/** Identifiant de conteneur, sous l'une ou l'autre forme : `iCloud.a.b` ou `iCloud~a~b`. */
const CONTAINER = /^iCloud([.~][A-Za-z0-9-]+)+$/;

/** Options d'`iCloudDrivePath`. */
export interface ICloudDrivePathOptions {
  /**
   * Conteneur d'une app (`iCloud.com.exemple.app`) : le chemin part alors de son
   * dossier `Documents` — celui que Finder et Fichiers montrent sous le nom de l'app.
   */
  readonly container?: string;
}

/**
 * Chemin absolu d'un dossier d'iCloud Drive sur ce Mac :
 * `~/Library/Mobile Documents/com~apple~CloudDocs/<relative>`, ou, avec
 * `container`, `~/Library/Mobile Documents/<conteneur>/Documents/<relative>`.
 *
 * @throws si `relative` est absolu, commence par `~`, porte un segment `.` ou
 * `..`, s'il est vide sans `container`, ou si `container` n'en est pas un.
 */
export function iCloudDrivePath(
  relative: string,
  home: string = homedir(),
  { container }: ICloudDrivePathOptions = {},
): string {
  const refuse = (reason: string) => new Error(`[hyperfocale] iCloud Drive : chemin refusé « ${relative} », ${reason}.`);
  if (relative.startsWith('/') || relative.startsWith('~')) throw refuse('un chemin relatif à iCloud Drive est attendu');
  const segments = relative.split('/').filter((segment) => segment !== '');
  if (segments.some((segment) => segment === '.' || segment === '..')) throw refuse('segment « . » ou « .. »');
  if (container === undefined) {
    if (segments.length === 0) throw refuse('un dossier est attendu, pas iCloud Drive entier');
    return join(home, ...MOBILE_DOCUMENTS, 'com~apple~CloudDocs', ...segments);
  }
  if (!CONTAINER.test(container)) throw refuse(`« ${container} » n'est pas un identifiant de conteneur iCloud`);
  return join(home, ...MOBILE_DOCUMENTS, container.replaceAll('.', '~'), 'Documents', ...segments);
}

/** iCloud Drive entier, ou le dossier de tous les conteneurs iCloud. */
function isWholeICloud(root: string): boolean {
  return /\/library\/mobile documents(\/com~apple~clouddocs)?$/i.test(resolve(root));
}

/**
 * File des téléchargements. Une lecture abandonnée (délai, annulation) ne
 * s'interrompt pas : elle garde sa place jusqu'à ce que le système la rende.
 * Quand toutes les places sont ainsi prises, les suivantes échouent sans lire.
 */
class DownloadGate {
  private running = 0;
  private abandoned = 0;
  private readonly waiting: Array<() => void> = [];

  async run<T>(task: () => Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
    while (this.running >= MAX_DOWNLOADS) {
      signal?.throwIfAborted();
      if (this.abandoned >= MAX_DOWNLOADS) throw new Error('[hyperfocale] iCloud Drive : téléchargements bloqués.');
      await new Promise<void>((wake) => this.waiting.push(wake));
    }
    signal?.throwIfAborted();
    this.running++;
    let gaveUp = false;
    const work = task().finally(() => {
      this.running--;
      if (gaveUp) this.abandoned--;
      this.wake();
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;
    const stop = new Promise<never>((_, reject) => {
      const giveUp = (reason: unknown) => {
        if (gaveUp) return;
        gaveUp = true;
        this.abandoned++;
        this.wake();
        reject(reason);
      };
      if (timeoutMs > 0) {
        timer = setTimeout(
          () => giveUp(new Error(`[hyperfocale] iCloud Drive : pas de réponse après ${timeoutMs} ms.`)),
          timeoutMs,
        );
      }
      onAbort = () => giveUp(signal?.reason);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
      return await Promise.race([work, stop]);
    } finally {
      clearTimeout(timer);
      if (onAbort !== undefined) signal?.removeEventListener('abort', onAbort);
    }
  }

  private wake(): void {
    for (const wake of this.waiting.splice(0)) wake();
  }
}

/**
 * Provider d'un dossier d'iCloud Drive synchronisé sur ce Mac.
 *
 * Un fichier qui n'est pas sur le disque est listé avec `state: 'placeholder'`,
 * sans empreinte, jamais omis : une omission se lirait comme une suppression.
 * Le listing reste complet — c'est la validation qui bloque la publication
 * (`entry-not-materialized`). Un dossier illisible, lui, le rend incomplet.
 *
 * - **Avant macOS Sonoma**, le fichier évincé est remplacé par un marqueur
 *   `.photo.jpg.icloud`, lu comme pour tout dossier (`FilesystemProvider`).
 *   Rien ne le télécharge d'ici.
 * - **Depuis Sonoma**, le fichier garde son nom et sa taille, sans ses octets.
 *   Node n'expose pas `st_flags` : on le reconnaît à `blocks === 0` avec
 *   `size > 0`. Mesuré sur macOS 27 après `brctl evict` : fichiers de 92 o,
 *   900 o et 3 Mo, tous à `blocks === 0`, retéléchargés par une simple lecture
 *   en moins d'une seconde, `sha256` inchangé. Cela reste une heuristique — un
 *   fichier compressé présent sur le disque peut aussi n'occuper aucun bloc —,
 *   d'où la lecture par défaut (`materialize`) : un tel fichier se lit et sort
 *   matérialisé. Un délai dépassé ou une erreur de lecture le rend
 *   `placeholder`.
 * - Une lecture abandonnée continue en arrière-plan et peut retarder la fin du
 *   processus : un runner termine par `process.exit()`.
 * - Le parcours d'un dossier n'a pas de délai.
 * - **Les versions concurrentes d'iCloud ne sont pas visibles depuis Node**
 *   (`NSFileVersion`) : seul le fichier courant est lu, `conflict` n'est jamais
 *   posé. Une copie que le Finder nomme « photo 2.jpg » est un fichier ordinaire.
 *
 * La racine ne peut pas être iCloud Drive entier.
 */
export class ICloudDriveProvider extends FilesystemProvider {
  override readonly type: string = 'icloud';
  override readonly capabilities: ProviderCapabilities;
  private readonly materialize: boolean;
  private readonly materializeTimeoutMs: number;
  private readonly downloads = new DownloadGate();

  constructor(options: ICloudDriveProviderOptions) {
    if (isWholeICloud(options.root)) {
      throw new Error(
        `[hyperfocale] iCloud Drive : « ${options.root} » désigne tout iCloud Drive. Choisir le dossier du corpus (iCloudDrivePath).`,
      );
    }
    super(options);
    this.materialize = options.materialize ?? true;
    this.materializeTimeoutMs = options.materializeTimeoutMs ?? DEFAULT_MATERIALIZE_TIMEOUT_MS;
    this.capabilities = {
      localRead: true,
      localWrite: true,
      remoteRead: false,
      remoteWrite: false,
      incrementalChanges: false,
      stableIdentity: false,
      serverWebhook: false,
      clientChangeObservation: false,
      materializationAware: true,
      hashAlgorithms: [...(options.hashAlgorithms ?? ['sha256', 'dropbox'])],
    };
  }

  override async list(opts: ProviderCallOptions = {}): Promise<ProviderListing> {
    const info = await stat(this.root).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null;
      throw err;
    });
    if (info === null || !info.isDirectory()) {
      throw new Error(
        `[hyperfocale] iCloud Drive : « ${this.root} » n'est pas un dossier. Vérifier son nom et la synchronisation iCloud de ce Mac.`,
      );
    }
    return super.list(opts);
  }

  /** Le fichier a une taille mais aucun bloc : ses octets sont dans iCloud. */
  protected isDataless(info: { readonly size: number; readonly blocks: number }): boolean {
    return info.size > 0 && info.blocks === 0;
  }

  protected override async entryFor(file: ListedFile, opts: ProviderCallOptions): Promise<SnapshotEntry> {
    // Un marqueur `.<nom>.icloud` est traité par `FilesystemProvider`.
    if (file.stub !== undefined) return super.entryFor(file, opts);
    const { path, abs } = file;
    const info = await lstat(abs);
    const placeholder = (size: number): SnapshotEntry => ({
      path,
      kind: classifyPath(path),
      size,
      modifiedAt: info.mtime.toISOString(),
      state: 'placeholder',
    });
    if (!this.isDataless(info)) return super.entryFor(file, opts);
    if (!this.materialize) return placeholder(info.size);
    try {
      return await this.downloads.run(() => super.entryFor(file, opts), this.materializeTimeoutMs, opts.signal);
    } catch {
      opts.signal?.throwIfAborted();
      return placeholder(info.size);
    }
  }

  /** Lecture des octets sur le disque. Point d'extension. */
  protected readBytes(path: string): Promise<Uint8Array> {
    return super.read(path);
  }

  /** Comme `FilesystemProvider.read`, avec le même délai sur un fichier à télécharger. */
  override async read(path: string, opts: ProviderCallOptions = {}): Promise<Uint8Array> {
    // Un chemin que `lstat` ne trouve pas est laissé à `read`, qui le juge.
    const info = await lstat(join(this.root, path)).catch(() => null);
    if (info === null || !this.isDataless(info)) return this.readBytes(path);
    return this.downloads.run(() => this.readBytes(path), this.materializeTimeoutMs, opts.signal);
  }
}
