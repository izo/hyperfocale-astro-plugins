/**
 * Racines du corpus — `hyperfocale.json`, à la racine du corpus (§1.13).
 *
 * Le fichier dit où le site lit ses séries et ses pages. Absent, rien ne
 * change. Présent mais illisible, il n'est jamais remplacé en silence par le
 * comportement par défaut : `roots-invalid`.
 *
 * Pur : ni `node:*`, ni astro, ni zod.
 */

import { MAX_READ_BYTES, exceedsReadBytes, jsonExceedsDepth } from './bounds.js';
import { decodeUtf8 } from './frontmatter.js';
import { collisionKey, isWithin, normalizePath } from './paths.js';

/** Nom du fichier, à la racine du corpus. */
export const CORPUS_CONFIG_FILE = 'hyperfocale.json';

/**
 * Nature d'une racine : `series` (séries et rubriques), `pages` (fichiers
 * `.md`, ni série ni rubrique), `other` (lu par le site, publié sans être jugé).
 */
export const ROOT_KINDS = ['series', 'pages', 'other'] as const;
export type RootKind = (typeof ROOT_KINDS)[number];

/** Une racine déclarée : un dossier du corpus, en chemin relatif POSIX. */
export interface CorpusRoot {
  readonly path: string;
  readonly kind: RootKind;
}

/** Contenu d'un `hyperfocale.json` lisible. */
export interface CorpusConfig {
  readonly version: 1;
  readonly roots: readonly CorpusRoot[];
  /** Noms de dossier que ce site interdit, en plus de `media`, `page` et `_*`. */
  readonly reserved: readonly string[];
}

export type CorpusConfigResult =
  | { readonly status: 'ok'; readonly config: CorpusConfig }
  | { readonly status: 'invalid'; readonly reason: string };

/** Noms de dossier qu'aucun site ne peut donner à une série ou à une rubrique (§1.6). */
const RESERVED_NAMES = ['media', 'page'];

/**
 * Le nom de dossier est-il réservé : `media`, `page`, tout nom en `_`, ou un nom
 * de `reserved` — casse ignorée. Un outil d'écriture le suffixe (`media-2`).
 */
export function isReservedName(name: string, reserved: readonly string[] = []): boolean {
  if (name.startsWith('_')) return true;
  const key = collisionKey(name);
  return RESERVED_NAMES.includes(key) || reserved.some((other) => collisionKey(other) === key);
}

/** La racine déclarée la plus profonde qui contient `path` — `undefined` hors de toutes. */
export function rootOfPath(path: string, roots: readonly CorpusRoot[]): CorpusRoot | undefined {
  let best: CorpusRoot | undefined;
  for (const root of roots) {
    if (isWithin(path, root.path) && (best === undefined || root.path.length > best.path.length)) best = root;
  }
  return best;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Motif de refus du `path` d'une racine, `null` s'il est admis. */
function rootPathProblem(path: string): string | null {
  const normalized = normalizePath(path);
  if (!normalized.valid) return normalized.reason as string;
  const hidden = normalized.path.split('/').find((segment) => segment.startsWith('.') || segment.startsWith('_'));
  return hidden === undefined ? null : `segment « ${hidden} » commençant par « . » ou « _ »`;
}

/** Lit le texte d'un `hyperfocale.json`. Les clés inconnues sont ignorées. */
export function parseCorpusConfig(content: Uint8Array | string): CorpusConfigResult {
  const invalid = (reason: string): CorpusConfigResult => ({ status: 'invalid', reason });
  if (exceedsReadBytes(content)) return invalid(`fichier de plus de ${MAX_READ_BYTES} octets, non lu`);
  const text = decodeUtf8(content);
  if (text === null) return invalid('encodage UTF-8 invalide');
  if (jsonExceedsDepth(text)) return invalid('JSON trop profondément imbriqué');
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return invalid('JSON illisible');
  }
  if (!isRecord(document)) return invalid('la racine du document n\'est pas un objet');
  if (document['version'] !== 1) return invalid('`version` absente ou inconnue (attendu : 1)');
  const declared = document['roots'];
  if (!Array.isArray(declared) || declared.length === 0) return invalid('`roots` absent, vide ou non tableau');
  const roots: CorpusRoot[] = [];
  for (const [i, root] of declared.entries()) {
    const path = isRecord(root) ? root['path'] : undefined;
    const kind = isRecord(root) ? root['kind'] : undefined;
    if (typeof path !== 'string') return invalid(`\`roots[${i}].path\` absent`);
    const problem = rootPathProblem(path);
    if (problem !== null) return invalid(`\`roots[${i}].path\` refusé : ${problem}`);
    if (!ROOT_KINDS.includes(kind as RootKind)) {
      return invalid(`\`roots[${i}].kind\` : attendu ${ROOT_KINDS.join(', ')}`);
    }
    roots.push({ path: path.normalize('NFC'), kind: kind as RootKind });
  }
  const reserved = document['reserved'] ?? [];
  if (!Array.isArray(reserved) || !reserved.every((name) => typeof name === 'string')) {
    return invalid('`reserved` doit être une liste de noms');
  }
  return { status: 'ok', config: { version: 1, roots, reserved: (reserved as string[]).map((name) => name.normalize('NFC')) } };
}
