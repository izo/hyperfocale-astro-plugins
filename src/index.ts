import type { AstroIntegration } from 'astro';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { PRESETS, resolvePreset, type PresetName, type DeprecatedPresetName } from './presets.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const VIRTUAL_MODULE_ID = 'virtual:hyperfocale/collection';
const RESOLVED_VIRTUAL_MODULE_ID = `\0${VIRTUAL_MODULE_ID}`;

const VIRTUAL_LAYOUT_ID = 'virtual:hyperfocale/layout';
const RESOLVED_VIRTUAL_LAYOUT_ID = `\0${VIRTUAL_LAYOUT_ID}`;

/**
 * Options de configuration du plugin `hyperfocale`.
 */
export interface HyperfocaleOptions {
  /**
   * Profil de domaine : pré-remplit `prefix`, `collectionName` et `dateRequired`
   * (`series`, `portfolio`, `music`, `catalog`, `press`, `recipe` — Annexe G de
   * la spec). Toute option fournie explicitement l'emporte sur le preset.
   *
   * `photo` reste accepté comme alias de `series`, avec un avertissement.
   */
  preset?: PresetName | DeprecatedPresetName;

  /**
   * Préfixe des routes automatiques.
   * @default '/series'
   */
  prefix?: string;

  /**
   * Nombre d'images par page dans la galerie.
   * @default 12
   */
  pageSize?: number;

  /**
   * Thème visuel : clair, sombre, ou selon l'OS.
   *
   * `'none'` n'injecte **aucune** feuille de style. Destiné au site qui monte le
   * plugin en couche data — schéma et helpers, ses propres pages — et n'affiche
   * donc aucun composant du plugin : les 30 custom properties `--hf-*` partaient
   * jusqu'ici sur toutes ses pages sans qu'une seule règle les lise.
   *
   * ⚠️ À ne pas confondre avec `injectRoutes: false`, qui coupe les routes mais
   * pas le thème. Les deux sont indépendants **à dessein** : un site peut très
   * bien câbler ses propres pages avec `SeriesGallery` ou `SeriesLightbox`, et
   * ceux-là ont besoin du thème. C'est l'usage des composants qui commande, pas
   * celui des routes.
   *
   * @default 'auto'
   */
  theme?: 'light' | 'dark' | 'auto' | 'none';

  /**
   * Nom de la collection Astro Content dans content.config.ts.
   * Permet d'utiliser le plugin pour des collections non-photo (ex: `brands-fr`).
   * @default 'series'
   */
  collectionName?: string;

  /**
   * Si `false`, le champ `date` du schéma devient optionnel.
   * Utile pour des collections dont le contenu n'est pas lié à une date (marques, produits…).
   * @default true
   */
  dateRequired?: boolean;

  /**
   * Chemin (relatif à la racine du projet) d'un layout `.astro` du site consommateur
   * qui enveloppe les routes injectées. Le layout reçoit les props
   * `{ title, description, ogImage?, lang?, schema? }` et rend le contenu via `<slot />`.
   * Absent → layout brut interne (document HTML minimal), comportement historique.
   */
  layout?: string;

  /**
   * Disposition de la galerie : `'grid'` (vignettes carrées recadrées) ou
   * `'column'` (colonne pleine largeur, ratios naturels préservés — ne recadre pas
   * les diptyques ni les portraits).
   * @default 'grid'
   */
  galleryLayout?: 'grid' | 'column';

  /**
   * Traitement des images par `astro:assets`.
   *
   * `'auto'` (défaut) laisse Astro optimiser : conversion WebP, dimensions,
   * et `srcset` haute densité en production. Le `srcset` est omis en dev, où
   * les endpoints d'optimisation d'un hébergeur (Vercel, Netlify, Cloudflare)
   * n'existent pas et répondraient 404 sur chaque variante.
   *
   * `'disabled'` sert les fichiers d'origine, sans passer par `astro:assets` —
   * pour un site dont les images sont déjà optimisées en amont, ou servies par
   * un CDN qui s'en charge.
   *
   * @default 'auto'
   */
  imageOptimization?: 'auto' | 'disabled';

