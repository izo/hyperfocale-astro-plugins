import { getCollection } from 'astro:content';
import type { CollectionEntry, CollectionKey } from 'astro:content';
import { EMBED_PLATFORMS } from '../schema.js';
import type { Attachment, AttachmentKind, Embed } from '../schema.js';
import { isExcluded, isNetworkPathReference, isSafeLinkUrl } from '../ingest/paths.js';
import { classifyAttachment, isOriginal, parseImageManifest, posterFilenames as posterFilenamesOf, type ResolvedImage } from '../media.js';
import { compareNFC, compareSeriesOrder } from '../order.js';
import { isEmbedId } from '../url-forms.js';
import type { ImageManifest, ManifestImage } from '../media.js';

// Primitives pures, tenues par `/media` (importable hors runtime Astro) et
// réexportées ici pour l'API historique des helpers.
export { classifyAttachment, isOriginal, parseImageManifest };
export type { ImageManifest, ManifestImage };

/**
 * Nom de la collection lue par les helpers.
 *
 * Injecté par l'intégration via `define` Vite (même mécanisme que
 * `HYPERFOCALE_PREFIX` côté composants et routes). Absent — tests unitaires,
 * ou import des helpers sans l'intégration — on retombe sur `series`, le
 * défaut historique : aucun site existant ne change de comportement.
 */
const COLLECTION_NAME: string =
  (import.meta.env.HYPERFOCALE_COLLECTION_NAME as string | undefined) ?? 'series';

/**
 * Une entrée de la collection, quel que soit son nom.
 *
 * `CollectionEntry<'series'>` ne compilait que sur un site possédant une
 * collection littéralement nommée `series` : chez un consommateur qui suit
 * le preset `portfolio` (collection `projects`), le type était une erreur.
 */
export type Series = CollectionEntry<CollectionKey>;
export type { Attachment, AttachmentKind, Embed, EmbedPlatform } from '../schema.js';
export { EMBED_PLATFORMS } from '../schema.js';

export interface PaginationResult<T> {
  items: T[];
  totalPages: number;
  currentPage: number;
  /**
   * Taille de page effective (spec §3.2, `PaginatedImages`).
   *
   * Utile au consommateur qui rend une pagination sans avoir gardé la valeur
   * qu'il a passée : calculer l'index absolu d'une image, ou dimensionner un
   * squelette de chargement, demande de connaître la taille de page.
   */
  pageSize: number;
}

export interface ImageMetadata {
  src: string;
  width: number;
  height: number;
  format: string;
  alt?: string;
}

// Cache module-level — évite N appels getCollection par build (#MVP-003)
//
// Indexé par nom de collection Astro : un site multilingue interroge plusieurs
// collections dans un même build (`series` pour l'anglais, `series_fr` pour le
// français) et un cache scalaire servirait la première à toutes les suivantes.
const _seriesCache = new Map<string, Series[]>();

// Glob hoissé — évalué une seule fois par Vite au build, supporte les slugs hiérarchiques (#ARCH-003)
//
// Le motif ne PEUT PAS porter le nom de collection : `import.meta.glob` est
// analysé statiquement par Vite et n'accepte qu'un littéral. On globe donc
// tout `src/content/`, et `matchMedia()` filtre par collection à l'exécution.
//
// `tif` rejoint les extensions image en spec 2.9 ; le glob ne portait que `tiff`.
// Vite compare les extensions à la casse près : `.JPG` (boîtiers) et `.TIF`
// doivent être nommés, comme ils l'étaient pour les originaux ci-dessous.
//
// Dans les trois globs, `!…/_*/**/*` écarte les dossiers en `_` sous une
// collection (§4.2) : un fichier globbé est copié dans le build. Le `/*` final
// garde les fichiers en `_` (`_DSC0001.jpg`).
const _imageGlob = import.meta.glob<{ default: ImageMetadata }>(
  [
    '/src/content/**/media/*.{jpg,jpeg,png,webp,avif,tif,tiff,JPG,JPEG,PNG,WEBP,AVIF,TIF,TIFF}',
    '!/src/content/*/**/_*/**/*',
  ],
  { eager: true },
);

// Glob des documents joints — tout media/ sauf les images (spec §1.9, #MVP-006).
// `query: '?url'` fait servir les fichiers comme assets statiques et retourne leur URL.
//
// Les originaux (RAW, sidecars — §1.9, v2.11) sont exclus **dès le glob**, et
// pas seulement par `classifyAttachment` : un fichier globbé en `?url` est
// copié dans le build, si bien qu'un `.RAF` filtré après coup partirait quand
// même en production. Le motif est littéral (Vite l'analyse statiquement) ;
// `ORIGINAL_EXTENSIONS` reste la référence, un test vérifie qu'ils concordent.
//
// Vite (picomatch) compare les extensions à la casse près, et la liste fermée
// est insensible à la casse : chaque lettre est donc une classe (`[rR][aA][fF]`),
// les chiffres restent nus (`3[fF][rR]`). Nommer seulement `raf` et `RAF`
// laissait passer `.Raf` — écarté du rendu, mais émis au build (#125). La forme
// est exactement celle que `tests/unit/originals.test.ts` dérive de la liste.
const _attachmentGlob = import.meta.glob<string>(
  [
    '/src/content/**/media/*',
    '!/src/content/*/**/_*/**/*',
    '!/src/content/**/media/*.{jpg,jpeg,png,webp,avif,tif,tiff,JPG,JPEG,PNG,WEBP,AVIF,TIF,TIFF}',
    // Fichiers système (§4.2) : exclus du glob, pas seulement du rendu — comme
    // un original, un fichier globbé en `?url` serait copié dans le build (#155).
    // `Icon\r` est l'icône de dossier de macOS : le nom finit par un retour chariot.
    '!/src/content/**/media/{Thumbs.db,desktop.ini,Icon[\r]}',
    '!/src/content/**/media/*.{[rR][aA][fF],[cC][rR]2,[cC][rR]3,[nN][eE][fF],[nN][rR][wW],[aA][rR][wW],[sS][rR][fF],[sS][rR]2,[oO][rR][fF],[rR][wW]2,[pP][eE][fF],[dD][nN][gG],3[fF][rR],[iI][iI][qQ],[xX]3[fF],[sS][rR][wW],[rR][wW][lL],[eE][rR][fF],[mM][oO][sS],[mM][eE][fF],[kK][dD][cC],[dD][cC][rR],[xX][mM][pP],[pP][pP]3,[dD][oO][pP],[cC][oO][sS]}',
  ],
  { eager: true, query: '?url', import: 'default' },
);

