import type { EntryKind } from './types.js';

export { isUnsafeReferenceText, referenceProblem, urlFieldProblem } from '../url-forms.js';
export type { UrlFieldOptions, UrlFieldProblem } from '../url-forms.js';

/** Résultat de `normalizePath` : le chemin NFC et son verdict (§4.1). */
export interface NormalizedPath {
  /** Chemin normalisé NFC — renvoyé même s'il est invalide, pour le diagnostic. */
  readonly path: string;
  readonly valid: boolean;
  /** Motif de l'invalidité, en clair. */
  readonly reason?: string;
}

/**
 * `//hôte`, `/\hôte`, `\\hôte` : un navigateur y lit un hôte, non un chemin du site
 * (il traite `\` en `/`). §1.12 refuse la forme dans un champ d'URL ; au rendu,
 * elle ne doit sortir ni en `href` ni en `src`. Juger la valeur sans espaces ni
 * caractères de contrôle, comme le fait un navigateur.
 */
export function isNetworkPathReference(url: string): boolean {
  // Tabulation et saut de ligne se retirent aussi de l'intérieur : `/<tab>/hôte` est `//hôte`.
  return /^[/\\]{2}/.test(url.replace(/[\u0000-\u0020\u007f]/g, ''));
}

/**
 * Une URL peut-elle finir dans un `href` ? Oui si elle n'a pas de schéma
 * (chemin relatif ou absolu au site) ou si son schéma est `http(s)` (#152).
 * `javascript:`, `data:`, `vbscript:` et tout autre schéma sont refusés ; avec
 * `allowData`, une URL `data:` l'est aussi (fichier local que Vite inline).
 *
 * Les caractères de contrôle et espaces sont retirés avant de lire le schéma :
 * un navigateur ignore `java\tscript:` ou ` javascript:` à l'analyse d'une URL.
 */
export function isSafeLinkUrl(url: unknown, allowData = false): url is string {
  if (typeof url !== 'string' || url.trim() === '') return false;
  const bare = url.replace(/[\u0000-\u0020\u007f]/g, '');
  if (isNetworkPathReference(bare)) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(bare)?.[1]?.toLowerCase();
  if (scheme === undefined) return true;
  return scheme === 'http' || scheme === 'https' || (allowData && scheme === 'data');
}

// U+0000–U+001F et U+007F (§4.1).
const CONTROL_CHAR = /[\u0000-\u001f\u007f]/;

/**
 * Normalise un chemin en NFC et le confronte aux règles du contrat (§4.1).
 *
 * Ne répare rien d'autre que la forme Unicode : un `/` initial, un segment `..`
 * ou un `\` rendent le chemin invalide, ils ne sont pas corrigés. Un provider
 * qui produit un tel chemin a un défaut à corriger chez lui, pas ici.
 */
export function normalizePath(input: string): NormalizedPath {
  const path = input.normalize('NFC');
  const invalid = (reason: string): NormalizedPath => ({ path, valid: false, reason });

  if (path === '') return invalid('chemin vide');
  if (path.includes('\\')) return invalid('contient une barre oblique inverse');
  if (CONTROL_CHAR.test(path)) return invalid('contient un caractère de contrôle');
  if (path.startsWith('/')) return invalid('commence par « / »');
  if (path.endsWith('/')) return invalid('finit par « / »');
  for (const segment of path.split('/')) {
    if (segment === '') return invalid('contient un segment vide');
    if (segment === '.' || segment === '..') return invalid(`contient un segment « ${segment} »`);
  }
  return { path, valid: true };
}

/**
 * Clé de collision (§4.1) : NFC puis minuscule **simple**, point de code par
 * point de code. Deux chemins de même clé désignent le même fichier pour un
 * provider insensible à la casse (Dropbox, APFS et HFS+ par défaut).
 *
 * `toLowerCase()` applique la correspondance complète et contextuelle ; point
 * de code par point de code, elle rejoint la correspondance simple — sauf pour
 * U+0130 `İ`, dont la minuscule complète est `i` + U+0307 et la simple `i`.
 * Hors contexte, pas de sigma final : `Σ` donne `σ`.
 */
export function collisionKey(path: string): string {
  let key = '';
  for (const char of path.normalize('NFC')) key += char === '\u0130' ? 'i' : char.toLowerCase();
  return key;
}

/**
 * Ordre canonique (§4.1) : séquence d'octets UTF-8, sans collation locale.
 *
 * L'ordre des octets UTF-8 coïncide avec celui des points de code — et diffère
 * de la comparaison native des chaînes JS, qui porte sur les unités UTF-16 : un
 * caractère hors du plan de base (😀, U+1F600) passe *avant* U+FF5E en UTF-16,
 * *après* en UTF-8. D'où la comparaison point de code par point de code.
 */
export function compareCanonical(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ca = a.codePointAt(i) as number;
    const cb = b.codePointAt(j) as number;
    if (ca !== cb) return ca < cb ? -1 : 1;
    i += ca > 0xffff ? 2 : 1;
    j += cb > 0xffff ? 2 : 1;
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

/** Dernier segment d'un chemin. */
export function basename(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? path : path.slice(slash + 1);
}

/** Dossier parent d'un chemin — `''` pour une entrée à la racine du corpus. */
export function dirname(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash);
}