  /**
   * Feuilles des composants qui portent la leur (`SeriesAttachments` depuis la
   * 0.24.0).
   *
   * `'inline'` (défaut) : le composant émet sa feuille dans un `<style>`, une
   * fois par page et seulement s'il rend quelque chose.
   *
   * `'none'` : il n'émet rien ; le site importe la feuille publiée
   * (`@regrets/hyperfocale/styles/attachments.css`) où il l'entend — dans une
   * cascade layer, typiquement, pour que ses utilitaires l'emportent. La prop
   * `unstyled` du composant fait de même pour une seule instance.
   *
   * Indépendant de `theme`, qui ne porte que les jetons `--hf-*`.
   *
   * @default 'inline'
   */
  componentStyles?: 'inline' | 'none';

  /**
   * Injecter les routes automatiques (`/{prefix}/`, `/{prefix}/[...slug]/`…).
   * À `false`, le site consommateur câble ses propres pages avec les helpers et composants.
   * @default true
   */
  injectRoutes?: boolean;

  /**
   * Flux de syndication (Annexe E, #155) : RSS 2.0 `/{prefix}/feed.xml`, JSON
   * Feed 1.1 `/{prefix}/feed.json` pour la langue par défaut, un flux par autre
   * langue sous `/{prefix}/<lang>/feed.xml` (et `.json`), et `/sitemap.xml` de
   * toutes les séries publiées. Les URLs sont absolues : `site` doit être défini
   * dans la configuration Astro, sinon le build échoue.
   * @default false
   */
  feeds?: boolean;

  /**
   * Injecter la route d'index `/{prefix}/` (liste des séries).
   * À `false`, seules les pages de détail sont injectées — le site consommateur
   * fournit sa propre page d'index (ex. `src/pages/series/index.astro`) sans
   * collision de route. Sans effet si `injectRoutes` est `false`.
   * @default true
   */
  listRoute?: boolean;

  /**
   * Injecter la route de l'ancienne pagination `/{prefix}/{chemin}/{n}/` (valide
   * jusqu'à la spec 2.12), qui redirige vers `/{prefix}/{chemin}/page/{n}/`. Elle
   * produit une page de redirection par page de galerie : à `false`, un site
   * créé après la 0.25 s'épargne ces fichiers. Sans effet si `injectRoutes` est `false`.
   * @default true
   */
  legacyPaginationRedirects?: boolean;
}

/**
 * Options normalisées (toutes les valeurs présentes).
 */
export interface NormalizedHyperfocaleOptions {
  prefix: string;
  pageSize: number;
  theme: 'light' | 'dark' | 'auto' | 'none';
  collectionName: string;
  dateRequired: boolean;
  /** Chemin du layout consommateur, ou `undefined` pour le layout brut interne. */
  layout: string | undefined;
  galleryLayout: 'grid' | 'column';
  imageOptimization: 'auto' | 'disabled';
  componentStyles: 'inline' | 'none';
  injectRoutes: boolean;
  listRoute: boolean;
  legacyPaginationRedirects: boolean;
  feeds: boolean;
}

/**
 * Normalise et valide les options du plugin.
 */