// Manifeste d'images (spec §1.5.1) — lu en brut, et non importé comme JSON :
// un fichier malformé doit se rabattre sur `media/`, jamais casser le build.
// Un `import` de JSON ferait échouer Vite au parsing, avant tout `try`.
const _manifestGlob = import.meta.glob<string>(['/src/content/**/images.json', '!/src/content/*/**/_*/**/*'], {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** `/src/content/<collection>/<dirSlug>/media/<filename>` */
const MEDIA_PATH = /^\/src\/content\/([^/]+)\/(.+)\/media\/([^/]+)$/;

/** `/src/content/<collection>/<dirSlug>/images.json` (spec §1.5.1) */
const MANIFEST_PATH = /^\/src\/content\/([^/]+)\/(.+)\/images\.json$/;

/**
 * Décompose un chemin de `media/`, et écarte les collections voisines.
 * Retourne `null` si le chemin n'appartient pas à la collection visée.
 *
 * @internal Exporté pour les tests — le glob étant statique, c'est ici que
 * se joue l'appartenance à la collection.
 */
export function matchMedia(
  path: string,
  collection: string = COLLECTION_NAME,
): { dirSlug: string; filename: string } | null {
  const m = MEDIA_PATH.exec(path);
  if (m === null || m[1] !== collection) return null;
  return { dirSlug: m[2] as string, filename: m[3] as string };
}

// ── Index des globs (#151) ──────────────────────────────────────────────────
//
// Les trois globs sont des tables chemin → module, hoissées et immuables. Les
// parcourir à chaque appel coûtait O(séries × images) — plusieurs appels par
// série (détail, deux `getStaticPaths`, carte d'index), soit 66 s pour 2 000
// séries. On les range une fois, à la première lecture, en tables indexées par
// `<collection>/<dirSlug>` : chaque recherche devient O(1).

type ImageModule = { default: ImageMetadata };
interface MediaEntry<T> {
  filename: string;
  value: T;
}

interface MediaIndex {
  /** Images de `media/` d'une série, déjà dans l'ordre canonique §1.6. */
  images: Map<string, MediaEntry<ImageModule>[]>;
  /** `<collection>/<dirSlug>/<filename>` → module (première occurrence). */
  imageByFile: Map<string, ImageModule>;
  /** Documents joints (non-images, hors originaux) d'une série, ordre du glob. */
  attachments: Map<string, MediaEntry<string>[]>;
  /** `images.json` d'une série : `[chemin, texte brut]`. */
  manifests: Map<string, [string, string]>;
}

let _mediaIndex: MediaIndex | undefined;

function mediaKey(collection: string, dirSlug: string): string {
  return `${collection}/${dirSlug}`;
}

function mediaIndex(): MediaIndex {
  if (_mediaIndex !== undefined) return _mediaIndex;

  const images = new Map<string, MediaEntry<ImageModule>[]>();
  const imageByFile = new Map<string, ImageModule>();
  for (const [path, mod] of Object.entries(_imageGlob)) {
    const m = MEDIA_PATH.exec(path);
    if (m === null) continue;
    const [, collection, dirSlug, filename] = m as unknown as [string, string, string, string];
    const key = mediaKey(collection, dirSlug);
    let list = images.get(key);
    if (list === undefined) images.set(key, (list = []));
    list.push({ filename, value: mod });
    const fileKey = `${key}/${filename}`;
    if (!imageByFile.has(fileKey)) imageByFile.set(fileKey, mod);
  }
  // Spec §1.6 : ordre canonique, pas une collation locale.
  for (const list of images.values()) list.sort((a, b) => compareNFC(a.filename, b.filename));

  const attachments = new Map<string, MediaEntry<string>[]>();
  for (const [path, url] of Object.entries(_attachmentGlob)) {
    const m = MEDIA_PATH.exec(path);
    if (m === null) continue;
    const [, collection, dirSlug, filename] = m as unknown as [string, string, string, string];
    const key = mediaKey(collection, dirSlug);
    let list = attachments.get(key);
    if (list === undefined) attachments.set(key, (list = []));
    list.push({ filename, value: url });
  }

  const manifests = new Map<string, [string, string]>();
  for (const [path, raw] of Object.entries(_manifestGlob)) {
    const m = MANIFEST_PATH.exec(path);
    if (m === null) continue;
    const key = mediaKey(m[1] as string, m[2] as string);
    if (!manifests.has(key)) manifests.set(key, [path, raw]);
  }

  return (_mediaIndex = { images, imageByFile, attachments, manifests });
}

/** Module d'une image de `media/` désignée par son nom, ou `undefined`. */
function findMediaImage(dirSlug: string, filename: string, collection: string = COLLECTION_NAME): ImageModule | undefined {
  return mediaIndex().imageByFile.get(`${mediaKey(collection, dirSlug)}/${filename}`);
}

/** Localise le `images.json` d'une série sans le parser. */
function findManifest(dirSlug: string, collection: string = COLLECTION_NAME): [string, string] | null {
  return mediaIndex().manifests.get(mediaKey(collection, dirSlug)) ?? null;
}

/** Lit le manifeste d'une série, ou `null` s'il n'y en a pas (spec §1.5.1). */
function readManifest(dirSlug: string): ImageManifest | null {
  const found = findManifest(dirSlug);
  return found === null ? null : parseImageManifest(found[1], found[0]);
}

/** Extension d'une URL, sans query string — sert de `format` par défaut. */
function formatOf(url: string): string {
  const clean = url.split('?')[0] ?? url;
  const ext = clean.split('.').pop();
  return ext !== undefined && ext !== clean ? ext : 'jpg';
}

/**
 * Résout une entrée de manifeste en image (spec §1.5.1, « Résolution des URLs »).
 *
 * Trois formes acceptées : URL absolue (`https://…`), chemin absolu au site
 * (`/…`), ou chemin relatif à `index.md` (`./media/01.jpg`). Seule la troisième
 * désigne un asset local — elle est résolue via le glob pour récupérer les
 * dimensions réelles et l'optimisation Astro ; les deux autres sont servies
 * telles quelles, dimensions inconnues sauf si le manifeste les fournit.
 */
function resolveManifestImage(entry: ManifestImage, dirSlug: string): ImageMetadata | null {
  const img = typeof entry === 'string' ? { url: entry } : entry;
  if (typeof img.url !== 'string' || img.url === '') return null;

  const withAlt = (base: ImageMetadata): ImageMetadata => ({
    ...base,
    ...(img.alt !== undefined ? { alt: img.alt } : {}),
  });

  if (/^https?:\/\//.test(img.url) || (img.url.startsWith('/') && !isNetworkPathReference(img.url))) {
    return withAlt({
      src: img.url,
      width: img.width ?? 0,
      height: img.height ?? 0,
      format: formatOf(img.url),
    });
  }

  const filename = (img.url.replace(/^\.\//, '').split('/').pop() ?? '').trim();
  const found = findMediaImage(dirSlug, filename);
  return found ? withAlt(found.default) : null;
}

// Nombre d'appels réels à `getCollection` — un par cache miss. Le cache étant
// module-level, il ne survit pas au-delà du module : ce compteur sert à observer
// combien de fois Vite réévalue réellement ce module pendant un build.
let _collectionFetches = 0;

/**
 * Nombre d'appels à `getCollection` effectués depuis le chargement du module.
 *
 * Sert à vérifier que le cache tient sur un build réel — le comportement de
 * `import.meta.glob` et du graphe de modules Vite ne se déduit pas de la
 * lecture du code. Remis à zéro par `resetSeriesCache()`.
 */
export function getCollectionFetchCount(): number {
  return _collectionFetches;
}

/**
 * Avertit une fois par build si le frontmatter emploie encore `published`.
 *
 * Seul `published: false` est observable — à `true`, le champ reproduit le
 * défaut, et Zod ayant appliqué son `.default(true)` on ne distingue de toute
 * façon plus un `true` écrit d'un champ absent. L'avertissement ne porte donc
 * que sur les séries réellement masquées par lui.
 *
 * Appelé depuis le chemin caché : le cache garantit l'unicité du message,
 * là où le poser dans les filtres l'aurait répété à chaque page générée.
 */
function warnDeprecatedPublished(entries: Series[]): void {
  const masked = entries.filter((e) => (e.data as Record<string, unknown>).published === false);
  if (masked.length === 0) return;
  const sample = masked.slice(0, 3).map((e) => e.id);
  const rest = masked.length > sample.length ? ` (+${masked.length - sample.length})` : '';
  console.warn(
    '[hyperfocale] Le champ `published` est déprécié : utilisez `draft: true`, ' +
    'qui masque la série de la même façon et que la spec standardise (§1.3). ' +
    '`published` continue de fonctionner à l\'identique et sera retiré en 1.0. ' +
    `Séries concernées : ${sample.join(', ')}${rest}.`,
  );
}

async function getAllSeriesCached(collectionName: string = COLLECTION_NAME): Promise<Series[]> {
  const cached = _seriesCache.get(collectionName);
  if (cached !== undefined) return cached;
  _collectionFetches += 1;
  const result = await getCollection(collectionName as CollectionKey);
  _seriesCache.set(collectionName, result);
  warnDeprecatedPublished(result);
  if (import.meta.env.HYPERFOCALE_DEBUG_CACHE) {
    console.info(
      `[hyperfocale] getCollection("${collectionName}") — appel #${_collectionFetches}, ` +
      `${result.length} entrées`,
    );
  }
  return result;
}

/** Réinitialise le cache — à appeler dans les teardowns de tests. */
export function resetSeriesCache(): void {
  _seriesCache.clear();
  _collectionFetches = 0;
}

/**
 * `true` si l'entrée est une page d'index de section (spec §1.10).
 *
 * Une section est un rangement, pas un contenu : elle est exclue des listings,
 * des flux et du tri par date. La distinction se lit **uniquement** dans `type`,
 * jamais dans l'absence de `date` — une série sans date reste une série invalide.
 */
export function isSection(entry: Series): boolean {
  return (entry.data as Record<string, unknown>).type === 'section';
}

/**
 * Retourne la collection **brute**, telle que la rend Astro : aucun filtre,
 * aucun tri. Sections, brouillons et dépubliés compris.
 *
 * `getSeriesList()` répond au besoin courant — il écarte les sections, les
 * brouillons en production, et trie par date. Celui-ci sert le cas où le
 * consommateur a **ses propres règles** et ne peut pas hériter de celles du
 * plugin : un site qui masque des séries selon un critère que le plugin ignore,
 * qui trie autrement, ou dont le contrat de pagination diffère.
 *
 * Sans lui, un tel site n'a pas d'autre choix que d'appeler `getCollection()`
 * en direct — et de réimplémenter le cache que ce module tient déjà. C'est
 * exactement la duplication que la convergence de `mathieu-drouet.com` cherche
 * à supprimer : il exclut les séries privées de tous ses listings, une notion
 * qui n'a pas vocation à remonter ici.
 *
 * Le résultat est le tableau **mis en cache** : ne pas le muter. Trier ou
 * filtrer se fait sur une copie (`[...await getAllSeries()]`).
 */
export async function getAllSeries(collectionName?: string): Promise<Series[]> {
  return getAllSeriesCached(collectionName);
}

/**
 * Retourne les pages d'index de section (spec §1.10), triées par slug.
 *
 * Le pendant de `getSeriesList()` : ce que celui-ci écarte, celui-ci le rend —
 * de quoi bâtir une page de rubrique (titre, body, puis les séries du dossier).
 */
export async function getSections(collectionName?: string): Promise<Series[]> {
  const all = await getAllSeriesCached(collectionName);
  // Ordre canonique NFC (§1.6), pas une collation locale.
  return all.filter(isSection).sort((a, b) => compareNFC(a.id, b.id));
}

/**
 * Retourne toutes les séries publiées, dans l'ordre de la spec §1.6 : date
 * calendaire décroissante ; à date égale titre croissant puis chemin ; les séries
 * sans date après les datées (`compareSeriesOrder`).
 * Exclut `draft: true` en production (spec §1.6), ainsi que les pages d'index
 * de section, en dev comme en prod (spec §1.10).
 *
 * `published: false` masque encore, à l'identique de `draft: true` : le champ
 * est déprécié, pas retiré (retrait en 1.0). Voir `warnDeprecatedPublished()`.
 */
export async function getSeriesList(collectionName?: string): Promise<Series[]> {
  const all = await getAllSeriesCached(collectionName);
  return all
    .filter((entry: Series) => {
      if (isSection(entry)) return false;
      if (import.meta.env.DEV) return true;
      const published = (entry.data as Record<string, unknown>).published ?? true;
      return !entry.data.draft && published !== false;
    })
    .sort(compareSeriesOrder);
}

/**
 * Retourne les sous-séries d'une série conteneur (spec §1.8).
 *
 * Un conteneur est une série dont un sous-dossier porte lui aussi un `index.md` —
 * un festival et ses concerts, un mariage et ses moments. Le **parent** d'une série
 * est son plus proche dossier ancêtre porteur d'un `index.md` de série (spec §1.8,
 * 2.15) : un dossier de rangement (§1.2), sans `index.md`, peut donc s'intercaler
 * entre le conteneur et la sous-série (`<conteneur>/lots/<sous-slug>/`), et une page
 * d'index de section (§1.10) est transparente — comme pour `nesting-too-deep`
 * (§4.10), qui ne compte ni l'un ni l'autre.
 *
 * Tri : `lineup_order` croissant quand il est renseigné, puis l'ordre des séries
 * de la spec §1.6 (`compareSeriesOrder`). Une sous-série ordonnée passe devant
 * celles qui ne le sont pas.
 *
 * @example getSubSeries('printemps-bourges-2008') → les séries de chaque artiste
 */
export async function getSubSeries(containerId: string, collectionName?: string): Promise<Series[]> {
  const all = await getAllSeriesCached(collectionName);
  let children = _childrenIndex.get(all);
  if (children === undefined) {
    children = buildChildrenIndex(all);
    _childrenIndex.set(all, children);
  }
  return [...(children.get(containerId) ?? [])];
}

/**
 * Table `parent → sous-séries triées`, construite en une passe par collection
 * (PERF-002) : `getSubSeries` était appelé pour chaque série et refiltrait
 * toute la collection à chaque appel. Clé : le tableau mis en cache par
 * `getAllSeriesCached`, que `resetSeriesCache()` fait tomber avec lui.
 */
const _childrenIndex = new WeakMap<Series[], Map<string, Series[]>>();

function buildChildrenIndex(all: Series[]): Map<string, Series[]> {
  const series = all.filter((entry) => !isSection(entry));
  const ids = new Set(series.map((entry) => entry.id));

  /** Plus proche ancêtre qui est une série, ou `null`. */
  const parentOf = (id: string): string | null => {
    for (let cut = id.lastIndexOf('/'); cut > 0; cut = id.lastIndexOf('/', cut - 1)) {
      const ancestor = id.slice(0, cut);
      if (ids.has(ancestor)) return ancestor;
    }
    return null;
  };

  const orderOf = (s: Series): number => {
    const raw = (s.data as Record<string, unknown>).lineup_order;
    return typeof raw === 'number' ? raw : Number.POSITIVE_INFINITY;
  };

  const children = new Map<string, Series[]>();
  for (const entry of series) {
    const parent = parentOf(entry.id);
    if (parent === null) continue;
    let list = children.get(parent);
    if (list === undefined) children.set(parent, (list = []));
    list.push(entry);
  }
  for (const list of children.values()) {
    list.sort((a, b) => {
      const oa = orderOf(a);
      const ob = orderOf(b);
      if (oa !== ob) return oa - ob;
      return compareSeriesOrder(a, b);
    });
  }
  return children;
}

/**
 * Retourne une série par son slug (plat ou hiérarchique).
 * Lève une erreur si la série est introuvable.
 */
export async function getSeriesBySlug(slug: string, collectionName?: string): Promise<Series> {
  const all = await getAllSeriesCached(collectionName);
  const entry = all.find((s) => s.id === slug);
  if (!entry) {
    throw new Error(`[hyperfocale] Série introuvable pour le slug : "${slug}"`);
  }
  return entry;
}

/**
 * Retourne toutes les images d'une série.
 *
 * Si `series.data.images` est défini, il pilote l'ordre et l'alt (spec §1.5).
 * Trois formes d'entrée sont acceptées, dans l'ordre de priorité :
 *   1. `{ src: <asset image()>, alt? }` — asset local traité par `astro:assets`
 *      (ordre curé + alt + optimisation WebP/srcset).
 *   2. `{ file: '01.jpg', alt? }` — fichier de `media/` référencé par nom.
 *   3. `{ url, alt?, width?, height? }` ou une chaîne (forme courte) — URL
 *      absolue, absolue au site, ou relative à l'index (`./media/01.jpg`),
 *      résolue comme une entrée du manifeste (§1.5.1, v2.12).
 *
 * À défaut, un `images.json` posé à côté d'`index.md` pilote la galerie
 * (spec §1.5.1) — l'ordre du tableau fait foi, aucun tri n'est appliqué.
 *
 * Sinon, fallback : glob de `media/` trié alphabétiquement (sans alt).
 *
 * Priorité : `images:` du frontmatter > `images.json` > scan de `media/`.
 */
export async function getSeriesImages(slug: string, series?: Series): Promise<ImageMetadata[]> {
  const imageList = series?.data.images as
    | Array<string | { src?: ImageMetadata; file?: string; url?: string; alt?: string; width?: number; height?: number }>
    | undefined;

  const dirSlug = slug.replace(/\/index$/, '');

  if (imageList && imageList.length > 0) {
    // Les trois modes sont exclusifs par série (§1.5.1). Le frontmatter gagne,
    // mais le manifeste ignoré est probablement une erreur d'auteur.
    if (findManifest(dirSlug) !== null) {
      console.warn(
        `[hyperfocale] "${dirSlug}" porte à la fois un tableau \`images:\` et un images.json. ` +
        'Le frontmatter est prioritaire (§1.5.1) ; le manifeste est ignoré.',
      );
    }
    return imageList
      .map((img): ImageMetadata | null => {
        // Forme courte et `url` : même résolution qu'une entrée du manifeste
        // (§1.5.1 ; v2.12 pour les entrées locales de `images:`). Une URL
        // absolue ou absolue au site est servie telle quelle ; une entrée
        // relative (`./media/01.jpg`) désigne un fichier de `media/`, cherché
        // dans le glob pour ses dimensions et l'optimisation Astro.
        if (typeof img === 'string') return resolveManifestImage(img, dirSlug);
        // 1) Asset local traité par astro:assets (`src: image()`)
        if (img.src && typeof img.src === 'object') {
          return { ...img.src, ...(img.alt !== undefined ? { alt: img.alt } : {}) };
        }
        // 2) Fichier local de media/ référencé par nom (`file: '01.jpg'`)
        if (typeof img.file === 'string') {
          const fileName = img.file;
          const found = findMediaImage(dirSlug, fileName);
          if (!found) return null;
          return { ...found.default, ...(img.alt !== undefined ? { alt: img.alt } : {}) };
        }
        // 3) `url` — absolue, absolue au site, ou relative à l'index
        if (typeof img.url === 'string') return resolveManifestImage(img, dirSlug);
        return null;
      })
      .filter((img): img is ImageMetadata => img !== null);
  }

  // Manifeste externalisé (§1.5.1) — l'ordre du tableau fait foi.
  const manifest = readManifest(dirSlug);
  if (manifest !== null) {
    return manifest.images
      .map((entry) => resolveManifestImage(entry, dirSlug))
      .filter((img): img is ImageMetadata => img !== null);
  }

  // Scan de `media/`, moins les vignettes d'embeds (§1.11).
  //
  // C'est la **seule** exception au principe « toute image de `media/` alimente
  // la galerie ». Sans elle, une série de trois vidéos afficherait trois
  // vignettes parasites entre ses photos — et une série qui n'est *que* de la
  // vidéo se retrouverait avec une galerie faite de ses propres posters.
  //
  // L'exclusion ne porte que sur ce chemin, le scan. Les deux autres — `images:`
  // et `images.json` — sont des listes écrites : ce qu'elles nomment est voulu,
  // et §1.11 confie au lint le soin de signaler qu'une image y est aussi poster.
  const posters = posterFilenames(series);

  return (mediaIndex().images.get(mediaKey(COLLECTION_NAME, dirSlug)) ?? [])
    .filter(({ filename }) => !posters.has(filename))
    .map(({ value }) => value.default);
}

/**
 * Noms de fichiers de `media/` servant de vignette à un embed (§1.11).
 *
 * Ne retient que les posters en chemin relatif : une URL absolue ne désigne
 * aucun fichier local, elle n'a donc rien à exclure du scan. Le dossier n'entre
 * pas dans le calcul — les posters d'une série ne peuvent désigner que son
 * propre `media/`, §1.6 interdisant la récursion.
 *
 * @internal Exporté pour les tests, comme `matchMedia` et pour la même raison :
 * le glob de Vite est statique et vide hors runtime Astro, si bien que le scan
 * lui-même ne s'observe qu'en e2e. C'est ici que se décide l'exclusion.
 */
export function posterFilenames(series?: Series): Set<string> {
  return posterFilenamesOf(series?.data['embeds']);
}

/**
 * Retourne les documents joints (non-images) d'une série, triés alphabétiquement (spec §1.9).
 *
 * Priorité : `files:` du frontmatter > clé `files` d'un `images.json` (§1.5.1)
 * > non-images de `media/`. Les métadonnées du bloc frontmatter `attachments:`
 * (title/description) sont fusionnées par nom de fichier ; à défaut, le libellé
 * est le nom de fichier.
 */
export async function getSeriesAttachments(slug: string, series?: Series): Promise<Attachment[]> {
  const data = series?.data as Record<string, unknown> | undefined;
  const dirSlug = slug.replace(/\/index$/, '');

  const toAttachment = (f: { url: string; title?: string; kind?: AttachmentKind; size?: number }): Attachment => ({
    src: f.url,
    kind: f.kind ?? classifyAttachment(f.url.split('?')[0] ?? f.url) ?? 'file',
    title: f.title ?? (f.url.split('/').pop() ?? f.url),
    ...(f.size !== undefined && { size: f.size }),
  });

  // Mode distant (spec §1.9) : `files[]` a priorité sur les non-images de media/
  const remoteFiles = data?.files as Array<{ url: string; title?: string; kind?: AttachmentKind; size?: number }> | undefined;
  // Un original n'apparaît jamais dans `files:` (§1.9) : une entrée qui en
  // désigne un est écartée plutôt que proposée en téléchargement.
  const notOriginal = (f: { url: string }) => !isOriginal(f.url) && isSafeLinkUrl(f.url);
  if (remoteFiles && remoteFiles.length > 0) {
    return remoteFiles.filter(notOriginal).map(toAttachment);
  }

  // Clé `files` du manifeste (§1.5.1) — mêmes entrées qu'en §1.9 mode distant.
  const manifestFiles = readManifest(dirSlug)?.files;
  if (manifestFiles && manifestFiles.length > 0) {
    return manifestFiles.filter(notOriginal).map(toAttachment);
  }

  // Métadonnées frontmatter indexées par nom de fichier (bloc `attachments:`)
  const metaByFilename = new Map<string, { title?: string; description?: string }>();
  const metaList = data?.attachments as Array<{ file: string; title?: string; description?: string }> | undefined;
  for (const meta of metaList ?? []) {
    const base = meta.file.split('/').pop();
    if (base) metaByFilename.set(base, meta);
  }

  return (mediaIndex().attachments.get(mediaKey(COLLECTION_NAME, dirSlug)) ?? [])
    .map(({ value, filename }) => ({ url: value, filename }))
    // Fichiers système (§4.2) : jamais proposés au téléchargement (#155).
    .filter(({ filename }) => !isExcluded(filename) && classifyAttachment(filename) !== null)
    .sort((a, b) => compareNFC(a.filename, b.filename))
    .map(({ url, filename }) => {
      const meta = metaByFilename.get(filename);
      return {
        src: url,
        kind: classifyAttachment(filename) ?? 'file',
        title: meta?.title ?? filename,
        ...(meta?.description !== undefined && { description: meta.description }),
      };
    });
}

/**
 * Retourne les contenus embarqués d'une série, dans l'ordre du tableau (spec §1.11).
 *
 * Un embed est un média hébergé chez un tiers et joué dans la page — à ne pas
 * confondre avec un document joint §1.9, dont on sert l'octet. La frontière est
 * l'emplacement du fichier, pas la nature du média : un `.mp4` de `media/` ou
 * d'un CDN à soi reste un attachment.
 *
 * Chaque entrée reçoit un `playable` calculé : `platform` reconnue **et** `id`
 * conforme à `^[A-Za-z0-9_-]{1,128}$` (§1.12). Faux, le consommateur rend un
 * lien — c'est la dégradation prévue par la spec, et elle vaut aussi pour un
 * hébergeur que le plugin ne connaît pas.
 *
 * Le `poster` est résolu comme une entrée de manifeste (§1.5.1) : un chemin
 * relatif est cherché dans `media/` et rendu en `ImageMetadata` optimisable,
 * une URL absolue est retournée telle quelle. Introuvable, la clé est absente —
 * jamais d'échec de build.
 *
 * Aucun tri : l'ordre du tableau fait foi.
 */
export async function getSeriesEmbeds(slug: string, series?: Series): Promise<Embed[]> {
  const list = series?.data['embeds'] as
    | Array<{
        url?: string;
        platform?: string;
        id?: string;
        title?: string;
        description?: string;
        poster?: string;
        width?: number;
        height?: number;
      }>
    | undefined;
  if (!list || list.length === 0) return [];

  const dirSlug = slug.replace(/\/index$/, '');

  return list
    .map((entry): Embed | null => {
      // §1.11 : « une entrée sans url DOIT être ignorée ». Le schéma Zod l'exige
      // déjà, mais les helpers sont appelables sur des données non validées —
      // tests, contenu chargé hors Content Layer.
      if (typeof entry.url !== 'string' || entry.url === '') return null;
      // Le `href` d'un lien ne porte jamais `javascript:` ni `data:` (#152).
      if (!isSafeLinkUrl(entry.url)) return null;

      const platform = entry.platform?.toLowerCase();
      const known = platform !== undefined && (EMBED_PLATFORMS as readonly string[]).includes(platform);

      const poster = resolvePoster(entry.poster, dirSlug);

      return {
        url: entry.url,
        playable: known && isEmbedId(entry.id),
        ...(platform !== undefined && { platform }),
        ...(entry.id !== undefined && { id: entry.id }),
        ...(entry.title !== undefined && { title: entry.title }),
        ...(entry.description !== undefined && { description: entry.description }),
        ...(poster !== undefined && { poster }),
        ...(entry.width !== undefined && { width: entry.width }),
        ...(entry.height !== undefined && { height: entry.height }),
      };
    })
    .filter((e): e is Embed => e !== null);
}

/**
 * Résout un `poster` d'embed selon les trois formes d'URL de §1.5.1.
 * Retourne `undefined` si le champ est absent, vide, ou introuvable dans `media/`.
 */
function resolvePoster(poster: string | undefined, dirSlug: string): Embed['poster'] {
  if (typeof poster !== 'string' || poster === '') return undefined;
  if (/^https?:\/\//.test(poster) || (poster.startsWith('/') && !isNetworkPathReference(poster))) return poster;

  const filename = (poster.replace(/^\.\//, '').split('/').pop() ?? '').trim();
  return findMediaImage(dirSlug, filename)?.default;
}

/**
 * Données structurées `ImageGallery` (schema.org) d'une série, pour la prop
 * `schema` du layout. Avec `images`, chaque image est décrite en `ImageObject`
 * (`contentUrl`, dimensions, légende = `alt`) ; sans, seuls le nom et la
 * description sont émis.
 */
export function seriesJsonLd(
  series: Series,
  images: ReadonlyArray<ImageMetadata | ResolvedImage> = [],
): Record<string, unknown> {
  const description = series.data.description;
  return {
    '@context': 'https://schema.org',
    '@type': 'ImageGallery',
    name: series.data.title,
    ...(description ? { description } : {}),
    ...(images.length > 0
      ? {
          image: images.map((img) => ({
            '@type': 'ImageObject',
            contentUrl: img.src,
            ...(img.width ? { width: img.width } : {}),
            ...(img.height ? { height: img.height } : {}),
            ...(img.alt ? { caption: img.alt } : {}),
          })),
        }
      : {}),
  };
}

/**
 * Découpe un tableau d'éléments en pages et retourne la page demandée.
 */
export function paginateImages<T>(
  items: T[],
  pageSize: number,
  page: number,
): PaginationResult<T> {
  if (pageSize < 1) {
    throw new Error(`[hyperfocale] pageSize doit être >= 1. Reçu: ${pageSize}`);
  }
  if (page < 1) {
    throw new Error(`[hyperfocale] page doit être >= 1. Reçu: ${page}`);
  }

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    totalPages,
    currentPage,
    pageSize,
  };
}

export interface QuerySeriesOptions {
  /** Filtre sur le premier segment du slug (collection parente). */
  collection?: string;
  /**
   * Collection **Astro** à interroger. Défaut : celle configurée par
   * l'intégration (`collectionName`), sinon `series`.
   *
   * À ne pas confondre avec `collection` ci-dessus, qui filtre sur le premier
   * segment du slug (`music`, `fashion`…) *à l'intérieur* d'une collection.
   * Celle-ci choisit la collection elle-même — ce dont a besoin un site
   * multilingue qui tient une collection par locale (`series`, `series_fr`).
   */
  collectionName?: string;
  /** Filtre ET-logique sur les tags (toutes les tags doivent être présentes). */
  tags?: string[];
  /**
   * `true` → uniquement les séries featured.
   * `'first'` → toutes les séries, featured remontées en tête.
   */
  featured?: boolean | 'first';
  /** Slugs à exclure explicitement. */
  exclude?: string[];
  /**
   * Filtre sur `published` (défaut `true`).
   *
   * @deprecated Redondant avec `draft`, en logique inverse — `{ published: false }`
   * et `{ draft: true }` désignent la même chose. Utilisez `draft`, que la spec
   * standardise (§1.3). Retrait en 1.0.
   */
  published?: boolean;
  /** Filtre sur `draft` (défaut `false`). */
  draft?: boolean;
  /**
   * Tri : `'date'` (défaut) | `'title'` (ordre canonique NFC, §1.6 — pas une
   * collation locale) | `'random'` (mélange de Fisher-Yates, différent à chaque
   * build sauf avec `seed`).
   */
  sort?: 'date' | 'title' | 'random';
  /** Graine entière de `sort: 'random'` : même graine, même ordre. */
  seed?: number;
  /** Nombre maximum d'éléments retournés. */
  limit?: number;
  /** Index de départ (0-indexed). */
  offset?: number;
}

export interface QueryResult<T> {
  items: T[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalItems: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) dans [0, 1). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mélange de Fisher-Yates, en place. */
function shuffle<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
}

/**
 * API de requête flexible sur la collection `series`.
 * Remplace `getSeriesList()` pour les cas nécessitant filtres, tri ou pagination.
 */
export async function querySeries(options: QuerySeriesOptions = {}): Promise<QueryResult<Series>> {
  const {
    collection,
    tags,
    featured,
    exclude,
    published = true,
    draft = false,
    sort = 'date',
    seed,
    limit,
    offset = 0,
    collectionName,
  } = options;

  const d = (s: Series) => s.data as Record<string, unknown>;

  const filtered = (await getAllSeriesCached(collectionName)).filter((entry) => {
    if (isSection(entry)) return false; // spec §1.10 — un rangement n'est pas un contenu
    if ((d(entry).published ?? true) !== published) return false;
    if ((d(entry).draft ?? false) !== draft) return false;
    if (featured === true && !d(entry).featured) return false;
    if (collection !== undefined && getParentCollection(entry.id) !== collection) return false;
    if (tags && tags.length > 0) {
      const entryTags = (d(entry).tags as string[]) ?? [];
      if (!tags.every((t) => entryTags.includes(t))) return false;
    }
    if (exclude && exclude.includes(entry.id)) return false;
    return true;
  });

  // Un mélange n'est pas un tri : un comparateur aléatoire est incohérent et
  // sa distribution n'est pas uniforme. On mélange d'abord, puis le tri stable
  // ne fait remonter que les `featured`.
  if (sort === 'random') shuffle(filtered, seed === undefined ? Math.random : seededRandom(seed));

  filtered.sort((a, b) => {
    if (featured === 'first') {
      const aF = d(a).featured ? 1 : 0;
      const bF = d(b).featured ? 1 : 0;
      if (aF !== bF) return bF - aF;
    }
    if (sort === 'random') return 0;
    if (sort === 'title') return compareNFC(String(a.data.title), String(b.data.title));
    return compareSeriesOrder(a, b);
  });

  const totalItems = filtered.length;
  const items = filtered.slice(offset, limit !== undefined ? offset + limit : undefined);
  const totalPages = limit !== undefined ? Math.max(1, Math.ceil(totalItems / limit)) : 1;
  const currentPage = limit !== undefined ? Math.floor(offset / limit) + 1 : 1;

  return {
    items,
    pagination: { currentPage, totalPages, totalItems, hasNext: currentPage < totalPages, hasPrev: currentPage > 1 },
  };
}

/**
 * Retourne la première image d'une série comme cover de fallback (spec §1.6).
 * Retourne `undefined` si aucune image n'est trouvée.
 */
export async function getSeriesCover(slug: string, series?: Series): Promise<ImageMetadata | undefined> {
  const images = await getSeriesImages(slug, series);
  return images[0];
}

/**
 * Extrait le nom de la collection parente depuis un slug hiérarchique.
 * Retourne `null` pour un slug plat (un seul niveau).
 *
 * @example getParentCollection('voyages/asie/tokyo-2024') → 'voyages'
 * @example getParentCollection('bretagne-2024') → null
 */
export function getParentCollection(id: string): string | null {
  const slash = id.indexOf('/');
  return slash !== -1 ? id.slice(0, slash) : null;
}

/**
 * Retourne tous les tags distincts de la collection, triés par fréquence décroissante.
 * No-op si `tags` n'est pas dans le schéma du site consommateur (#DATA-005).
 */
export async function getAllTags(collectionName?: string): Promise<{ name: string; count: number }[]> {
  const all = await getAllSeriesCached(collectionName);
  const counts = new Map<string, number>();
  for (const entry of all) {
    if (isSection(entry)) continue;
    const tags = ((entry.data as Record<string, unknown>).tags as string[] | undefined) ?? [];
    for (const tag of tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * Retourne toutes les collections parentes (premier segment du slug),
 * triées par nombre de séries décroissant (#DATA-005).
 */
export async function getAllCollections(collectionName?: string): Promise<{ slug: string; name: string; count: number }[]> {
  const all = await getAllSeriesCached(collectionName);
  const counts = new Map<string, number>();
  for (const entry of all) {
    if (isSection(entry)) continue;
    const parent = getParentCollection(entry.id);
    if (parent !== null) counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([slug, count]) => ({ slug, name: slug, count }))
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
}

/**
 * Version JSON-sérialisable de `Series` pour les Astro Islands (React, Vue, Svelte…).
 * Les `Date` sont converties en chaînes ISO ; la méthode `render` est omise (#MVP-005).
 */
export type SerializedSeries = {
  id: string;
  collection: string;
  body?: string;
  data: Record<string, unknown> & { date?: string };
};

export function serializeSeries(series: Series): SerializedSeries {
  const { date, ...restData } = series.data as Record<string, unknown>;
  return {
    id: series.id,
    collection: series.collection,
    ...(series.body !== undefined ? { body: series.body } : {}),
    data: {
      ...restData,
      ...(date instanceof Date ? { date: date.toISOString() } : {}),
    },
  };
}