/** Joint un dossier (éventuellement la racine `''`) et un chemin relatif. */
export function joinPath(dir: string, rest: string): string {
  return dir === '' ? rest : `${dir}/${rest}`;
}

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Référence relative à un fichier index (§4.10, règle 8) : non vide, sans `/`
 * initial ni schéma d'URL. `./media/01.jpg` en est une ; `/content/…` et
 * `https://…` n'en sont pas.
 */
export function isRelativeReference(ref: string): boolean {
  return ref !== '' && !ref.startsWith('/') && !URL_SCHEME.test(ref);
}

/**
 * Résout une référence relative depuis un dossier (NFC, `.` et `..` résolus) ;
 * `null` si elle sort de la racine — un `..` de trop.
 */
export function resolveReference(folder: string, ref: string): string | null {
  const stack: string[] = [];
  for (const segment of joinPath(folder, ref.normalize('NFC')).split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (stack.length === 0) return null;
      stack.pop();
    } else {
      stack.push(segment);
    }
  }
  return stack.join('/');
}

/** `path` est-il `dir` lui-même ou l'un de ses descendants ? */
export function isWithin(path: string, dir: string): boolean {
  return dir === '' || path === dir || path.startsWith(`${dir}/`);
}

/**
 * Règle d'exclusion propre au consumer (§4.2) :
 * - chaîne : un **segment** du chemin égal à la chaîne. Un `/` final
 *   (`"_todo/"`) restreint aux segments de dossier, jamais au nom du fichier ;
 * - RegExp : testée sur le chemin complet ;
 * - fonction : prédicat sur le chemin complet.
 */
export type ExclusionRule = string | RegExp | ((path: string) => boolean);

// Dossiers jamais lus (§4.2), en plus de tout dossier commençant par `_`.
const NEVER_READ_FOLDERS = new Set(['node_modules', '__MACOSX']);

// Basenames exclus d'office (§4.2). `Icon\r` est l'icône de dossier personnalisée
// de macOS : son nom se termine réellement par un retour chariot.
const EXCLUDED_BASENAMES = new Set(['Thumbs.db', 'desktop.ini', 'Icon\r']);

/** Dossier réservé aux données de retour, à la racine du corpus (§4.2, v2.18). */
export const RESPONSES_DIR = '_responses';

/**
 * Vrai si le chemin est le dossier de retour ou vit dessous : son **premier**
 * segment vaut `_responses` après minuscule simple (§4.1) — `_Responses` aussi,
 * car sur un provider insensible à la casse une écriture vers `_responses/`
 * atterrit dans un `_Responses` créé à la main. Un `_responses` plus bas dans
 * l'arborescence, ou un nom qui ne fait que commencer ainsi, n'est pas réservé.
 *
 * Exclusion par défaut, ni configurable ni levable : les réponses de clients
 * n'entrent jamais dans un snapshot, donc jamais dans une publication.
 */
export function isResponsePath(path: string): boolean {
  const first = path.split('/', 1)[0] as string;
  return collisionKey(first) === RESPONSES_DIR;
}

/**
 * Le chemin est-il exclu de tout snapshot (§4.2) ?
 *
 * Exclu d'office : un segment qui commence par `.` (`.DS_Store`, `.git/`,
 * `._x.jpg`), tout **dossier** commençant par `_` à toute profondeur
 * (`_todo/`, `_modele-serie/` — un fichier `_DSC0001.jpg`, lui, reste),
 * `node_modules/`, `__MACOSX/`, et les basenames `Thumbs.db`, `desktop.ini`,
 * `Icon\r`. Une exclusion n'est jamais une erreur : le fichier n'existe simplement pas pour
 * le contrat.
 *
 * Un chemin terminé par `/` désigne un dossier : c'est ainsi qu'un provider
 * teste un dossier avant d'y descendre, pour ne pas parcourir un `_todo/`.
 */
export function isExcluded(path: string, rules: readonly ExclusionRule[] = []): boolean {
  const directory = path.endsWith('/');
  const segments = (directory ? path.slice(0, -1) : path).split('/');
  const folders = directory ? segments : segments.slice(0, -1);
  if (segments.some((segment) => segment.startsWith('.'))) return true;
  if (EXCLUDED_BASENAMES.has(segments[segments.length - 1] as string)) return true;
  if (isResponsePath(path)) return true;
  if (folders.some((segment) => segment.startsWith('_') || NEVER_READ_FOLDERS.has(segment))) return true;

  for (const rule of rules) {
    if (typeof rule === 'function') {
      if (rule(path)) return true;
    } else if (rule instanceof RegExp) {
      rule.lastIndex = 0;
      if (rule.test(path)) return true;
    } else if (rule.endsWith('/')) {
      if (folders.includes(rule.slice(0, -1))) return true;
    } else if (segments.includes(rule)) {
      return true;
    }
  }
  return false;
}