function normalizeOptions(options: HyperfocaleOptions = {}): NormalizedHyperfocaleOptions {
  const preset = options.preset === undefined ? undefined : resolvePreset(options.preset);
  if (options.preset !== undefined && preset === undefined) {
    throw new Error(
      `[hyperfocale] L'option "preset" est inconnue. Valeurs acceptées: ${Object.keys(PRESETS).join(', ')}. Reçu: ${options.preset}`,
    );
  }

  const rawPrefix = options.prefix ?? preset?.prefix ?? '/series';
  const pageSize = options.pageSize ?? 12;
  const theme = options.theme ?? 'auto';
  const collectionName = options.collectionName ?? preset?.collectionName ?? 'series';
  const dateRequired = options.dateRequired ?? preset?.dateRequired ?? true;
  const layout = options.layout;
  const galleryLayout = options.galleryLayout ?? 'grid';
  const imageOptimization = options.imageOptimization ?? 'auto';
  const componentStyles = options.componentStyles ?? 'inline';
  const injectRoutes = options.injectRoutes ?? true;
  const listRoute = options.listRoute ?? true;
  const legacyPaginationRedirects = options.legacyPaginationRedirects ?? true;
  const feeds = options.feeds ?? false;

  if (!rawPrefix.startsWith('/')) {
    throw new Error(`[hyperfocale] L'option "prefix" doit être une chaîne commençant par "/". Reçu: ${rawPrefix}`);
  }
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error(`[hyperfocale] L'option "pageSize" doit être un entier >= 1. Reçu: ${pageSize}`);
  }
  if (!['light', 'dark', 'auto', 'none'].includes(theme)) {
    throw new Error(
      `[hyperfocale] L'option "theme" doit être 'light', 'dark', 'auto' ou 'none'. Reçu: ${theme}`,
    );
  }
  if (!collectionName || collectionName.trim() === '') {
    throw new Error(`[hyperfocale] L'option "collectionName" ne peut pas être vide.`);
  }
  // Le nom entre dans une expression régulière et dans le code du module virtuel :
  // un nom simple, comme le supposent déjà le CLI et le glob des helpers.
  if (!/^[A-Za-z0-9_-]+$/.test(collectionName)) {
    throw new Error(
      `[hyperfocale] L'option "collectionName" ne doit contenir que des lettres, chiffres, "_" et "-". Reçu: ${collectionName}`,
    );
  }
  if (!['grid', 'column'].includes(galleryLayout)) {
    throw new Error(`[hyperfocale] L'option "galleryLayout" doit être 'grid' ou 'column'. Reçu: ${galleryLayout}`);
  }
  if (!['auto', 'disabled'].includes(imageOptimization)) {
    throw new Error(`[hyperfocale] L'option "imageOptimization" doit être 'auto' ou 'disabled'. Reçu: ${imageOptimization}`);
  }
  if (!['inline', 'none'].includes(componentStyles)) {
    throw new Error(`[hyperfocale] L'option "componentStyles" doit être 'inline' ou 'none'. Reçu: ${componentStyles}`);
  }

  const prefix = rawPrefix.endsWith('/') ? rawPrefix.slice(0, -1) : rawPrefix;
  if (typeof feeds !== 'boolean') {
    throw new Error(`[hyperfocale] L'option "feeds" doit être un booléen. Reçu: ${String(feeds)}`);
  }

  return {
    feeds,
    prefix,
    pageSize,
    theme,
    collectionName,
    dateRequired,
    layout,
    galleryLayout,
    imageOptimization,
    componentStyles,
    injectRoutes,
    listRoute,
    legacyPaginationRedirects,
  };
}

/** Échappe une chaîne pour l'insérer dans une expression régulière. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Intégration Astro `hyperfocale`.
 *
 * Ajoute :
 * - La collection `series` (ou nom personnalisé via `collectionName`)
 * - Les routes `/{prefix}/`, `/{prefix}/[...chemin]/` et `/{prefix}/[...chemin]/page/[n]/`
 *   (spec §1.6 : la pagination passe sous `page/`, pour ne pas se confondre avec une
 *   sous-série dont le slug est un nombre) ; l'ancienne forme `/{prefix}/[...chemin]/[n]/`
 *   est redirigée vers la nouvelle quand aucune série n'occupe ce chemin
 * - Le thème CSS configurable
 */
export default function hyperfocale(options: HyperfocaleOptions = {}): AstroIntegration {
  const {
    prefix,
    pageSize,
    theme,
    collectionName,
    dateRequired,
    layout,
    galleryLayout,
    imageOptimization,
    componentStyles,
    injectRoutes,
    listRoute,
    legacyPaginationRedirects,
    feeds,
  } = normalizeOptions(options);
  const routesDir = resolve(__dirname, 'routes');
  const themeFile = resolve(__dirname, 'theme', 'base.css');
  // Layout de repli interne, utilisé quand l'option `layout` n'est pas fournie.
  const bareLayoutFile = resolve(__dirname, 'layouts', 'BareLayout.astro');
  // Source unique du schéma, importée par le module virtuel `…/collection`.
  const schemaFile = resolve(__dirname, 'schema.js');

  return {
    name: 'hyperfocale',
    hooks: {
      'astro:config:setup': ({ injectRoute, injectScript, updateConfig, logger, config }) => {
        // Le préfixe n'est annoncé que s'il sert à quelque chose : avec
        // `injectRoutes: false`, la ligne « prefix: /series » laissait croire
        // que des routes étaient montées là, alors qu'il n'en existe aucune.
        logger.info(
          `Initialisation hyperfocale (collection: ${collectionName}, ` +
          `routes: ${injectRoutes ? prefix : 'aucune'}, theme: ${theme})`,
        );

        // Vérifier que src/content.config.ts référence la collection. On accepte
        // soit le module virtuel `seriesCollection`, soit une déclaration maison
        // basée sur les builders exportés (`seriesSchema`/`baseSeriesSchema`) — un
        // site consommateur qui étend le schéma n'utilise pas `seriesCollection`.
        const contentConfig = resolve(fileURLToPath(config.root), 'src/content.config.ts');
        const registered =
          existsSync(contentConfig) &&
          new RegExp(`seriesCollection|seriesSchema|baseSeriesSchema|content/${escapeRegExp(collectionName)}\\b`).test(
            readFileSync(contentConfig, 'utf-8'),
          );
        if (!registered) {
          logger.warn(
            `La collection "${collectionName}" n'est pas enregistrée.\n` +
            `  → Lancez : npx hyperfocale init${collectionName === 'series' ? '' : ` --collection ${collectionName}`}`,
          );
        }

        // Chemin absolu du layout qui enveloppe les routes injectées :
        // celui du site consommateur si fourni, sinon le layout brut interne.
        const layoutFile = layout ? resolve(fileURLToPath(config.root), layout) : bareLayoutFile;

        if (injectRoutes) {
          if (listRoute) {
            injectRoute({
              pattern: `${prefix}/`,
              entrypoint: resolve(routesDir, 'series-list.astro'),
              prerender: true,
            });
          }

          injectRoute({
            pattern: `${prefix}/[...slug]/`,
            entrypoint: resolve(routesDir, 'series-detail.astro'),
            prerender: true,
          });

          injectRoute({
            pattern: `${prefix}/[...slug]/page/[n]/`,
            entrypoint: resolve(routesDir, 'series-page.astro'),
            prerender: true,
          });

          // Ancienne forme `/{prefix}/{chemin}/{n}/` (jusqu'à la spec 2.12) : redirigée
          // vers `/page/{n}/`, sauf si une sous-série porte ce numéro pour slug.
          if (legacyPaginationRedirects) {
            injectRoute({
              pattern: `${prefix}/[...slug]/[page]/`,
              entrypoint: resolve(routesDir, 'series-page-legacy.astro'),
              prerender: true,
            });
          }
        }

        // Flux de syndication (Annexe E, #155) : les URLs sont absolues, donc `site`
        // est obligatoire dès que `feeds` est activé.
        const feedSite = feeds ? config.site?.toString().replace(/\/$/, '') : undefined;
        if (feeds) {
          if (!feedSite) {
            throw new Error(
              `[hyperfocale] L'option "feeds" exige "site" dans la configuration Astro (astro.config.mjs) : ` +
              `les URLs des flux et du sitemap sont absolues.`,
            );
          }
          injectRoute({ pattern: `${prefix}/feed.xml`, entrypoint: resolve(routesDir, 'feed-rss.js'), prerender: true });
          injectRoute({ pattern: `${prefix}/[lang]/feed.xml`, entrypoint: resolve(routesDir, 'feed-rss-lang.js'), prerender: true });
          injectRoute({ pattern: `${prefix}/feed.json`, entrypoint: resolve(routesDir, 'feed-json.js'), prerender: true });
          injectRoute({ pattern: `${prefix}/[lang]/feed.json`, entrypoint: resolve(routesDir, 'feed-json-lang.js'), prerender: true });
          injectRoute({ pattern: '/sitemap.xml', entrypoint: resolve(routesDir, 'sitemap.js'), prerender: true });
        }

        // Le thème part sur **toutes** les pages du site, pas seulement les
        // routes injectées — c'est voulu : un site qui rend `SeriesGallery` dans
        // ses propres pages en a besoin. D'où l'opt-out explicite plutôt qu'un
        // garde sur `injectRoutes`, qui priverait cet usage-là de ses styles.
        if (theme !== 'none') {
          injectScript('page-ssr', `import ${JSON.stringify(themeFile)};`);

          // `base.css` articule ses trois blocs sur `data-hf-theme`, attribut que
          // rien n'écrivait : `theme: 'light'` et `theme: 'dark'` étaient donc
          // sans effet, tout site retombant sur le comportement `auto`.
          //
          // L'attribut est posé par script plutôt qu'en SSR parce que le plugin
          // ne rend le `<html>` que sur son layout de repli : dès qu'un site
          // passe son propre `layout`, ou rend `SeriesGallery` dans ses pages, le
          // document ne lui appartient plus. `head-inline` s'exécute en synchrone
          // dans le `<head>`, donc avant le premier paint — pas de flash.
          //
          // `auto` n'émet rien : son comportement est déjà celui du CSS nu, et un
          // attribut superflu sur chaque page du site ne rendrait aucun service.
          // Sans JavaScript, on retombe donc sur `auto` — la dégradation reproduit
          // exactement le comportement d'avant ce correctif.
          if (theme === 'light' || theme === 'dark') {
            injectScript(
              'head-inline',
              `document.documentElement.dataset.hfTheme=${JSON.stringify(theme)}`,
            );
          }
        }

        // Usage dans src/content.config.ts du projet consommateur :
        //   import { seriesCollection } from 'virtual:hyperfocale/collection';
        //   export const collections = { series: seriesCollection };
        // Si collectionName est personnalisé, déclarez la collection avec le bon nom :
        //   export const collections = { 'brands-fr': seriesCollection };
        const virtualModulePlugin: Plugin = {
          name: 'vite-plugin-hyperfocale-virtual',
          resolveId(id) {
            if (id === VIRTUAL_MODULE_ID) {
              return RESOLVED_VIRTUAL_MODULE_ID;
            }
            if (id === VIRTUAL_LAYOUT_ID) {
              return RESOLVED_VIRTUAL_LAYOUT_ID;
            }
            return undefined;
          },
          load(id) {
            // Ré-export du layout (consommateur ou repli interne) pour les routes injectées.
            if (id === RESOLVED_VIRTUAL_LAYOUT_ID) {
              return `export { default } from ${JSON.stringify(layoutFile)};`;
            }
            if (id === RESOLVED_VIRTUAL_MODULE_ID) {
              // Le module virtuel délègue à `seriesSchema()` au lieu de redéclarer
              // le shape : la copie textuelle qui vivait ici avait déjà divergé de
              // `src/schema.ts` (ni `attachments`, ni `files`, §1.9), et les sites
              // qui l'utilisent héritaient d'un schéma en retard sur la spec.
              return `
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { seriesSchema } from ${JSON.stringify(schemaFile)};

export const seriesCollection = defineCollection({
  // Les dossiers en \`_\`, node_modules et __MACOSX ne se publient jamais (§4.2).
  loader: glob({
    pattern: ['**/index.md', '!**/_*/**/*', '!**/node_modules/**/*', '!**/__MACOSX/**/*'],
    base: './src/content/${collectionName}',
  }),
  schema: (ctx) => seriesSchema(ctx, { dateRequired: ${JSON.stringify(dateRequired)} }),
});
`;
            }
            return undefined;
          },
        };

        updateConfig({
          vite: {
            plugins: [virtualModulePlugin],
            define: {
              'import.meta.env.HYPERFOCALE_PREFIX': JSON.stringify(prefix),
              'import.meta.env.HYPERFOCALE_PAGE_SIZE': JSON.stringify(pageSize),
              'import.meta.env.HYPERFOCALE_THEME': JSON.stringify(theme),
              'import.meta.env.HYPERFOCALE_COLLECTION_NAME': JSON.stringify(collectionName),
              'import.meta.env.HYPERFOCALE_DATE_REQUIRED': JSON.stringify(dateRequired),
              ...(feedSite ? { 'import.meta.env.HYPERFOCALE_SITE': JSON.stringify(feedSite) } : {}),
              'import.meta.env.HYPERFOCALE_GALLERY_LAYOUT': JSON.stringify(galleryLayout),
              'import.meta.env.HYPERFOCALE_IMAGE_OPTIMIZATION': JSON.stringify(imageOptimization),
              'import.meta.env.HYPERFOCALE_COMPONENT_STYLES': JSON.stringify(componentStyles),
              // Trace des appels à getCollection — `HYPERFOCALE_DEBUG_CACHE=1 astro build`.
              'import.meta.env.HYPERFOCALE_DEBUG_CACHE': JSON.stringify(
                process.env['HYPERFOCALE_DEBUG_CACHE'] === '1',
              ),
            },
          },
        });
      },
      // Le module virtuel n'avait aucune déclaration de type : un
      // `import { seriesCollection } from 'virtual:hyperfocale/collection'`
      // échouait à `astro check` (ts2307), et une déclaration maison en `any`
      // rendait `entry.data` inconnu. Astro référence ce fichier depuis
      // `.astro/types.d.ts`, déjà inclus par le tsconfig du site.
      'astro:config:done': ({ injectTypes }) => {
        injectTypes({ filename: 'virtual-collection.d.ts', content: VIRTUAL_COLLECTION_TYPES });
      },
    },
  };
}