/**
 * Classe d'un chemin (§4.3), règles appliquées dans l'ordre :
 * 1. basename `images.json` → `derived` (§1.5.1 : donnée dérivée) ;
 * 2. dossier parent immédiat nommé `media` → `media` ;
 * 3. extension `.md` / `.mdx`, insensible à la casse → `content` ;
 * 4. sinon → `other`.
 */
export function classifyPath(path: string): EntryKind {
  if (basename(path) === 'images.json') return 'derived';
  if (basename(dirname(path)) === 'media') return 'media';
  const extension = extensionOf(path);
  if (extension === 'md' || extension === 'mdx') return 'content';
  return 'other';
}

/**
 * Extension d'un chemin (§4.1) : ce qui suit le dernier point du nom de base,
 * en minuscules. Pas d'extension sans point, ni quand le seul point est
 * initial (`.gitkeep`).
 */
export function extensionOf(path: string): string | null {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? null : name.slice(dot + 1).toLowerCase();
}

/**
 * Extensions qui alimentent la galerie (§1.2, classe `image` de §1.9), en
 * minuscules — comparées à l'extension du nom en minuscules.
 */
export const IMAGE_EXTENSIONS: readonly string[] = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'tif', 'tiff'];
const IMAGE_EXTENSION_SET = new Set(IMAGE_EXTENSIONS);

/** Le chemin désigne-t-il une image au sens de §1.2 / §1.9 (par extension) ? */
export function isImagePath(path: string): boolean {
  return IMAGE_EXTENSION_SET.has(extensionOf(path) ?? '');
}

/**
 * Extensions des originaux (§1.9, v2.11) — liste fermée, versionnée avec la
 * spec : RAW puis sidecars de développement. Une extension absente reste un
 * document joint `file` ; elle s'ajoute par PR contre la spec, jamais ici seul.
 */
export const ORIGINAL_EXTENSIONS: readonly string[] = [
  'raf', 'cr2', 'cr3', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'orf', 'rw2', 'pef', 'dng',
  '3fr', 'iiq', 'x3f', 'srw', 'rwl', 'erf', 'mos', 'mef', 'kdc', 'dcr',
  'xmp', 'pp3', 'dop', 'cos',
];
const ORIGINAL_EXTENSION_SET = new Set(ORIGINAL_EXTENSIONS);

/**
 * L'extension du chemin (dernier point, en minuscules) est-elle celle d'un
 * original (§1.9) ? Ne regarde que le nom : la catégorie n'existe que dans
 * `media/`, ce que vérifie `isOriginalEntry`.
 */
export function isOriginalPath(path: string): boolean {
  return ORIGINAL_EXTENSION_SET.has(extensionOf(path) ?? '');
}

/**
 * Entrée originale (§4.11) : classée `media` par son chemin (§4.3, la
 * classification recalculée, pas le `kind` déclaré) et d'extension originale.
 * Une entrée `other` n'est jamais originale, même avec une extension RAW.
 */
export function isOriginalEntry(entry: { readonly path: string }): boolean {
  return classifyPath(entry.path) === 'media' && isOriginalPath(entry.path);
}

const LANG_SUFFIX = '(?:\\.[a-z]{2}(?:-[A-Z]{2})?)?';
const INDEX_FILE = new RegExp(`^index${LANG_SUFFIX}\\.md$`);
const INDEX_MDX_FILE = new RegExp(`^index${LANG_SUFFIX}\\.mdx$`);

/**
 * Le basename est-il un fichier index (§4.10) : `index.md` ou `index.<lang>.md`
 * (Annexe F, stratégie 2 ; `<lang>` = `[a-z]{2}(-[A-Z]{2})?`) ? `index.mdx` n'en
 * est plus un depuis la spec 2.17 : voir `isForbiddenIndexFile`.
 */
export function isIndexFile(name: string): boolean {
  return INDEX_FILE.test(name);
}

/**
 * `index.mdx` ou `index.<lang>.mdx` (§1.12, v2.17) : un fichier MDX est du code,
 * jamais un fichier index — ni lu, ni porteur de dossier, mais refusé
 * (`index-mdx-forbidden`).
 */
export function isForbiddenIndexFile(name: string): boolean {
  return INDEX_MDX_FILE.test(name);
}

/** Fichier index par défaut — celui qui ne porte pas de langue. */
export function isDefaultIndexFile(name: string): boolean {
  return name === 'index.md';
}

/**
 * Extensions d'un contenu actif (§1.12, *Documents joints*, v2.17) — liste
 * fermée, versionnée avec la spec : un navigateur les exécute ou les interprète.
 */
export const ACTIVE_CONTENT_EXTENSIONS: readonly string[] = [
  'html', 'htm', 'xhtml', 'svg', 'svgz', 'xml', 'xsl', 'xslt', 'js', 'mjs',
];
const ACTIVE_CONTENT_EXTENSION_SET = new Set(ACTIVE_CONTENT_EXTENSIONS);

/** L'extension du chemin (dernier point, casse ignorée) désigne-t-elle un contenu actif (§1.12) ? */
export function isActiveContentPath(path: string): boolean {
  return ACTIVE_CONTENT_EXTENSION_SET.has(extensionOf(path) ?? '');
}