/**
 * Déclaration de `virtual:hyperfocale/collection`. Le schéma est celui de
 * `seriesSchema` : `date` y est typée requise même quand `dateRequired: false`
 * la rend optionnelle à l'exécution (voir `SeriesDataOptionalDate`).
 *
 * @internal Exporté pour les tests.
 */
export const VIRTUAL_COLLECTION_TYPES = `declare module 'virtual:hyperfocale/collection' {
  export const seriesCollection: import('astro/content/config').CollectionConfig<
    ReturnType<typeof import('@regrets/hyperfocale').seriesSchema>
  >;
}
`;

// Surface publique du schéma. Les vocabulaires de `schema.ts` sont
// exposés ici, et pas seulement `CONTENT_TYPES` : un consommateur qui écrit un
// formulaire, un lint ou un import depuis un CMS a besoin des valeurs licites,
// et rien ne justifie qu'il doive passer par `/helpers` — un sous-chemin qui
// importe `astro:content` et n'est donc pas chargeable hors runtime Astro.
export {
  seriesSchema,
  baseSeriesSchema,
  CONTENT_TYPES,
  ATTACHMENT_KINDS,
  EMBED_PLATFORMS,
  ORIGINAL_EXTENSIONS,
  PROJECT_STATUSES,
} from './schema.js';
export type {
  SeriesData,
  SeriesDataOptionalDate,
  SectionData,
  ContentType,
  Attachment,
  AttachmentKind,
  Embed,
  EmbedPlatform,
  OriginalExtension,
  ProjectStatus,
} from './schema.js';
export { PRESETS, PRESET_ALIASES, resolvePreset } from './presets.js';
export type { PresetName, DeprecatedPresetName, PresetConfig } from './presets.js';
