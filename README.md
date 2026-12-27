# @regrets/hyperfocale

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Astro](https://img.shields.io/badge/Astro-7.x-FF5D01?logo=astro&logoColor=white)](https://astro.build)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![npm](https://img.shields.io/badge/npm-%40regrets%2Fhyperfocale-CB3837?logo=npm&logoColor=white)](https://www.npmjs.com/package/@regrets/hyperfocale)

> Transformez un dossier de photos en galerie complète — routes, pagination, lightbox et thème — sans écrire une seule page Astro.

> **Spec** : [`izo/hyperfocale-spec`](https://github.com/izo/hyperfocale-spec), **2.20-draft**. Depuis la v0.20.0, le plugin couvre la v2.11 (et en suit les évolutions jusqu'à la 2.20 : l'alignement est au CHANGELOG, et ce que les tests de conformité en vérifient — comme ce qu'ils n'exercent pas — est dit sous *Ingestion → Conformité*) : les originaux (§1.9) sont ignorés — ni galerie, ni pièce jointe, ni fichier copié au build —, la garde les retire du snapshot publié (§4.11), et le profil `project` (G.12) avait son preset, retiré en 0.25.0. Un dossier de travail se publie toujours par export, jamais tel quel (G.12).

Plugin d'intégration **Astro 7** pour sites de photographie. Ajoute en une ligne de config un système complet de **séries photo** : content collection, routes automatiques, composants, helpers TypeScript et thème CSS configurable.

---

## Fonctionnalités

- **Zéro config requise** — une ligne dans `astro.config.mjs` suffit
- **CLI `init`** — crée ou met à jour `src/content.config.ts` automatiquement
- **Ingestion** — snapshot, diff, validation et providers filesystem, iCloud Drive, Dropbox et WebDAV (`/ingest`, spec couche 4) : le provider alimente un dossier, le Content Layer lit ce dossier
- **Routes injectées** — `/series/`, `/series/[slug]/`, pagination native
- **9 composants prêts** — `SeriesCard`, `SeriesList`, `SeriesGallery`, `SeriesLightbox`, `SeriesAttachments`, `SeriesEmbeds`, `SeriesFilter`, `SeriesMap`, `SeriesMasonry`
- **Contenus embarqués** — Vimeo, YouTube, SoundCloud… chargés en façade, l'iframe n'arrive qu'au clic
- **Lightbox native** — navigation clavier ←/→/Esc, aucune dépendance externe
- **Thème configurable** — CSS custom properties `--hf-*` surchargeables
- **Schéma extensible** — ajoutez vos champs via `.extend()` Zod
- **Images optimisées** — WebP, srcset et dimensions générés au build par Astro
- **TypeScript first** — types complets, 0 erreur de compilation garantie

---

## Installation

### 1. Installer le plugin

```bash
npm install @regrets/hyperfocale
```

Aucun registre à configurer, aucun jeton : le paquet est publié sur le npm
public. *(Il vivait sur GitHub Packages, qui exige une authentification même
pour un paquet public — donc un jeton en local, en CI et au déploiement de
chaque site consommateur.)*

### 2. Initialiser la content collection

```bash
npx hyperfocale init
```

Pour une collection au nom personnalisé (`collectionName`, ou un preset comme `portfolio` → `projects`) : `npx hyperfocale init --collection projects`.

Le CLI crée ou met à jour `src/content.config.ts` pour enregistrer la collection `series`. Idempotent — relancez-le sans risque si le fichier existe déjà.

Sur un fichier existant, `init` ne fusionne que le cas trivial (un objet `collections` sans définition imbriquée) et écrit d'abord une sauvegarde `content.config.ts.bak`. Dès que `collections` contient des `defineCollection({ … })`, des objets ou des tableaux, il laisse le fichier intact et affiche les lignes à ajouter à la main.

### 3. Activer l'intégration

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import hyperfocale from '@regrets/hyperfocale';

export default defineConfig({
  integrations: [
    hyperfocale({
      prefix: '/series',  // préfixe des routes           (défaut)
      pageSize: 12,       // images par page              (défaut)
      theme: 'auto',      // 'light' | 'dark' | 'auto' | 'none'  (défaut 'auto')
      collectionName: 'series', // nom de la collection   (défaut)
      dateRequired: true,       // `date` obligatoire      (défaut)
    }),
  ],
});
```

C'est tout — votre site génère maintenant des routes `/series/` automatiquement.

### Options

| Option | Type | Défaut | Description |
|--------|------|--------|-------------|
| `preset` | `PresetName` | — | Profil de domaine : pré-remplit `prefix`, `collectionName` et `dateRequired` (voir ci-dessous). Toute option explicite l'emporte. |
| `prefix` | `string` | `'/series'` | Préfixe des routes injectées. Doit commencer par `/`. |
| `pageSize` | `number` | `12` | Nombre d'images par page dans la galerie paginée (≥ 1). |
| `theme` | `'light' \| 'dark' \| 'auto' \| 'none'` | `'auto'` | Thème CSS injecté. `'auto'` suit `prefers-color-scheme`. `'none'` n'injecte **aucune** feuille — voir *Couche data seule*. |
| `collectionName` | `string` | `'series'` | Nom de la content collection à enregistrer. Les helpers lisent cette collection et ses `media/` — y compris sous un autre nom (`projects` avec le preset `portfolio`). |
| `dateRequired` | `boolean` | `true` | Si `false`, le champ `date` devient optionnel (collections non temporelles : marques, produits). |
| `imageOptimization` | `'auto' \| 'disabled'` | `'auto'` | `'disabled'` sert les fichiers d'origine sans passer par `astro:assets` (voir *Déploiement*). |
| `componentStyles` | `'inline' \| 'none'` | `'inline'` | Feuilles des composants qui portent la leur (`SeriesAttachments` depuis la 0.24.0). `'inline'` : émise par le composant, une fois par page, seulement s'il rend quelque chose. `'none'` : rien n'est émis, le site importe `@regrets/hyperfocale/styles/attachments.css` — voir *Thème → Feuilles des composants et cascade layers*. |
| `listRoute` | `boolean` | `true` | `false` : l'index `/{prefix}/` n'est pas injecté (le site fournit le sien). |
| `injectRoutes` | `boolean` | `true` | `false` : aucune route injectée, le site câble ses pages avec les helpers et composants. |
| `legacyPaginationRedirects` | `boolean` | `true` | `false` : pas de redirection depuis l'ancienne pagination `/{chemin}/{n}/` (jusqu'à la spec 2.12) vers `/{chemin}/page/{n}/` — une page de moins par page de galerie, pour un site créé après la 0.25. |
| `layout` | `string` | — | Chemin (depuis la racine du projet) d'un layout `.astro` du site qui enveloppe les routes injectées. Absent : document HTML minimal interne. Voir *Layout du site*. |

### Layout du site

Avec l'option `layout`, chaque route injectée (liste, détail, pages de galerie) rend son contenu dans **votre** layout, qui reçoit ces props et place le contenu avec `<slot />` :

| Prop | Type | Origine |
|------|------|---------|
| `title` | `string` | Titre de la série (`Titre — Page N` sur les pages de galerie) ; `Séries photo` sur la liste. |
| `description` | `string \| undefined` | `description` de la série. |
| `ogImage` | `unknown` | `cover` de la série, telle que résolue (`ImageMetadata`, URL ou `undefined`). |
| `lang` | `string \| undefined` | `lang` de la série. |
| `schema` | `object \| undefined` | Objet JSON-LD (`ImageGallery`) à sérialiser **vous-même** dans la page. |

```astro
---
// src/layouts/Site.astro
import { scriptJson } from '@regrets/hyperfocale/components';

const { title, description, lang = 'fr', schema } = Astro.props;

// `schema` est un objet, pas une chaîne : le sérialiser avec `JSON.stringify`
// seul laisse passer `<` — un titre contenant `</script>` fermerait la balise.
// `scriptJson` échappe `<` en `\u003c`, que `JSON.parse` restitue tel quel.
const schemaJson = schema && scriptJson(schema);
---
<html lang={lang}>
  <head>
    <title>{title}</title>
    {description && <meta name="description" content={description} />}
    {schemaJson && <script is:inline type="application/ld+json" set:html={schemaJson} />}
  </head>
  <body><slot /></body>
</html>
```

Le layout interne du plugin applique cet échappement ; un layout de site qui écrirait `set:html={JSON.stringify(schema)}` rouvrirait l'injection.

### Profils de domaine (`preset`)

Le plugin ne sert pas que des galeries photo. Un `preset` pré-remplit les trois options structurantes d'un domaine — ces profils sont standardisés en Annexe G de la spec :

```js
hyperfocale({ preset: 'portfolio' })   // → collection `projects`, routes sous /projets
```

| Preset | Collection | Préfixe | `dateRequired` | L'atome |
|--------|-----------|---------|----------------|---------|
| `series` | `series` | `/series` | `true` | Une série photo |
| `portfolio` | `projects` | `/projets` | `false` | Un projet |
| `music` | `albums` | `/discographie` | `false` | Une sortie (album, EP, single) |
| `catalog` | `items` | `/catalogue` | `false` | Une pièce du catalogue |
| `press` | `articles` | `/presse` | `true` | Un article |
| `recipe` | `recipes` | `/recettes` | `false` | Une recette |
| `event` | `events` | `/evenements` | `true` | Un événement |
| `app` | `apps` | `/applications` | `false` | Une application |
| `book` | `books` | `/livres` | `false` | Un livre lu |
| `place` | `places` | `/lieux` | `false` | Un lieu |
| `screen` | `screens` | `/ecrans` | `false` | Un écran |

Les onze profils de l'Annexe G sont couverts. Seuls `series`, `press` et `event` exigent une date : ailleurs le contenu est intemporel — une recette, un lieu, une démo non datée restent valides.

Le profil Projet (G.12) a quitté la spec web à la 2.14 pour [Hyperfocus](https://github.com/izo/hyperfocus), que ce plugin ne prend pas en charge : le preset `project` (collection `work`, `/suivi`) est **retiré depuis la 0.25.0**. Le bloc `project:` reste accepté par le schéma (statut inconnu et clés inconnues conservés) et `PROJECT_STATUSES` reste exporté, mais aucun composant ne les rend. Un site qui utilisait le preset reste sur la 0.24.x, ou déclare la collection `work` lui-même.

Toute option explicite l'emporte sur le preset : `hyperfocale({ preset: 'music', prefix: '/albums' })` garde la collection `albums` mais sert `/albums`.

Les préfixes sont localisés en français. La spec les donne en anglais, mais sa colonne `prefix` est une **recommandation** — §2.0.1 autorise un preset à fixer le sien.

Chaque profil se dote de son propre bloc d'extension au frontmatter — `music:`, `book:`, `place:`… Le schéma les laisse passer tels quels (`z.looseObject`) : leur forme est décrite par l'Annexe G, pas validée par le plugin.

> **`photo` est déprécié.** C'était le nom du profil canonique avant que l'Annexe G ne le standardise sous le nom `series`. Il continue de fonctionner à l'identique, avec un avertissement au build, et sera retiré en 1.0.

---

## Ajouter une série

Créez un dossier dans `src/content/series/` :

```
src/content/series/bretagne-2024/
├── index.md
└── media/
    ├── 01.jpg
    ├── 02.jpg
    └── 03.webp
```

```yaml
# src/content/series/bretagne-2024/index.md
---
title: "Bretagne 2024"
date: 2024-06-15
description: "Côtes sauvages du Finistère"
cover: "./media/01.jpg"
location: "Finistère, France"
---

Texte libre affiché avant la galerie de photos.
```

La série apparaît automatiquement sur `/series/`. Formats acceptés : `.jpg` `.jpeg` `.png` `.webp` `.avif`

#### Dates de frontmatter

Le jour d'une série est celui que l'auteur a **écrit** (§1.3, §1.6) : les dix premiers caractères, sans conversion de fuseau. `date: 2026-06-15T23:30:00-05:00` est le 15 juin, alors que son instant tombe le 16 en UTC ; le tri, les flux, le sitemap et le filtre par année suivent ce jour. Le schéma ramène une date ISO 8601 valide à **minuit UTC du jour écrit** : l'heure et le fuseau sont écartés, §1.3 les ignore.

Astro lit pourtant un horodatage **non guillemeté** en `Date`, et perd son fuseau d'écriture avant que le schéma ne le voie. `seriesLoader` le rétablit en lisant le fichier avec le lecteur de la validation (YAML 1.2 *core*, où la date reste une chaîne) : peu importe comment la clé est écrite — entre guillemets, avec une espace avant `:`, derrière une ancre, en style flux. Avec `glob()` — la collection que génère `hyperfocale()` —, guillemetez une date qui porte une heure et un fuseau (`date: "2026-06-15T23:30:00-05:00"`) : une date sans heure, ou à fuseau `Z`, n'en a pas besoin. Pour un corpus que l'ingestion a validé, préférez `seriesLoader` : c'est le seul chemin qui lit comme elle.

### Champs du frontmatter

Le schéma Zod complet (`seriesSchema`) accepte 19 champs. Seul `title` est toujours requis ; `date` l'est sauf si `dateRequired: false` ou `type: section`. Le schéma est en mode `looseObject` — vos champs custom passent sans configuration.

| Champ | Type | Défaut | Description |
|-------|------|--------|-------------|
| `title` | `string` | — (requis) | Titre de la série |
| `date` | `date` | — (requis¹) | Date ISO. Tri décroissant sur la liste |
| `type` | `'series' \| 'section'` | `'series'` | `section` → page d'index de rubrique, pas une série (voir ci-dessous) |
| `description` | `string` | — | Description courte affichée sur la card |
| `cover` | `image` | — | Couverture. Première image si absent (`getSeriesCover`) |
| `location` | `string` | — | Lieu associé à la série |
| `lang` | `string` | — | Code langue (ex. `fr`, `en`) |
| `published` | `boolean` | `true` | **Déprécié** — `false` → masquée en production. Faites `draft: true` (voir ci-dessous) |
| `draft` | `boolean` | `false` | `true` → masquée en production (visible en dev) |
| `featured` | `boolean` | `false` | Mise en avant (`querySeries({ featured })`) |
| `tags` | `string[]` | `[]` | Tags libres (`getAllTags`, filtre `querySeries`) |
| `lineup_order` | `number` | — | Ordre d'une sous-série dans le line-up de son conteneur (§1.8) |
| `alt_description` | `string` | — | Texte alternatif de la série |
| `private` | `boolean` | `false` | Marque la série comme privée |
| `download` | `boolean` | `false` | Autorise le téléchargement des originaux |
| `iptc` | `object` | — | Métadonnées IPTC (voir ci-dessous) |
| `images` | `ImageEntry[]` | — | Liste d'images curée — trois formes acceptées (voir ci-dessous) |
| `attachments` | `AttachmentMeta[]` | — | Métadonnées des documents joints locaux |
| `files` | `RemoteFile[]` | — | Documents joints en mode distant |
| `embeds` | `Embed[]` | — | Médias hébergés chez un tiers et joués dans la page — Vimeo, YouTube, SoundCloud… (§1.11, voir ci-dessous) |

¹ Optionnel si l'intégration est configurée avec `dateRequired: false`, ou si l'entrée déclare `type: section`.

> **`published` est déprécié.** `published: false` fait exactement ce que fait `draft: true`, en logique inverse — deux façons d'écrire la même chose, dont une seule est standardisée par la spec (§1.3). C'est `draft` qui reste.
>
> Le champ continue de fonctionner à l'identique et sera retiré en 1.0. Un build qui rencontre une série `published: false` l'annonce une fois, en nommant les séries concernées. La migration : remplacer `published: false` par `draft: true`, et supprimer les `published: true` — ils ne faisaient rien.
>
> `querySeries({ published })` suit le même sort : préférez `querySeries({ draft })`.

**Bloc `iptc`** (tous optionnels, mode `looseObject`) : `creator`, `credit`, `copyright`, `keywords[]`, `city`, `province`, `country`, `country_code`, `camera`, `lens`, `film`, `headline`, `instructions`, `source`, `gps: { lat, lng }`.

Le champ `iptc.gps` alimente `<SeriesMap>`. Le schéma en refuse une latitude hors de -90…90 ou une longitude hors de -180…180, et `iptc.country_code` doit être un code ISO 3166-1 alpha-2 attribué, en majuscules (`FR` : ni `fr`, ni `FRA`, ni `UK`, ni `XK`). Ces deux contrôles de l'Annexe A n'ont pas de code de diagnostic dans le §4.10 : `hyperfocale validate --astro-schema` les rend en `x-schema-invalid`.

---

## Modes avancés

### Pages d'index de section

Un corpus un peu grand range ses séries par rubriques. Un `index.md` posé sur un dossier de rangement n'est pas une série : il n'a pas de date, et il n'a rien à faire dans la liste des séries. Il se déclare `type: section` (spec §1.10) :

```yaml
---
type: section
title: "Archives"
description: "Séries anciennes, rangées par époque."
---

Texte affiché en tête de la page de rubrique.
```

`date` n'est alors pas requise, et l'entrée est écartée de `getSeriesList()`, `querySeries()`, `getAllTags()`, `getAllCollections()` et des routes générées. Les séries rangées dans le dossier restent, elles, des séries à part entière.

Deux helpers pour construire la page de rubrique :

```ts
const sections = await getSections();       // → les entrées `type: section`, triées par slug
if (isSection(entry)) { /* … */ }           // → discriminant explicite
```

La distinction se lit **uniquement** dans `type` : une série sans `date` reste une série invalide, jamais une section devinée.

### Séries imbriquées (conteneur)

Une **série conteneur** regroupe des sous-séries liées éditorialement — un festival et ses concerts, un mariage et ses moments (spec §1.8). Elle reste une série à part entière : son propre `index.md` daté, sa galerie éventuelle, et en fin de page le **line-up** de ses sous-séries.

```
src/content/series/festival-2024/
├── index.md              ← le conteneur (title + date requis)
├── media/                ← optionnel : ses photos propres
├── set-aurore/
│   ├── index.md
│   └── media/
└── set-crepuscule/…
```

Les deux niveaux d'URL sont générés automatiquement : `/series/festival-2024/` et `/series/festival-2024/set-aurore/`. Le line-up s'affiche sur la page du conteneur, sans configuration.

**Ne pas confondre avec le rangement.** `archives/music/concerts/<slug>/` est une série rangée en profondeur, pas une sous-série : aucun dossier traversé ne porte d'`index.md`. L'imbrication commence quand un dossier **porteur d'un `index.md`** en contient un autre — et elle est limitée à un niveau.

Le line-up est trié par date décroissante. Pour un ordre éditorial, `lineup_order` prime :

```yaml
# festival-2024/set-crepuscule/index.md
lineup_order: 1   # passe devant, quelle que soit sa date
```

Les sous-séries sans `lineup_order` suivent celles qui en ont, entre elles par date décroissante. Le helper est exposé pour composer vos propres pages :

```ts
const lineup = await getSubSeries('festival-2024');  // Series[]
```

### Collections hiérarchiques

Les slugs peuvent être imbriqués : un dossier `voyages/asie/tokyo-2024/` produit le slug `voyages/asie/tokyo-2024`, servi par les routes catch-all. Le premier segment est la **collection parente**, exploitable via les helpers :

```ts
getParentCollection('voyages/asie/tokyo-2024'); // → 'voyages'
const cols = await getAllCollections();          // → [{ slug: 'voyages', count: 12 }, …]
const asie = await querySeries({ collection: 'voyages' });
```

### Images et documents distants

Par défaut, les images sont lues dans `media/` et optimisées par Astro. Vous pouvez à la place référencer des URL distantes dans le frontmatter — elles **priment** sur `media/` :

```yaml
# Images hébergées ailleurs (CDN, S3…)
images:
  - url: "https://cdn.exemple.com/tokyo/01.jpg"
    alt: "Shibuya de nuit"
    width: 1600
    height: 1067

# Documents joints distants
files:
  - url: "https://cdn.exemple.com/tokyo/carnet.pdf"
    title: "Carnet de voyage"
    kind: document   # video | audio | document | file (auto-détecté si absent)
```

Le tableau `images:` accepte **quatre formes**, mélangeables — les deux premières sont celles de la spec (§1.5, §1.5.1), les deux autres des extensions du plugin pour curer l'ordre et les `alt` d'images locales :

```yaml
images:
  - url: "https://cdn.exemple.com/01.jpg"   # forme longue (§1.5)
    alt: "Shibuya de nuit"
  - "./media/04.jpg"                        # forme courte, relative à index.md (§1.5.1, v2.12)
  - file: "02.jpg"                          # fichier de media/, par nom
    alt: "Ruelle de Golden Gai"
  - src: "./media/03.jpg"                   # asset traité par image() du site
```

Une `url` — longue ou courte — est absolue, absolue au site (`/…`) ou relative à `index.md` (`./media/01.jpg`) : elle se résout comme une entrée du manifeste, une entrée relative devenant un asset optimisé de `media/` (spec 2.12). C'est la place d'un **ordre éditorial** : dans une source distante (Dropbox, WebDAV), un ordre de galerie qui n'est pas l'ordre alphabétique des noms s'écrit dans `images:`, jamais dans un `images.json` — l'ingestion le classe `derived` et le régénère, l'ordre de l'auteur serait perdu sans diagnostic (§1.5.1).

Les documents joints **locaux** (tout fichier non-image dans `media/`) sont détectés automatiquement ; le bloc `attachments:` permet d'y attacher un titre/description :

```yaml
attachments:
  - file: "interview.mp3"
    title: "Entretien avec l'artiste"
    description: "12 min, français"
```

### Manifeste d'images externalisé

Le tableau `images:` du frontmatter suppose une liste écrite à la main. Dès qu'elle est **générée** — synchronisation CDN, pipeline d'optimisation, export depuis un catalogue — l'inscrire dans le frontmatter mélange donnée dérivée et donnée éditoriale : chaque resynchronisation réécrit `index.md` et pollue son historique Git.

Un fichier `images.json` posé à côté d'`index.md` isole cette liste (spec §1.5.1) :

```
bretagne-2024/
├── index.md
├── images.json
└── media/
```

```json
{
  "images": [
    { "url": "./media/03.jpg", "alt": "Phare de la Pointe Saint-Mathieu" },
    "./media/01.jpg",
    { "url": "https://cdn.exemple.com/bretagne/final.jpg", "width": 3000, "height": 2000 }
  ],
  "files": [
    { "url": "https://cdn.exemple.com/bretagne/carnet.pdf", "title": "Carnet" }
  ]
}
```

Les deux formes sont acceptées : une chaîne équivaut à `{ "url": <chaîne> }`.

| Règle | Comportement |
|-------|--------------|
| Priorité | `images:` du frontmatter > `images.json` > scan de `media/` |
| Ordre | L'ordre du tableau fait foi — aucun tri alphabétique |
| Résolution | URL absolue (`https://…`), chemin absolu au site (`/…`), ou relatif à `index.md` (`./media/01.jpg`). Seul le relatif désigne un asset local : il est résolu par Astro, donc optimisé, avec ses dimensions réelles |
| Couverture | `cover` du frontmatter, sinon la première entrée du tableau |
| Robustesse | JSON illisible, clé `images` absente ou non-tableau, fichier de plus de 1 Mio ou JSON de plus de 32 niveaux (§1.12, *Bornes de lecture*) : repli silencieux sur `media/`, avec un avertissement en console. **Jamais d'échec de build** |

Les trois modes sont exclusifs par série. Une série portant à la fois un `images:` et un `images.json` déclenche un avertissement — le frontmatter l'emporte.

### Déploiement et optimisation des images

Par défaut, `astro:assets` traite les images au build : conversion WebP, dimensions, et `srcset` haute densité pour les écrans Retina.

**Le `srcset` est omis en développement.** Quand un site délègue l'optimisation à son hébergeur — `@astrojs/vercel`, `@astrojs/netlify`, Cloudflare Images — les URLs générées pointent vers un endpoint (`/_vercel/image?…`) qui n'existe pas en local : chaque variante du `srcset` répondrait 404. Le rendu de production est inchangé.

Si vos images sont déjà optimisées en amont, ou servies par un CDN qui s'en charge, court-circuitez le traitement :

```js
hyperfocale({ imageOptimization: 'disabled' })
```

Les fichiers de `media/` sont alors servis tels quels, sans conversion ni redimensionnement. Les dimensions déclarées restent transmises au HTML, ce qui préserve la réservation d'espace et évite les décalages de mise en page.

**Ce que lisent les helpers.** `import.meta.glob` n'accepte qu'un motif littéral : les helpers globent donc **tout** `src/content/**/media/` — images (lues en mémoire, dimensions comprises), documents joints et `images.json` — quelle que soit la collection, puis filtrent par collection à l'exécution. Deux effets à connaître : une collection de votre site sans rapport avec le plugin voit quand même ses `media/` chargés au démarrage, en build comme en `astro dev` ; et tout document joint est copié dans `dist/`, **y compris celui d'une série `draft: true`** — `draft` masque une série, il ne protège pas ses fichiers (spec §1.6). Pour qu'un fichier ne parte pas, ne le mettez pas sous `src/content/` (voir *Corpus hors de `src/content/`*).

---

## Routes générées

| Route | Description |
|-------|-------------|
| `/series/` | Liste de toutes les séries (date calendaire décroissante ; à égalité, titre puis chemin ; sans date en dernier) |
| `/series/[slug]/` | Page d'une série — body + galerie paginée |
| `/series/[slug]/page/[n]/` | Pages suivantes de la galerie, `n` ≥ 2 |
| `/series/[slug]/[n]/` | Ancienne forme de la pagination (jusqu'à la spec 2.12) : redirigée vers `/page/[n]/`, sauf si une sous-série porte ce numéro pour slug |

Le préfixe `/series` est configurable via l'option `prefix`. Les slugs hiérarchiques (`voyages/asie/tokyo-2024`) sont gérés par des routes catch-all. La pagination passe sous `page/` (spec §1.6) : sans cela, la page 2 de la galerie d'un conteneur et sa sous-série dont le slug est `2` auraient la même URL. Un dossier nommé `page` directement dans une série est donc réservé.

**L'index n'est pas paginé** (#158, PERF-005). `/series/` rend toute la collection sur une page, ce qui reste raisonnable jusqu'à quelques centaines de séries. Au-delà, le plugin n'injecte pas de route paginée : un site qui en a besoin coupe la route d'index (`listRoute: false`) et écrit la sienne avec `querySeries`, `SeriesList` et `SeriesPagination` — la page 1 est `/series/`, les suivantes `/series/page/n/`, comme la galerie d'une série :

```astro
---
// src/pages/series/page/[n].astro — la page 1 se rend de la même façon dans src/pages/series/index.astro
import { querySeries } from '@regrets/hyperfocale/helpers';
import { SeriesList, SeriesPagination } from '@regrets/hyperfocale/components';

const PAGE_SIZE = 24;

export async function getStaticPaths() {
  const { pagination } = await querySeries({ limit: PAGE_SIZE });
  return Array.from({ length: pagination.totalPages }, (_, i) => ({ params: { n: String(i + 1) } }));
}

const page = Number(Astro.params.n);
const { items, pagination } = await querySeries({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
---

<SeriesList series={items} />
<SeriesPagination page={page} totalPages={pagination.totalPages} baseUrl="/series" />
```

Pour un `SeriesFilter` sur une grande collection, ne rendre que quelques séries et laisser `indexUrl` charger le reste à la première interaction (voir *Composants → SeriesFilter*).

---

## Flux de syndication et sitemap (Annexe E)

Avec `feeds: true`, l'intégration injecte les flux de syndication recommandés par l'Annexe E de la spec, et un sitemap. Désactivé par défaut : rien ne change pour un site existant.

```js
export default defineConfig({
  site: 'https://photos.example',   // obligatoire avec feeds: true
  integrations: [hyperfocale({ feeds: true })],
});
```

| URL | Contenu |
|-----|---------|
| `/{prefix}/feed.xml` | RSS 2.0, langue par défaut |
| `/{prefix}/feed.json` | JSON Feed 1.1, langue par défaut |
| `/{prefix}/<lang>/feed.xml`, `/{prefix}/<lang>/feed.json` | Les mêmes, pour chaque autre langue (champ `lang` des séries) |
| `/sitemap.xml` | Toutes les séries publiées, toutes langues, URLs absolues |

- **URLs absolues** : `site` est lu dans la configuration Astro. Sans lui, le build échoue avec un message qui le dit.
- **Un flux par langue** : une série sans `lang` appartient à la langue par défaut (`fr`). Chaque flux ne contient que les séries de sa langue.
- **Contenu** : les 20 séries les plus récentes, au plus. Chaque item a la description, la date, les mots-clés et la couverture (`enclosure` en RSS, `image` en JSON Feed). La taille de la couverture n'est pas connue du plugin : l'attribut `length` de l'enclosure vaut `0`.
- **Brouillons** : une série `draft: true` n'apparaît dans aucun flux ni dans le sitemap en production (spec §1.6).
- **Collision** : `/sitemap.xml` est une URL à la racine. Un site qui ajoute déjà `@astrojs/sitemap` doit choisir l'un des deux.

## Composants

```ts
import {
  SeriesCard,
  SeriesList,
  SeriesGallery,
  SeriesLightbox,
  SeriesAttachments,
  SeriesEmbeds,
  SeriesFilter,
  SeriesMap,
  SeriesMasonry,
} from '@regrets/hyperfocale/components';
```

### Props communes — langue, libellés, options par instance

Les 9 composants acceptent, en plus de leurs props propres :

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `locale` | `string` (BCP 47) | `'fr'` | Langue des libellés, des dates (`Intl.DateTimeFormat`), des nombres et tailles de fichier (`Intl.NumberFormat`) et des pluriels (`Intl.PluralRules`) |
| `labels` | `Partial<HyperfocaleLabels>` | — | Surcharges de libellés, clé par clé (voir *Libellés*) |
| `class` | `string` | — | Classe(s) ajoutée(s) à l'élément racine |
| `data-*`, `aria-*` | `unknown` | — | Reportés tels quels sur l'élément racine (une valeur `false` ou `undefined` est omise) ; un `aria-label` passé remplace celui du composant |

Les composants qui émettent un titre — `SeriesAttachments`, `SeriesEmbeds`, `SeriesCard` (et `SeriesList`, qui le transmet à ses cartes) — acceptent `headingLevel` (`1`–`6`, défaut `2`) pour s'insérer dans la hiérarchie de la page.

Sans `locale`, tout s'affiche comme avant la 0.23.0 : en français.

### Libellés — `HF_LABELS`

Le plugin livre deux dictionnaires complets, `fr` et `en`, exportés et typés :

```ts
import { HF_LABELS, resolveLabels, formatDate, formatFileSize } from '@regrets/hyperfocale/i18n';
// aussi exportés par '@regrets/hyperfocale/components'
```

Résolution d'un libellé : `labels` de l'instance → langue de la locale (`en-GB` → `en`) → `en` → `fr`. Une langue sans dictionnaire (`es`, `ja`, `ko`…) affiche donc les libellés anglais, mais ses dates, nombres et pluriels suivent bien la locale : passez `labels` pour traduire le texte. Les dates de frontmatter se lisent au jour **écrit** (§1.3) : `2024-03-01` ne recule pas d'un jour à l'ouest de Greenwich, et `2024-03-01T23:30:00-05:00` reste le 1er mars. Le jour est affiché en UTC, sur une date ramenée à minuit UTC de ce jour (voir *Dates de frontmatter*).

Les clés sont **stables** — en renommer ou en retirer une est un changement cassant. Les valeurs sont des gabarits à paramètres `{nom}` ; les clés plurielles prennent un objet indexé par catégorie CLDR (`one`, `other`… — `other` obligatoire).

| Clé | Composant | Paramètres | `fr` | `en` |
|-----|-----------|-----------|------|------|
| `card.link` | SeriesCard (`aria-label` du lien) | `{title}` | Voir la série : {title} | View series: {title} |
| `card.coverAlt` | SeriesCard (`alt` de repli) | `{title}` | Couverture de la série {title} | Cover of the series {title} |
| `card.locked` | SeriesCard (badge d'une série `private`) | — | Série privée | Private series |
| `card.tags` | SeriesCard (`aria-label` des mots-clés) | — | Mots-clés | Keywords |
| `route.backToList` | Routes `series-detail`, `series-page` (lien de retour) | — | Toutes les séries | All series |
| `route.page` | Route `series-page` (titre et en-tête) | `{n}` | Page {n} | Page {n} |
| `lineup.heading` | SeriesLineup | — | Dans cette série | In this series |
| `feed.title` | Flux RSS et JSON Feed (titre du canal) | — | Séries | Series |
| `feed.description` | Flux RSS et JSON Feed (description du canal) | — | Les séries publiées | Published series |
| `list.empty` | SeriesList | — | Aucune série disponible pour le moment. | No series available yet. |
| `image.alt` | SeriesGallery, SeriesMasonry (`alt` de repli) | `{n}` | Photo {n} | Photo {n} |
| `gallery.label` | SeriesGallery | — | Galerie photos | Photo gallery |
| `gallery.open` | SeriesGallery | `{n}` | Ouvrir l'image {n} | Open image {n} |
| `pagination.label` | SeriesGallery | — | Pagination de la galerie | Gallery pagination |
| `pagination.prev` | SeriesGallery | — | Page précédente | Previous page |
| `pagination.next` | SeriesGallery | — | Page suivante | Next page |
| `pagination.page` | SeriesGallery | `{n}` | Page {n} | Page {n} |
| `pagination.ellipsis` | SeriesPagination (trou entre pages) | — | … | … |
| `lightbox.label` | SeriesLightbox | — | Visionneuse d'images | Image viewer |
| `lightbox.close` | SeriesLightbox | — | Fermer la visionneuse | Close the viewer |
| `lightbox.prev` | SeriesLightbox | — | Image précédente | Previous image |
| `lightbox.next` | SeriesLightbox | — | Image suivante | Next image |
| `lightbox.imageAlt` | SeriesLightbox (client) | `{n}` `{total}` | Image {n} sur {total} | Image {n} of {total} |
| `lightbox.counter` | SeriesLightbox (client) | `{n}` `{total}` | {n} / {total} | {n} / {total} |
| `attachments.heading` | SeriesAttachments | — | Documents | Documents |
| `attachments.linkLabel` | SeriesAttachments (`aria-label` d'un lien, si format ou taille connus) | `{title}` `{details}` | {title} — {details} | {title} — {details} |
| `attachments.linkDetails` | SeriesAttachments (`{details}` quand format **et** taille sont connus ; sinon l'un des deux seul) | `{format}` `{size}` | {format}, {size} | {format}, {size} |
| `size.byte` · `size.kilobyte` · `size.megabyte` · `size.gigabyte` | SeriesAttachments | `{n}` (déjà localisé) | {n} o · Ko · Mo · Go | {n} B · KB · MB · GB |
| `embeds.heading` | SeriesEmbeds | — | Vidéos | Videos |
| `embeds.play` | SeriesEmbeds (lecteur d'écran) | `{label}` | Lire {label} | Play {label} |
| `filter.tags` | SeriesFilter | — | Tags | Tags |
| `filter.tagList` | SeriesFilter (`aria-label`) | `{tags}` | Tags : {tags} | Tags: {tags} |
| `filter.year` | SeriesFilter | — | Année | Year |
| `filter.allYears` | SeriesFilter | — | Toutes | All |
| `filter.location` | SeriesFilter | — | Lieu | Location |
| `filter.locationPlaceholder` | SeriesFilter | — | Filtrer par lieu… | Filter by location… |
| `filter.reset` | SeriesFilter | — | Réinitialiser | Reset |
| `filter.search` | SeriesFilter (recherche) | — | Rechercher | Search |
| `filter.searchPlaceholder` | SeriesFilter (recherche) | — | Titre, texte, lieu, mot-clé… | Title, text, place, keyword… |
| `filter.collection` | SeriesFilter (facette collection) | — | Collection | Collection |
| `filter.allCollections` | SeriesFilter (facette collection) | — | Toutes | All |
| `filter.visibility` | SeriesFilter (facette visibilité) | — | Visibilité | Visibility |
| `filter.visibilityAll` | SeriesFilter (facette visibilité) | — | Toutes | All |
| `filter.visibilityPublic` | SeriesFilter (facette visibilité) | — | Publiques | Public |
| `filter.visibilityPrivate` | SeriesFilter (facette visibilité) | — | Privées | Private |
| `filter.count` | SeriesFilter (client, pluriel sur `{shown}`) | `{shown}` `{total}` | {shown} série(s) affichée(s) sur {total} | {shown} series shown of {total} |
| `map.label` | SeriesMap | — | Carte géographique des séries | Map of the series |
| `map.empty` | SeriesMap | — | Aucune série avec coordonnées GPS. | No series with GPS coordinates. |
| `map.count` | SeriesMap (pluriel sur `{count}`) | `{count}` | {count} série(s) géolocalisée(s) | {count} geotagged series |

Fonctions exportées (pures, sans Astro) : `resolveLabels(locale?, overrides?)`, `formatLabel(template, params)`, `pluralLabel(forms, count, locale, params)`, `formatDate(date, locale, options?)`, `formatFileSize(bytes, locale, labels?)`. Types : `HyperfocaleLabels`, `HyperfocaleLabelKey`, `HfPluralForms`, `HeadingLevel`, `HyperfocaleInstanceProps`, `SeriesAttachmentItem`, `AttachmentLinkAttrs`.

### Exemple — badge de téléchargement sur un site multilingue (mathieu-drouet.com)

Un site anglais par défaut, en cinq langues (fr en es ja ko), en Tailwind v4, au dark mode par classe `.dark` et à ses propres jetons, sans le thème du plugin (`theme: 'none'`). Le ZIP d'une série est produit par le site et servi depuis son bucket : c'est un `Attachment` comme un autre. Il s'affiche en **badge** `↓ ZIP` à droite du titre de la série (`variant="inline"`), porte les attributs de suivi du site sur **le lien**, et annonce aux lecteurs d'écran « Série complète — ZIP, 46,0 Mo ».

```js
// astro.config.mjs — le site importe lui-même la feuille du composant (voir le CSS plus bas)
hyperfocale({ injectRoutes: false, theme: 'none', componentStyles: 'none' })
```

```astro
---
import SeriesAttachments from '@regrets/hyperfocale/components/SeriesAttachments.astro';
import type { HyperfocaleLabels, SeriesAttachmentItem } from '@regrets/hyperfocale/components';

const { locale, serie } = Astro.props; // locale : 'en' | 'fr' | 'es' | 'ja' | 'ko'

// fr et en sont livrés ; une langue non livrée retombe sur `en` pour chaque clé
// absente — y compris les unités de taille : les fournir.
const units = { 'size.byte': '{n} B', 'size.kilobyte': '{n} KB', 'size.megabyte': '{n} MB', 'size.gigabyte': '{n} GB' };
const labels: Record<string, Partial<HyperfocaleLabels>> = {
  en: {},
  fr: {},
  es: { ...units },
  ja: { ...units, 'attachments.linkLabel': '{title}（{details}）' },
  ko: { ...units },
};
const titles = { en: 'Full series', fr: 'Série complète', es: 'Serie completa', ja: 'シリーズ全体', ko: '시리즈 전체' };

const zip: SeriesAttachmentItem = {
  src: `/content/archives/${serie.id}/download.zip`,
  kind: 'file',
  title: titles[locale],
  size: 48_234_496,
  // Posés sur le lien, pas sur la racine : le suivi du clic de téléchargement.
  attrs: { 'data-track-event': 'download_started', 'data-track-kind': 'series_zip', 'data-track-slug': serie.id },
};
---

<div class="flex items-center gap-3">
  <h1>{serie.data.title}</h1>
  <SeriesAttachments attachments={[zip]} variant="inline" locale={locale} labels={labels[locale]} />
</div>
<!-- <span class="hf-attachments hf-attachments--inline">
       <a class="hf-attachments__badge" href="/content/archives/…/download.zip" download
          aria-label="Série complète — ZIP, 46,0 Mo" data-track-event="download_started" …>ZIP</a>
     </span>
     La flèche est un ::before (--hf-attachments-badge-icon) ; le nom accessible vient de attachments.linkLabel. -->
```

Et le CSS du site — la feuille du composant dans la couche `components` de Tailwind (ses utilitaires l'emportent, sa base ne l'écrase pas), les jetons mappés sur ceux du site :

```css
@import "tailwindcss";
@import "@regrets/hyperfocale/styles/attachments.css" layer(components);

/* Sur l'élément qui porte .dark (ici <html>) : les var() sont résolues là où
   elles sont déclarées, donc la bascule .dark suit sans rien dupliquer. */
:root {
  --hf-color-text: var(--foreground);
  --hf-color-text-muted: var(--muted-foreground);
  --hf-color-surface: var(--card);
  --hf-color-border: var(--border);
  --hf-color-accent: var(--primary);
  --hf-color-on-accent: var(--primary-foreground);
  --hf-attachments-bg: var(--card);
  --hf-attachments-bg-hover: var(--accent);
  --hf-font-sans: var(--font-sans);
  --hf-font-mono: var(--font-mono);
  --hf-card-radius: var(--radius);
  /* Le badge historique du site : mono 10 px, angles vifs — 48 × 20 px. */
  --hf-attachments-font-size-badge: 10px;
  --hf-attachments-radius: 0;
}
```

Sans `componentStyles: 'none'`, le badge s'affiche aussi — le composant émet alors sa feuille lui-même — mais hors couche : un utilitaire Tailwind posé par `class` (`mt-4`…) ne l'emporterait pas sur elle.

### `<SeriesCard series={s} />`

Card d'aperçu : cover, titre, date, description.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `series` | `Series` | — | Série à présenter |
| `prefix` | `string` | `/series` | Préfixe du lien |
| `headingLevel` | `1`–`6` | `2` | Niveau du titre de la carte |
| `coverImage` | `ResolvedImage` | — | Couverture résolue par l'appelant (sortie de `resolveSeriesMedia`), prioritaire sur `series.data.cover`. Rendue en `<img>` simple, sans `astro:assets` |
| `imageProvider` | `ImageProvider` | — | Fournisseur appliqué à `coverImage` : `(image, { width, height }) => ResolvedImage`. Si l'URL réécrite échoue, l'image retombe sur son URL d'origine (`data-hf-fallback`) |
| `variant` | `'default' \| 'overlay' \| 'text'` | `default` | `default` : couverture au-dessus du texte. `overlay` : texte posé sur la couverture. `text` : pas de couverture |
| `fields` | `('date' \| 'description' \| 'location' \| 'tags')[]` | `['date', 'description']` | Champs affichés sous le titre, dans cet ordre |
| `maxTags` | `number` | `5` | Nombre maximal de mots-clés affichés (si `tags` est dans `fields`) |
| `eager` | `boolean` | `false` | Couverture chargée tout de suite (au-dessus de la ligne de flottaison) |
| `sizes` | `string` | — | Attribut `sizes` de la couverture |
| `decorativeCover` | `boolean` | `false` | Couverture décorative : `alt` vide, quand le lien nomme déjà la série |
| `linkAttrs` | `Record<string, unknown>` | — | Attributs `data-*` / `aria-*` posés sur le lien (suivi d'un clic, par exemple) |

Une série `private: true` porte le badge « Série privée » (libellé `card.locked`) et la classe `hf-card--locked`.

### `<SeriesList series={arr} columns={3} />`

Grille responsive de `SeriesCard`.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `series` | `Series[]` | — | Tableau de séries |
| `columns` | `number` | `3` | Nombre de colonnes |
| `prefix` | `string` | `/series` | Préfixe des liens |
| `headingLevel` | `1`–`6` | `2` | Transmis à chaque `SeriesCard` |
| `coverImages` | `Record<string, ResolvedImage>` | — | Couvertures résolues, par `series.id` |
| `imageProvider` | `ImageProvider` | — | Transmis à chaque `SeriesCard` |
| `cardProps` | `(series, index) => Record<string, unknown>` | — | Options propres à chaque carte (variante, champs, couverture…), calculées par série. Point d'extension de la carte |
| `masonry` | `boolean` | `false` | Disposition en maçonnerie : colonnes CSS, cartes de hauteur naturelle |

```astro
<SeriesList
  series={series}
  cardProps={(s) => (s.data.private ? { variant: 'text' } : {})}
/>
```

### `<SeriesGallery images={imgs} page={1} totalPages={3} baseUrl="/series/slug" />`

Galerie paginée avec navigation entre les pages.

| Prop | Type | Description |
|------|------|-------------|
| `images` | `Array<ImageMetadata \| ResolvedImage>` | Images de la page courante |
| `page` | `number` | Numéro de page courant |
| `totalPages` | `number` | Nombre total de pages |
| `baseUrl` | `string` | URL de base pour la pagination |
| `allImages` | `Array<ImageMetadata \| ResolvedImage>` | Toutes les images de la série (lightbox, index de page) |
| `imageProvider` | `ImageProvider` | Fournisseur appliqué aux images résolues (`src`, `srcset`) |
| `columns` | `number` | Nombre de colonnes. Sans valeur, la grille s'adapte (vignettes d'au moins 220 px) ; deux colonnes sous 600 px |
| `masonry` | `boolean` (défaut `false`) | Disposition en maçonnerie, hauteurs naturelles |
| `eagerCount` | `number` (défaut `1`) | Nombre d'images chargées tout de suite, depuis la première |
| `sizes` | `string` | Attribut `sizes` des vignettes |

### `<SeriesLightbox images={allImgs} />`

Visionneuse plein écran, en `<dialog>` natif (`showModal()`). S'ouvre au clic sur une image, navigation ←/→/Esc. Le script client vit dans `components/lightbox-client.ts`.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `images` | `Array<ImageMetadata \| ResolvedImage>` | — | Toutes les images de la série |
| `loop` | `boolean` | `false` | Navigation qui boucle. Sans cela, les boutons arrivés au bout passent en `aria-disabled` |
| `decorativeAlt` | `boolean` | `false` | Images décoratives : `alt` vide et pas de légende, pour toute la série. Sans cela, la légende reprend le texte alternatif |

**Légende.** Le texte alternatif de l'image s'affiche sous elle ; une image sans `alt` n'a pas de légende.

**Précharge.** Les images voisines de l'image courante sont préchargées.

**Événements** (sur la `<dialog>`, `detail: { index }`) : `hf:lightbox-open` à l'ouverture, `hf:lightbox-navigate` à chaque changement d'image par les boutons, le clavier ou le swipe.

**API** (`window.hfLightbox`) : `open(index)`, `close()`, `setImages(list)` — pour une série déverrouillée après coup.

La lightbox affiche toujours l'URL d'origine : un `imageProvider` ne s'y applique pas.

**Poids — choix assumé** (audit PERF-004). Deux coûts, un seul traité :

- *Charge utile* : le JSON sérialisé dans chaque page ne porte que `src` et `alt` de chaque image — mais pour **toute** la série, répété sur chaque page de galerie. Le coût croît avec la taille de la série.
- *Poids des images* : la visionneuse charge l'original plein format, pas une variante redimensionnée. Les voisines sont préchargées, ce qui double ce coût.

Ce choix est voulu : une visionneuse sert à voir l'image entière, et le plugin ne sait pas redimensionner pour un site qui ne passe pas par `astro:assets`. Si les originaux sont trop lourds pour vos visiteurs, redimensionnez-les à la source (le dossier `media/`) plutôt que dans la lightbox. Deux pistes ont été étudiées et écartées ; rouvrir si le poids devient un vrai problème :

- une variante par `getImage()` — demanderait un fournisseur d'image dans la lightbox, donc de la sérialiser par image ;
- ne sérialiser que la page courante et ses voisines — la navigation au-delà obligerait à charger la suite à la demande.

### `<SeriesMasonry images={imgs} columns={3} />`

Galerie en maçonnerie (colonnes de hauteurs variables), alternative à `SeriesGallery`.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `images` | `Array<ImageMetadata \| ResolvedImage>` | — | Images à afficher |
| `columns` | `number` | `3` | Nombre de colonnes |
| `imageProvider` | `ImageProvider` | — | Fournisseur appliqué aux images résolues |

### `<SeriesAttachments attachments={att} heading="Documents" headingLevel={2} />`

Liste les documents joints non-image d'une série (vidéo, audio, PDF, fichiers). Alimenté par `getSeriesAttachments()`.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `attachments` | `SeriesAttachmentItem[]` | — | Documents joints résolus (`Attachment`, plus `attrs` optionnel) |
| `variant` | `'list' \| 'inline'` | `'list'` | `list` : section titrée, un lien par document, lecteurs pour la vidéo et l'audio. `inline` : badges compacts `↓ ZIP` à poser à côté d'un titre — racine `<span>`, ni titre, ni liste, ni lecteur (une vidéo devient un badge `MP4`) |
| `heading` | `string \| false` | libellé `attachments.heading` | Titre de la section (prioritaire sur `labels`). `false` ou `''` : aucun titre, la section reste nommée (`aria-label`) par le libellé. Sans effet en `inline` |
| `headingLevel` | `1`–`6` | `2` | Niveau du titre de section |
| `linkAttrs` | `AttachmentLinkAttrs \| (attachment, index) => AttachmentLinkAttrs` | — | Attributs posés sur **chaque lien** de téléchargement |
| `unstyled` | `boolean` | `componentStyles === 'none'` | N'émet pas la feuille du composant pour cette instance |

**Attributs par document.** `class`, `data-*` et `aria-*` passés au composant vont sur sa racine ; ceux d'`attachment.attrs` et de `linkAttrs` vont sur le **lien** du document — `class` s'ajoute à `hf-attachments__link` (ou `hf-attachments__badge`), `attrs` l'emporte sur `linkAttrs` clé par clé. Tout autre attribut est écarté (`on*`, `href`, `style`, `download`…), comme sur la racine. Les lecteurs vidéo et audio de la variante `list` n'ont pas de lien : ils ne reçoivent rien.

```astro
<SeriesAttachments
  attachments={docs}
  linkAttrs={(doc, i) => ({ 'data-track': 'attachment', 'data-index': i })}
/>
```

**Nom accessible.** Le badge de format est `aria-hidden` ; le lien porte un `aria-label` construit par `attachments.linkLabel` — « Notes de tournage — PDF, 1,2 Mo » — dès que le format ou la taille sont connus (sinon, le texte du lien suffit). Le format est l'extension du fichier (`ZIP`, `PDF`), celle du titre pour une `data:` URL (petit fichier inliné par Vite). La description, que l'`aria-label` masquerait, est reliée par `aria-describedby`. Un `aria-label` passé dans `attrs` remplace celui du composant.

Les tailles (`size`, en octets) s'affichent selon la locale : `2,4 Mo` en `fr`, `2.4 MB` en `en`.

**Styles.** Le composant n'a plus de `<style>` scopé : sa feuille (`@regrets/hyperfocale/styles/attachments.css`) est émise dans un `<style data-hf-styles="attachments">` juste avant lui, une seule fois par page, et seulement s'il rend quelque chose — une page sans document n'en reçoit rien. Avec `componentStyles: 'none'` ou `unstyled`, c'est au site de l'importer (voir *Thème → Feuilles des composants et cascade layers*). Classes stables : `hf-attachments`, `hf-attachments--inline`, `__heading`, `__list`, `__item`, `__link`, `__badge`, `__kind`, `__title`, `__description`, `__size`, `__player`, `__media`, `__caption`.

### `<SeriesEmbeds embeds={emb} heading="Vidéos" headingLevel={2} />`

Rend les contenus embarqués d'une série (§1.11) **en façade** : le poster s'affiche, l'iframe n'est insérée qu'au clic. Alimenté par `getSeriesEmbeds()`.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `embeds` | `Embed[]` | — | Contenus embarqués résolus |
| `heading` | `string` | libellé `embeds.heading` | Titre de la section (prioritaire sur `labels`) |
| `headingLevel` | `1`–`6` | `2` | Niveau du titre de section |

Deux raisons à la façade : onze lecteurs montés d'emblée plombent la page, et chacun dépose ses cookies avant même qu'on ait demandé à voir la vidéo. La façade est un `<a href>` vers la page de l'hébergeur — sans JavaScript elle reste un lien fonctionnel, il n'y a jamais de bouton mort.

Un embed dont `platform` n'est pas reconnue, ou dont l'`id` manque, se rend en lien : c'est la dégradation prévue par la spec, et elle vaut pour tout hébergeur que le plugin ne connaît pas.

**Content-Security-Policy.** La façade n'insère une iframe qu'au clic, vers l'un de ces hôtes — à autoriser dans `frame-src` si le site envoie une CSP :

| Plateforme | Hôte du lecteur |
|---|---|
| `vimeo` | `player.vimeo.com` |
| `youtube` | `www.youtube-nocookie.com` |
| `dailymotion` | `www.dailymotion.com` |
| `soundcloud` | `w.soundcloud.com` |
| `bandcamp` | `bandcamp.com` |
| `spotify` | `open.spotify.com` |

Sans ces hôtes dans `frame-src`, le lien de repli reste fonctionnel, mais le lecteur est bloqué par le navigateur. Un hébergeur absent de la table se rend en lien : aucune CSP n'a à le connaître.

⚠️ **Beaucoup d'hébergeurs restreignent leur lecteur au domaine déclaré.** Un embed qui refuse de se lancer en local n'est pas nécessairement cassé — c'est un contrôle à faire en production, pas au build.

### `<SeriesFilter series={arr} filters={['search','tags','date','location']} />`

Filtres interactifs sur une liste de séries : recherche plein texte, tags, année, lieu, collection, visibilité.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `series` | `Series[]` | — | Séries rendues au serveur. Les facettes se calculent sur elles |
| `filters` | `('search' \| 'tags' \| 'date' \| 'location' \| 'collection' \| 'visibility')[]` | `['search','tags','date','location']` | Filtres actifs |
| `prefix` | `string` | `/series` | Préfixe des liens générés |
| `indexUrl` | `string` | — | Index distant (JSON) : chargé à la première interaction, il remplace la liste rendue au serveur |

**Recherche** : insensible à la casse et aux accents, sur le titre, la description, le lieu et les mots-clés. Chaque mot doit se trouver quelque part.

**Facettes** : la collection n'apparaît qu'avec plusieurs collections ; la visibilité n'apparaît qu'avec une série `private: true`.

**Index distant** : un tableau de séries au format du filtre — `{ id, title, description?, date (année ou null), tags, location, url, collection?, private? }`. Les éléments sont rendus depuis un `<template>` ; les textes passent par `textContent`, jamais par `innerHTML`. En cas d'échec du chargement, la liste rendue au serveur reste en place et la prochaine interaction réessaie.

Les séries sont passées au script client dans un `<script type="application/json">` (avant la 0.23.0, ce JSON n'était pas rendu et le filtre restait inerte, #138). Un seul `SeriesFilter` par page : ses identifiants sont fixes.

### `<SeriesMap series={arr} height="400px" />`

Carte des séries géolocalisées (coordonnées lues dans `iptc.gps`).

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `series` | `Series[]` | — | Séries à placer sur la carte |
| `height` | `string` | — | Hauteur CSS de la carte |
| `prefix` | `string` | `/series` | Préfixe des liens générés |

### `<SeriesPagination page={2} totalPages={20} baseUrl="/series/slug" />`

Pagination d'une série. La page 1 est `{baseUrl}/`, les autres `{baseUrl}/page/{n}/` (spec §1.6). Au-delà de sept pages, les pages masquées sont remplacées par « … » (`pagination.ellipsis`), caché des lecteurs d'écran.

| Prop | Type | Description |
|------|------|-------------|
| `page` | `number` | Numéro de page courant |
| `totalPages` | `number` | Nombre total de pages |
| `baseUrl` | `string` | URL de base de la série |

`<SeriesGallery>` l'utilise pour sa propre pagination.

### `<SeriesLineup series={subSeries} prefix="/series" />`

Line-up des sous-séries d'un conteneur (spec §1.8) : un titre (`lineup.heading`) et un `SeriesList`. Rien ne s'affiche sans sous-série. C'est le bloc que la route `series-detail` place en bas de page.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `series` | `Series[]` | — | Sous-séries |
| `prefix` | `string` | `/series` | Préfixe des liens |
| `headingLevel` | `1`–`6` | `2` | Niveau du titre du bloc |
| `columns` | `number` | `3` | Colonnes de la liste |
| `cardProps` | `(series, index) => Record<string, unknown>` | — | Voir `SeriesList` |

### `<SeriesPoll series="clients/dupont" images={imgs} endpoint="/api/poll" />`

Sondage de notation d'une série livrée à un client (spec, Annexe G — profil Livraison, bloc `delivery:`). Le client appuie sur « Noter les photos », donne une note de 1 à 5 à **chaque** image, puis envoie ; l'envoi reste désactivé tant qu'il en manque une, et rien ne part avant l'appui sur le bouton. Une réponse déjà enregistrée est reprise au chargement et se corrige.

| Prop | Type | Défaut | Description |
|------|------|--------|-------------|
| `series` | `string` | — | Chemin de la série dans le corpus : la clé de la réponse |
| `images` | `{ file, src, alt? }[]` | — | Images à noter, dans l'ordre de la galerie ; `file` = chemin relatif à la série (`media/a.jpg`), comme dans `images.json` |
| `endpoint` | `string` | — | Route du site qui lit et enregistre la réponse |
| `headers` | `Record<string, string>` | — | En-têtes des deux requêtes (authentification du site). Écrits dans la page : jamais un secret durable |
| `headingLevel` | `1`–`6` | `2` | Niveau du titre |
| `unstyled` | `boolean` | selon `componentStyles` | Ne pas émettre la feuille |

Le composant n'émet que sa racine (`[data-hf-poll]`) et ses données : le formulaire est construit par son script client, et rien ne s'affiche sans image. Sa feuille (`@regrets/hyperfocale/styles/poll.css`) suit le régime de `SeriesAttachments`.

**Ce que le site fournit.** Le plugin ne connaît ni l'authentification ni le stockage. La route `endpoint` répond :

- `GET <endpoint>?series=<chemin>` → `{ "submitted": boolean, "scores": { "media/a.jpg": 4 } }` ;
- `POST <endpoint>`, corps `{ "series": "…", "scores": { "media/a.jpg": 4 } }` → 2xx une fois la réponse enregistrée.

Côté serveur, `@regrets/hyperfocale/delivery` (pur : ni `node:*`, ni astro, ni zod — chargeable dans un Worker) porte la règle : `validateScores(files, input)` (une note entière de 1 à 5 par image, rien d'autre), `buildPollDocument` / `parsePollDocument` (document de réponse v1, date du premier envoi conservée), `scoresByFile`, `readDelivery(frontmatter)`, `renderPoll` (rendu markdown, images classées par note), `pollResponsePath(series)` → `_responses/<série>/poll.json`. **La spec exige que le téléchargement d'une série `delivery.poll: true` soit refusé côté serveur tant qu'aucune réponse n'existe** : c'est au site de le faire, le composant ne fait qu'afficher.

**Événement.** `hf:poll-submitted` sur la racine (remonte), `detail: { series, scores, restored }` — à l'envoi, et quand une réponse existante est retrouvée (`restored: true`). C'est le signal pour afficher le lien de téléchargement.

**Images connues après authentification.** Un site qui ne peut pas rendre les images au build (série privée) monte le formulaire depuis son propre îlot :

```ts
import { mountSeriesPoll } from '@regrets/hyperfocale/components/poll-client';
import { resolveLabels } from '@regrets/hyperfocale/i18n';

const l = resolveLabels('fr');
const poll = mountSeriesPoll(element, {
  series, images, endpoint: '/api/poll', headers: { 'X-Private-Token': token },
  labels: { heading: l['poll.heading'], intro: l['poll.intro'], start: l['poll.start'], edit: l['poll.edit'],
    scoreLegend: l['poll.scoreLegend'], imageAlt: l['poll.imageAlt'], progress: l['poll.progress'],
    submit: l['poll.submit'], sending: l['poll.sending'], thanks: l['poll.thanks'], error: l['poll.error'] },
});
// poll?.destroy() au démontage
```

Classes stables : `hf-poll`, `__heading`, `__closed`, `__status`, `__form`, `__intro`, `__list`, `__item`, `__group`, `__legend`, `__figure`, `__image`, `__scores`, `__number`, `__score`, `__radio`, `__score-text`, `__actions`, `__button` (`--primary`), `__progress`, `__error`.

---

## Helpers

```ts
import {
  getSeriesList,
  getSeriesBySlug,
  getSeriesImages,
  paginateImages,
} from '@regrets/hyperfocale/helpers';
```

Tous les helpers qui lisent la collection acceptent un **nom de collection Astro** en
dernier argument. Sans argument, ils lisent celle qu'a configurée l'intégration
(`collectionName`), sinon `series` — le comportement historique.

C'est ce qu'attend un site **multilingue** qui tient une collection par locale : sans cet
argument, les helpers servaient la première collection interrogée à toutes les requêtes
suivantes du même build, silencieusement.

```ts
const en = await getSeriesList();              // collection configurée
const fr = await getSeriesList('series_fr');   // une autre collection du même build
```

Concerne `getSeriesList`, `getSeriesBySlug`, `getSections`, `getSubSeries`, `getAllTags`,
`getAllCollections`, et `querySeries` via l'option `collectionName`. Le cache est indexé
par collection : une lecture par collection et par build, pas une pour toutes.

### `getSeriesList(collectionName?)`

Toutes les séries triées par date décroissante. Écarte les pages d'index de section (`type: section`).

```ts
const series = await getSeriesList();
// Series[]
```

### `getAllSeries(collectionName?)`

La collection **brute**, telle que la rend Astro : aucun filtre, aucun tri. Sections, brouillons et dépubliés compris.

Pour le consommateur qui a ses propres règles de visibilité, de tri ou de pagination et ne peut pas hériter de celles du plugin. Sans lui, il devrait appeler `getCollection()` en direct et réimplémenter le cache que ce module tient déjà.

```ts
const brut = await getAllSeries('series_fr');
const visibles = brut.filter((s) => !s.data.private);  // règle propre au site
```

> Le tableau rendu est celui du cache — ne pas le muter. Trier ou filtrer se fait sur une copie : `[...await getAllSeries()]`.

### `getSections()` · `isSection(entry)`

Les pages d'index de section (spec §1.10) — ce que `getSeriesList()` écarte.

```ts
const sections = await getSections();  // Series[], triées par slug
isSection(entry);                      // boolean
```

### `getSubSeries(containerId)`

Les sous-séries d'une série conteneur (§1.8), triées par `lineup_order` puis par date décroissante. Vide pour une série ordinaire.

```ts
const lineup = await getSubSeries('festival-2024');
// Series[] — uniquement les entrées un segment plus bas
```

### `getSeriesBySlug(slug)`

Une série par son slug. Lève une erreur si introuvable.

```ts
const serie = await getSeriesBySlug('bretagne-2024');
// Series
```

### `getSeriesImages(slug)`

Images d'une série, triées alphabétiquement.

```ts
const images = await getSeriesImages('bretagne-2024');
// ImageMetadata[]
```

### `paginateImages(images, pageSize, page)`

Découpe un tableau d'images en pages.

```ts
const { items, totalPages, currentPage, pageSize } = paginateImages(images, 12, 1);
```

### `querySeries(options)`

API de requête flexible — remplace `getSeriesList()` dès qu'il faut filtrer, trier ou paginer. Retourne `{ items, pagination }`.

```ts
const { items, pagination } = await querySeries({
  collectionName: 'series_fr', // collection Astro à lire (défaut : celle configurée)
  collection: 'voyages',      // premier segment du slug — à ne pas confondre
  tags: ['argentique'],       // ET-logique (tous les tags requis)
  featured: 'first',          // true = seulement featured · 'first' = remontées en tête
  exclude: ['voyages/asie/tokyo-2024'],
  draft: false,               // défaut false — `published` est déprécié, cf. frontmatter
  sort: 'date',               // 'date' (défaut) | 'title' (ordre NFC, §1.6) | 'random' (Fisher-Yates)
  seed: 42,                   // graine de 'random' : même graine, même ordre
  limit: 12,
  offset: 0,
});
// pagination: { currentPage, totalPages, totalItems, hasNext, hasPrev }
```

### `getSeriesAttachments(slug, series?)`

Documents joints non-image d'une série (`Attachment[]`), triés alphabétiquement. Mode distant (`files[]`) prioritaire, sinon détection des non-images de `media/`. Les métadonnées du bloc `attachments:` sont fusionnées par nom de fichier.

```ts
const docs = await getSeriesAttachments('bretagne-2024', serie);
// Attachment[] : { src, kind: 'video'|'audio'|'document'|'file', title, description?, size? }
```

### `getSeriesEmbeds(slug, series?)`

Contenus embarqués d'une série (`Embed[]`), **dans l'ordre du tableau** — aucun tri. Chaque entrée reçoit un `playable` calculé : `platform` reconnue **et** `id` conforme à `^[A-Za-z0-9_-]{1,128}$` (§1.12) — sans quoi l'embed se rend en lien, sans erreur.

```ts
const embeds = await getSeriesEmbeds('documentaire-2024', serie);
// Embed[] : { url, playable, platform?, id?, title?, description?, poster?, width?, height? }
```

```yaml
embeds:
  - url: "https://vimeo.com/123831041"
    platform: vimeo          # vimeo · youtube · dailymotion · soundcloud · bandcamp · spotify
    id: "123831041"          # l'identifiant chez l'hébergeur, pas l'URL
    title: "Le film"
    description: "74 min"
    poster: "./media/poster.jpg"
    width: 1920
    height: 1080
```

**`url` est le seul champ requis**, et c'est délibéré : elle suffit à un rendu valide. La liste des plateformes est **ouverte** — une valeur inconnue reste licite, l'embed dégrade simplement en lien.

> ⚠️ **Un poster n'est pas une photo de la série.** Une image de `media/` référencée par `embeds[].poster` est **exclue du scan de galerie**. C'est la seule exception au principe « toute image de `media/` alimente la galerie » : sans elle, une série de trois vidéos afficherait trois vignettes parasites. L'exclusion ne porte que sur le scan — `images:` et `images.json` sont des listes écrites, ce qu'elles nomment est voulu.

**Frontière avec `getSeriesAttachments()`** : c'est **où vit l'octet**, pas la nature du média.

| | Document joint §1.9 | Contenu embarqué §1.11 |
|---|---|---|
| Un `.mp4` dans `media/` | ✅ | ✗ |
| Un `.mp4` sur son propre CDN (`files:`) | ✅ | ✗ |
| Une vidéo Vimeo | ✗ | ✅ |

On sert l'octet d'un attachment et une balise native le lit ; l'embed commence là où c'est le lecteur de quelqu'un d'autre qui rend le média.

### `getSeriesCover(slug, series?)`

Première image de la série comme cover de fallback. `undefined` si aucune image.

```ts
const cover = await getSeriesCover('bretagne-2024');
// ImageMetadata | undefined
```

### `getAllTags()` · `getAllCollections()`

Agrégations sur toute la collection, triées par fréquence décroissante.

```ts
const tags = await getAllTags();          // [{ name: 'argentique', count: 8 }, …]
const cols = await getAllCollections();   // [{ slug: 'voyages', name: 'voyages', count: 12 }, …]
```

### `getParentCollection(id)`

Premier segment d'un slug hiérarchique, ou `null` pour un slug plat. Synchrone.

```ts
getParentCollection('voyages/asie/tokyo-2024'); // → 'voyages'
getParentCollection('bretagne-2024');           // → null
```

### `classifyAttachment(filename)`

Classe un fichier selon son extension : `'video' | 'audio' | 'document' | 'file'`. Retourne `null` pour une image, pour un original (RAW, sidecar — §1.9, v2.11) ou pour `index.md`. Ne lève jamais d'erreur (extension inconnue → `'file'`). Synchrone.

```ts
classifyAttachment('interview.mp3'); // → 'audio'
classifyAttachment('01.jpg');        // → null (alimente la galerie, pas les pièces jointes)
classifyAttachment('DSCF0001.RAF');  // → null (original : ignoré, ni galerie ni pièce jointe)
```

### `isOriginal(filename)`

`true` si l'extension — ce qui suit le dernier point, en minuscules — appartient à la liste fermée des originaux (`ORIGINAL_EXTENSIONS`, exportée à la racine). Un original n'alimente ni la galerie, ni les pièces jointes, ni le fallback de couverture ; le glob des documents joints l'exclut avant le build, si bien qu'il n'est jamais copié dans `dist/`. L'exclusion du glob est insensible à la casse, comme la liste : Vite comparant à la casse près, chaque lettre y est une classe (`[rR][aA][fF]`), si bien que `.raf`, `.RAF` et `.Raf` sont tous trois écartés avant le build.

### `serializeSeries(series)`

Version JSON-sérialisable d'une série pour les Astro Islands (React, Vue, Svelte…). Les `Date` deviennent des chaînes ISO ; la méthode `render` est omise.

```ts
const data = serializeSeries(serie); // { id, collection, body?, data: { …, date?: string } }
```

### `getCollectionFetchCount()`

Nombre d'appels réels à `getCollection` depuis le chargement du module — un par *cache miss*. Sert à vérifier que le cache tient sur un build donné.

```bash
HYPERFOCALE_DEBUG_CACHE=1 astro build
# [hyperfocale] getCollection("series") — appel #1, 126 entrées
```

Mesuré sur un build de **126 séries produisant 127 pages : un seul appel**. Le cache module-level survit à l'ensemble du build SSG ; aucun préchauffage explicite n'est nécessaire.

### `resetSeriesCache()`

Réinitialise le cache module-level. À appeler dans les teardowns de tests pour éviter les fuites entre cas.

```ts
afterEach(() => resetSeriesCache());
```

---

### `seriesJsonLd(series, images?)`

Données structurées `ImageGallery` (schema.org) d'une série, pour la prop `schema` du layout. Sans `images`, seuls le nom et la description sont émis ; avec `images`, chaque image devient un `ImageObject` (`contentUrl`, dimensions, `caption` = `alt`).

```astro
<Layout schema={seriesJsonLd(series, allImages)}>
```

## Corpus hors de `src/content/` — `/loader` et `/media`

Les helpers ci-dessus trouvent `media/` et `images.json` par `import.meta.glob`, donc sous `src/content/` seulement, et dans le runtime Astro seulement. Un site dont le corpus vit ailleurs — un dossier public, un dossier matérialisé par l'ingestion — et dont les médias sont servis d'ailleurs (un bucket) emploie à la place deux sous-chemins qui ne dépendent ni de l'un ni de l'autre :

| Import | Rôle | Runtime |
|--------|------|---------|
| `@regrets/hyperfocale/loader` | `seriesLoader()` — loader Content Layer, repli de locale, préparation du frontmatter, exclusion des sections ; `fallbackField()`, `stringifyTags()` — préparations prêtes à l'emploi ; `readSeriesMedia()` — lit `images.json` et la liste de `media/` d'une série | Node (build) |
| `@regrets/hyperfocale/media` | `resolveSeriesMedia()` — galerie, couverture, documents joints, en fonction pure ; `IMAGE_EXTENSIONS`, `ORIGINAL_EXTENSIONS`, `isImagePath`, `isOriginal`, `classifyAttachment`, `parseImageManifest` | Partout : ni `node:*`, ni `astro`, ni `zod` |

### `seriesLoader(options)`

- **Découverte (§1.2)** : tout dossier de `base` qui porte un fichier index est une entrée, à toute profondeur — sections (§1.10), conteneurs et sous-séries (§1.8) compris. Jamais de descente dans `media/`, ni dans un dossier exclu (§4.2 : `.*`, `Thumbs.db`… plus vos règles `exclude`), ni à travers un lien symbolique. Identifiant : le chemin du dossier relatif à `base` (`music/concerts/2010/the-wombats-paris-2010`), `index` pour `base` lui-même ; `generateId` pour en décider autrement (une collision lève une erreur).
- **Repli de locale (Annexe F, stratégie 2)** : sans `locale`, chaque dossier fournit son `index.md` ; avec `locale: 'en'`, son `index.en.md`, sinon son `index.md` (`fallback: false` pour ne pas retomber). Une collection par locale donne la stratégie 3.
- **Frontmatter entier, validé** : tout le frontmatter passe à `parseData`, donc au schéma de la collection, sans liste blanche — un champ propre au site arrive dans `entry.data`, une entrée invalide fait échouer le build. Le frontmatter qui va au schéma est lu par `parseFrontmatter` d'`astro/markdown`, le parseur de `glob()` ; le même texte est jugé aussi par le lecteur de la validation (`parseFrontmatter` de `/ingest`, YAML 1.2 *core*), et un fichier qu'il refuse l'est par le loader — **clé de fusion `<<`** comprise (Astro la développe, la validation ne la voit pas : ce qu'elle cacherait partirait en production sans diagnostic), clé dupliquée, étiquette inconnue (`!!timestamp`), bloc de plus de 256 Kio. Avec `glob()`, cette garde n'existe pas : une collection générée par `hyperfocale()` lit avec le seul parseur d'Astro, qui développe `<<`.
- **Bornes de lecture (§1.12)** : un fichier index de plus de 1 Mio n'est lu que sur ses premiers octets, et un frontmatter de plus de 32 collections imbriquées, de plus de 100 000 nœuds une fois les alias développés, ou à alias circulaire est refusé — avant `prepare`, la sérialisation et le schéma, donc avant qu'une bombe d'alias ne puisse les figer. L'erreur nomme le fichier ; un YAML illisible (clé dupliquée comprise) fait de même. `readSeriesMedia()` ne lit de même que 1 Mio d'`images.json`, et `resolveSeriesMedia()` le range en `images-json-invalid`.
- **Préparation (`prepare`)** : une fonction, ou une liste appliquée dans l'ordre, qui reçoit le frontmatter brut **avant** `parseData` et rend celui qui sera validé — voir ci-dessous.
- **Sections (§1.10)** : `sections: 'exclude'` écarte de la collection les `index.md` en `type: section`, avant `generateId`, `prepare` et `parseData`. Par défaut (`include`), elles y restent, comme avec `glob()`. Le discriminant est le seul `type` écrit dans le fichier : une série sans `date` reste une série — invalide.
- **Body** : `entry.body`, et rendu en HTML au chargement pour que `render(entry)` fonctionne (`render: false` pour s'en passer). En développement, toute modification d'un `.md` sous `base` recharge la collection.

| Option | Type | Défaut |
|--------|------|--------|
| `base` | `string \| URL` — relatif à la racine du projet, absolu, ou `file:` | — |
| `locale` | `string` — `[a-z]{2}(-[A-Z]{2})?` | aucune |
| `fallback` | `boolean` | `true` |
| `render` | `boolean` | `true` |
| `exclude` | `(string \| RegExp \| (path) => boolean)[]` — règles de §4.2 | `[]` |
| `generateId` | `({ path, file, data }) => string` | chemin du dossier |
| `prepare` | `SeriesPrepare \| SeriesPrepare[]` — `(frontmatter, ctx) => objet` (ou `Promise`) | aucune |
| `sections` | `'include' \| 'exclude'` | `'include'` |

#### Préparer le frontmatter avant la validation — `prepare`

Le schéma de la collection est le contrat du site ; il peut exiger plus que la spec (un identifiant pour des apps, une description pour le SEO). Tant que le corpus ne le respecte pas partout, `prepare` pose des replis **avant** `parseData` — et les dit, au lieu de laisser le build échouer ou les données disparaître en silence. Le jour où le corpus est corrigé, on retire le repli.

`ctx` porte :

| Champ | Contenu |
|-------|---------|
| `id` | identifiant de l'entrée (`generateId`, sinon le chemin du dossier) |
| `path` | dossier relatif à `base`, POSIX, NFC — `''` pour `base` |
| `slug` | dernier segment de `path` (§1.2) |
| `file` | fichier index lu (`index.md`, `index.en.md`) |
| `filePath` | ce fichier, relatif à la racine du projet — celui d'`entry.filePath` |
| `locale` | locale du fichier lu : `en` pour `index.en.md`, `undefined` pour `index.md`, même quand la collection en `en` s'y est repliée |
| `collectionLocale` | l'option `locale` de la collection |
| `warn(message)` | signale un repli ; les signalements de même message forment **un** avertissement en fin de chargement, avec le nombre d'entrées et leurs identifiants |

Une préparation qui lève, ou qui ne rend pas un objet, fait échouer l'entrée comme une entrée invalide : le chargement s'arrête sur un message qui nomme le fichier. Le cache en tient compte : une entrée est revalidée si son fichier **ou** son frontmatter préparé change.

Deux préparations courantes sont fournies :

| Préparation | Effet |
|-------------|-------|
| `fallbackField(field, value, { warn? })` | `field` absent — `undefined`, `null` ou chaîne vide — reçoit `value`, ou `value(frontmatter, ctx)` si c'est une fonction. Signalé (`warn: false` pour se taire, une chaîne pour un message propre). |
| `stringifyTags({ field?, warn? })` | En YAML, `tags: [2004]` est un entier : les nombres et booléens d'une liste de tags deviennent des chaînes, et c'est signalé. Une date ou un objet est laissé au schéma. |

### `resolveSeriesMedia({ frontmatter, manifest?, mediaFiles?, url?, folder? })`

Prend le frontmatter, le texte (ou la valeur) d'`images.json` et la liste des fichiers de `media/` ; ne lit rien. Rend `{ source, images, cover?, attachments, diagnostics }` :

- **`images`** — priorité `images:` du frontmatter > `images.json` > scan de `media/` (§1.5.1). Les deux listes écrites gardent leur ordre ; une entrée est une chaîne ou `{ url, alt?, width?, height? }`, l'URL étant absolue, absolue au site, ou relative au fichier index (`./media/01.jpg`, §1.5.1, v2.12 pour `images:`). Le scan ne prend que `media/` même — aucune récursion, les sous-séries ont leur propre `media/` (§1.8) —, dans l'ordre canonique (octets UTF-8, celui de `buildImagesManifest`), moins les vignettes d'embeds (§1.11). Un original (§1.9) n'y entre jamais.
- **`cover`** — `cover` du frontmatter, sinon la première image : la première entrée du manifeste quand il y en a un (§1.6, §1.5.1). Un `cover` qui ne désigne pas une image, ou qu'on sait absent, retombe sur ce défaut. Vers une sous-série (`./the-wombats/media/01.jpg`), il est rendu sans vérification.
- **`attachments`** — `files:` du frontmatter > clé `files` du manifeste > fichiers de `media/` ni images ni originaux, triés et enrichis par `attachments:` (§1.9).
- **`diagnostics`** — jamais d'exception : une anomalie devient un diagnostic aux codes et sévérités de §4.10 (`images-conflict`, `images-json-invalid`, `media-nested`, `cover-not-found`, `cover-not-image`, `attachment-not-found`, `url-scheme-forbidden`, `reference-unsafe`), et la résolution continue avec le repli de la spec. Les corpus de fixtures de la spec sont rejoués par les tests : sur chaque série, ces diagnostics sont exactement ceux qu'attend la fixture de validation.

`url(path)` rend l'URL publiée d'un fichier local à partir de son chemin relatif au dossier de la série (`media/01.jpg`), NFC, non encodé ; défaut `./<path>`. Chaque image locale garde ce chemin dans `path`. Sans `mediaFiles` (`media/` inconnu, médias distants), rien n'est scanné et les références vers `media/` ne sont pas vérifiées.

**Valeurs refusées (§1.12).** Une valeur d'URL (`cover`, `images`, `files`, `embeds[].url`, `embeds[].poster`, entrées d'`images.json`) n'a que trois formes admises : un chemin relatif, un chemin absolu au site, `http:` ou `https:`. `javascript:`, `data:`, `file:`, tout autre schéma, `//hôte`, une valeur à caractère de contrôle ou à espace initiale sont ignorés et signalés en `url-scheme-forbidden` (`error`) ; une référence relative qui porte `\`, `%2e`, `%2f`, `%5c` ou un caractère de contrôle, ou qui sort de la racine du corpus, l'est en `reference-unsafe` (`error`), qui remplace `cover-not-found` et `attachment-not-found`. La valeur est lue telle qu'écrite, sans décodage. `folder` situe la série dans le corpus (`series/provence-2020`) : sans lui, la série est à la racine et toute remontée par `..` en sort.

### Exemple — corpus sous `public/content`, médias dans un bucket

C'est le cas de `mathieu-drouet.com` : `public/content` est un lien vers le dépôt de contenu, les archives existent en anglais (`index.en.md`) et en français (`index.md`, langue d'origine), et les médias sont servis par un Worker sous `/content/…` depuis R2. `images.json` y est la liste de ce que contient le bucket : il fait foi même quand `media/` est vide sur le disque du build.

Son contrat exige `series_id` (la clé primaire de ses apps iOS, tvOS et Android) et `description`, que des séries anciennes n'ont pas encore ; quelques-unes portent une année en tag (`- 2004`, un entier en YAML). Ses rubriques (`archives/music/index.md`, `type: section`) ont leur propre page et n'appartiennent pas à la collection des séries.

```ts
// src/content.config.ts
import { defineCollection, z } from 'astro:content';
import { baseSeriesSchema } from '@regrets/hyperfocale';
import { fallbackField, seriesLoader, stringifyTags } from '@regrets/hyperfocale/loader';

const schema = () =>
  baseSeriesSchema({ dateRequired: true }).safeExtend({
    series_id: z.string(),
    description: z.string(),
    artist: z.string().optional(),
  });

// Replis à retirer quand le corpus est corrigé à la source. Chacun produit un
// avertissement par build : « series_id absent — repli sur le nom du dossier
// (…) — 53 entrée(s) : music/concerts/2005/la-rumeur, … (+43) ».
const prepare = [
  fallbackField('series_id', (_, { slug }) => slug, {
    warn: 'series_id absent — repli sur le nom du dossier (un renommage changerait l\'identifiant des apps)',
  }),
  fallbackField('description', ''),
  stringifyTags(),
];

export const collections = {
  series: defineCollection({
    // index.en.md, sinon index.md ; rubriques écartées
    loader: seriesLoader({ base: 'public/content/archives', locale: 'en', sections: 'exclude', prepare }),
    schema,
  }),
  series_fr: defineCollection({
    loader: seriesLoader({ base: 'public/content/archives', sections: 'exclude', prepare }), // index.md
    schema,
  }),
};
```

Les rubriques se lisent alors à part — une seconde collection sur la même `base`, avec `sections: 'include'` et un filtre sur `type`, ou directement depuis le disque.

```astro
---
// src/pages/archives/[...slug].astro
import { getCollection, render } from 'astro:content';
import { readSeriesMedia } from '@regrets/hyperfocale/loader';
import { resolveSeriesMedia } from '@regrets/hyperfocale/media';

export async function getStaticPaths() {
  return (await getCollection('series')).map((entry) => ({ params: { slug: entry.id }, props: { entry } }));
}

const { entry } = Astro.props;
const { Content } = await render(entry);
const { images, cover, attachments, diagnostics } = resolveSeriesMedia({
  frontmatter: entry.data,
  // { manifest: texte d'images.json | null, mediaFiles: [{ name, size }] | null }
  ...(await readSeriesMedia(`public/content/archives/${entry.id}`)),
  // Clé publique d'un fichier local : celle du bucket, servie par le Worker.
  url: (path) => `/content/archives/${entry.id}/${path}`,
});
for (const d of diagnostics) console.warn(`[${entry.id}] ${d.code} : ${d.message}`);
---
```

Une entrée de manifeste absolue au site (`/content/archives/…/media/01.jpg`) est rendue telle quelle ; une entrée relative passe par `url`. Les noms de fichiers ne sont pas encodés : encodez dans `url` si vos clés le demandent. Hors d'un composant — un script de génération d'API, un Worker —, `resolveSeriesMedia` s'appelle de la même façon avec ce que vous avez lu du disque ou du bucket.

---

## Thème

Le plugin injecte un thème CSS via l'option `theme` (`'light'`, `'dark'`, `'auto'`, `'none'`).

| Valeur | Effet |
|--------|-------|
| `'auto'` *(défaut)* | Suit `prefers-color-scheme` |
| `'light'` | Palette claire, quelle que soit la préférence système |
| `'dark'` | Palette sombre, quelle que soit la préférence système |
| `'none'` | Aucune feuille injectée — voir *Couche data seule* |

`'light'` et `'dark'` posent `data-hf-theme` sur `<html>` par un script inline
exécuté dans le `<head>`, donc avant le premier rendu — le thème demandé s'affiche
sans transition visible. Le plugin ne rendant le `<html>` que sur son layout de
repli, c'est ce qui permet à l'option de valoir aussi sous votre propre layout et
dans vos pages maison.

Sans JavaScript, l'attribut n'est pas posé et le thème retombe sur `'auto'`.

Surchargez les variables dans votre CSS global pour personnaliser l'apparence :

```css
:root {
  --hf-color-bg:      #ffffff;
  --hf-color-text:    #111111;
  --hf-color-accent:  #0066ff;
  --hf-font-sans:     system-ui, sans-serif;
  --hf-gallery-gap:   0.5rem;
  --hf-card-radius:   4px;
}
```

### Jetons

Depuis la 0.23.0, **aucun composant ne porte de couleur en dur** : toute couleur passe par un jeton `--hf-*` (vérifié par `tests/unit/tokens.test.ts`). Les longueurs (rayons, espacements, durées, police) gardent un repli dans le composant ; les couleurs n'en ont pas, et un jeton de couleur non défini laisse la propriété hériter (texte) ou rester transparente (fond).

| Jeton | Rôle | Défaut clair |
|-------|------|--------------|
| `--hf-color-bg` | Fond des champs (filtre) | `#ffffff` |
| `--hf-color-surface` | Fond des cartes, liens de documents, façades | `#f5f5f5` |
| `--hf-color-text` | Texte principal | `#111111` |
| `--hf-color-text-muted` | Texte secondaire (dates, tailles, légendes) | `#666666` |
| `--hf-color-accent` | Accent : focus, page courante, tag coché, marqueur | `#0066ff` |
| `--hf-color-on-accent` | Texte posé sur l'accent | `#ffffff` |
| `--hf-color-border` | Bordures, fond des vignettes en chargement | `#e0e0e0` |
| `--hf-color-overlay` | Pastille de lecture ; fond de la lightbox tant que `--hf-lightbox-bg` n'est pas surchargé | `rgba(0,0,0,.85)` |
| `--hf-lightbox-bg` | Fond de la lightbox seule (Annexe D de la spec) | `var(--hf-color-overlay)` |
| `--hf-color-text-overlay` | Texte et icônes sur l'overlay | `#ffffff` |
| `--hf-color-text-overlay-muted` | Compteur de la lightbox | `rgba(255,255,255,.75)` |
| `--hf-color-btn-overlay-hover` | Survol des boutons de la lightbox | `rgba(255,255,255,.15)` |
| `--hf-color-scrim` | Voile au survol d'une façade d'embed | `rgba(0,0,0,.15)` |
| `--hf-font-sans` | Police | `system-ui, …` |
| `--hf-font-mono` | Police à chasse fixe (badges `inline` des documents joints) | `ui-monospace, …` |
| `--hf-gallery-gap` | Gouttière des grilles | `0.5rem` |
| `--hf-card-radius` | Rayon commun | `4px` |
| `--hf-card-shadow` | Ombre des cartes et des entrées du filtre | `0 2px 8px rgba(0,0,0,.08)` |
| `--hf-card-shadow-hover` | Ombre d'une carte survolée | `0 4px 16px rgba(0,0,0,.12)` |
| `--hf-transition` | Transition commune | `200ms ease` |
| `--hf-masonry-columns` | Colonnes de `SeriesMasonry` | `3` |
| `--hf-masonry-gap` | Gouttière de `SeriesMasonry` | `var(--hf-gallery-gap)` |
| `--hf-map-bg` | Fond de `SeriesMap` | `#d4dde8` |
| `--hf-map-stroke` | Contour de `SeriesMap` | `#b0bec5` |
| `--hf-map-marker` | Marqueur | `var(--hf-color-accent)` |
| `--hf-map-marker-hover` | Marqueur survolé | `#004db3` |
| `--hf-filter-bg` | Fond des contrôles du filtre | `var(--hf-color-surface)` |
| `--hf-filter-border` | Bordure des contrôles du filtre et de la carte | `var(--hf-color-border)` |
| `--hf-filter-radius` | Rayon des contrôles du filtre | `var(--hf-card-radius)` |
| `--hf-attachments-gap` | Marge au-dessus des documents | `2rem` |
| `--hf-attachments-radius` | Rayon des documents | `var(--hf-card-radius)` |
| `--hf-attachments-bg` | Fond d'un document (et d'un embed en lien) | `var(--hf-color-surface)` |
| `--hf-attachments-bg-hover` | Fond d'un document survolé | `var(--hf-color-border)` |
| `--hf-attachments-font-size-heading` | Taille du titre de section des documents | `1.1rem` |
| `--hf-attachments-font-size-title` | Taille du titre d'un document | `0.95rem` |
| `--hf-attachments-font-size-meta` | Taille de la description et de la légende d'un lecteur | `0.85rem` |
| `--hf-attachments-font-size-size` | Taille de l'indication de poids (`2,4 Mo`) | `0.8rem` |
| `--hf-attachments-font-size-kind` | Taille du badge de format (variante `list`) | `0.7rem` |
| `--hf-attachments-font-size-badge` | Taille d'un badge (variante `inline`) | `0.75rem` |
| `--hf-attachments-badge-font` | Police d'un badge (variante `inline`) | `var(--hf-font-mono)` |
| `--hf-attachments-badge-padding` | Marge intérieure d'un badge | `0.25rem 0.5rem` |
| `--hf-attachments-badge-icon` | Glyphe avant le format (`content`, `none` pour l'ôter) | `"\2193"` (↓) |
| `--hf-embeds-gap` | Marge au-dessus des embeds | `var(--hf-attachments-gap)` |
| `--hf-embeds-item-gap` | Écart entre deux embeds | `2rem` |
| `--hf-embeds-radius` | Rayon des embeds | `var(--hf-card-radius)` |
| `--hf-lineup-gap` | Écart du line-up (routes) | `3rem` |
| `--hf-lineup-heading-size` | Titre du line-up (routes) | `1.3rem` |

**Site à ses propres jetons et à son propre dark mode** (`theme: 'none'`, `.dark` par classe…) : déclarez les jetons `--hf-*` comme alias des vôtres, sur l'élément qui porte la classe de thème (`:root` si c'est `<html>`). Une `var()` se résout là où elle est déclarée : la bascule de vos jetons entraîne celle des `--hf-*` sans rien dupliquer. Exemple complet : *Composants → Exemple — bouton de téléchargement*. Rendez-vous au moins les jetons de couleur des composants que vous affichez — la lightbox, sans `--hf-lightbox-bg` ni `--hf-color-overlay` (son repli), aurait un fond transparent.

### Feuilles des composants et cascade layers

Depuis la 0.24.0, `SeriesAttachments` ne porte plus de `<style>` scopé par Astro. Sa feuille est un fichier publié, `@regrets/hyperfocale/styles/attachments.css`, et la livraison dépend de `componentStyles` :

| `componentStyles` | Livraison | Qui gagne face au CSS du site |
|---|---|---|
| `'inline'` *(défaut)* | `<style data-hf-styles="attachments">` émis avec le composant, une fois par page, seulement s'il rend quelque chose | Feuille **hors couche**, sélecteurs d'**une classe** (0,1,0) : elle bat les règles d'élément du site (`a {}`, `h2 {}`), comme l'ancien style scopé ; un utilitaire en cascade layer (Tailwind v4) ne l'emporte **pas** |
| `'none'` | Rien : le site importe la feuille | Ce que le site décide, à l'import |

Un site en Tailwind v4 l'importe **après** Tailwind, dans la couche `components` :

```css
@import "tailwindcss";
@import "@regrets/hyperfocale/styles/attachments.css" layer(components);
```

Mesuré dans Chrome sur la sortie réelle de Tailwind 4.3 (`@tailwindcss/node`) :

| Montage | `class="mt-4"` sur la racine | Titre (preflight `h2 { font-size: inherit; margin: 0 }`) |
|---|---|---|
| défaut `'inline'` | ignoré (marge du composant, 32 px) | composant (17,6 px, marge 12 px) |
| `'none'` + import `layer(components)` **après** `tailwindcss` | **appliqué** (16 px) | composant (17,6 px, marge 12 px) |
| `'none'` + import `layer(components)` **avant** `tailwindcss` | appliqué | **preflight** (16 px, marge 0) — à éviter |
| `'none'` + `@layer theme, base, hyperfocale, components, utilities;` puis import `layer(hyperfocale)` | appliqué | composant |

Pourquoi la feuille n'est ni en `@layer` d'office ni en `:where()` : hors couche et à spécificité nulle, une règle d'élément du site (`h2 { margin: 0 }`, `ul { list-style: disc }`) battrait le composant — c'est ce que donne la même mesure sur un site sans couches, et le rendu par défaut des sites existants changerait ; mise en couche d'office, la feuille perdrait contre **tout** CSS hors couche du site, pour la même raison. Le choix de la couche revient donc au site, au moment de l'import — `@import … layer(…)` le permet sans rien changer à la feuille.

Les huit autres composants gardent leur `<style>` scopé en 0.24.0. `SeriesPoll` suit le même régime que `SeriesAttachments` : feuille `@regrets/hyperfocale/styles/poll.css`, `<style data-hf-styles="poll">` une fois par page.

### Jetons par composant (`theme: 'none'`)

Pour un site qui écrit son propre thème, voici les jetons `--hf-*` que chaque composant lit. Un jeton **requis** n'a pas de repli dans le composant : sans lui, le rendu perd une couleur ou une mesure. Un jeton **optionnel** a un repli, il peut rester indéfini. Les variables que le composant pose lui-même (`--hf-columns`, `--hf-gallery-columns`, `--hf-masonry-columns`) ne sont pas listées. Un test (`tests/unit/tokens.test.ts`) vérifie que cette table couvre tous les jetons lus.

| Composant | Requis (sans repli) | Optionnels (avec repli) |
|---|---|---|
| `SeriesAttachments` | `--hf-color-accent`, `--hf-color-border`, `--hf-color-surface`, `--hf-color-text`, `--hf-color-text-muted` | `--hf-attachments-badge-font`, `--hf-attachments-badge-icon`, `--hf-attachments-badge-padding`, `--hf-attachments-bg`, `--hf-attachments-bg-hover`, `--hf-attachments-font-size-badge`, `--hf-attachments-font-size-heading`, `--hf-attachments-font-size-kind`, `--hf-attachments-font-size-meta`, `--hf-attachments-font-size-size`, `--hf-attachments-font-size-title`, `--hf-attachments-gap`, `--hf-attachments-radius`, `--hf-font-mono`, `--hf-font-sans`, `--hf-transition` |
| `SeriesCard` | `--hf-card-shadow`, `--hf-card-shadow-hover`, `--hf-color-border`, `--hf-color-overlay`, `--hf-color-surface`, `--hf-color-text`, `--hf-color-text-muted`, `--hf-color-text-overlay` | `--hf-card-radius`, `--hf-font-sans`, `--hf-transition` |
| `SeriesEmbeds` | `--hf-color-accent`, `--hf-color-border`, `--hf-color-overlay`, `--hf-color-scrim`, `--hf-color-surface`, `--hf-color-text`, `--hf-color-text-muted`, `--hf-color-text-overlay` | `--hf-attachments-bg`, `--hf-attachments-gap`, `--hf-card-radius`, `--hf-embeds-gap`, `--hf-embeds-item-gap`, `--hf-embeds-radius`, `--hf-font-sans`, `--hf-transition` |
| `SeriesFilter` | `--hf-card-shadow`, `--hf-color-accent`, `--hf-color-bg`, `--hf-color-border`, `--hf-color-on-accent`, `--hf-color-surface`, `--hf-color-text`, `--hf-color-text-muted` | `--hf-card-radius`, `--hf-filter-bg`, `--hf-filter-border`, `--hf-filter-radius`, `--hf-font-sans`, `--hf-transition` |
| `SeriesGallery` | `--hf-color-accent`, `--hf-color-border`, `--hf-color-on-accent`, `--hf-color-surface`, `--hf-color-text` | `--hf-card-radius`, `--hf-font-sans`, `--hf-gallery-gap`, `--hf-transition` |
| `SeriesLightbox` | `--hf-color-btn-overlay-hover`, `--hf-color-overlay`, `--hf-color-text-overlay`, `--hf-color-text-overlay-muted`, `--hf-lightbox-bg` | `--hf-font-sans`, `--hf-transition` |
| `SeriesLineup` | `--hf-color-text` | `--hf-lineup-gap`, `--hf-lineup-heading-size` |
| `SeriesList` | `--hf-color-text-muted` | `--hf-font-sans`, `--hf-gallery-gap` |
| `SeriesMap` | `--hf-color-accent`, `--hf-color-border`, `--hf-color-text`, `--hf-color-text-muted`, `--hf-map-bg`, `--hf-map-marker-hover`, `--hf-map-stroke` | `--hf-card-radius`, `--hf-filter-border`, `--hf-font-sans`, `--hf-map-marker`, `--hf-transition` |
| `SeriesPoll` | `--hf-color-accent`, `--hf-color-border`, `--hf-color-on-accent`, `--hf-color-surface`, `--hf-color-text`, `--hf-color-text-muted` | `--hf-card-radius`, `--hf-font-mono`, `--hf-font-sans`, `--hf-transition` |
| `SeriesMasonry` | — | `--hf-card-radius`, `--hf-gallery-gap`, `--hf-masonry-gap`, `--hf-transition` |
| `SeriesPagination` | `--hf-color-accent`, `--hf-color-on-accent`, `--hf-color-surface`, `--hf-color-text`, `--hf-color-text-muted` | `--hf-card-radius`, `--hf-font-sans`, `--hf-transition` |

### Couche data seule — `theme: 'none'`

Le thème part sur **toutes** les pages du site, pas seulement les routes injectées.
C'est voulu : un site qui rend `SeriesGallery` ou `SeriesLightbox` dans ses propres
pages en a besoin. `injectRoutes: false` ne le coupe donc pas — les deux options sont
indépendantes, et c'est l'usage des **composants** qui commande, pas celui des routes.

Un site qui n'utilise **ni les routes ni les composants** — schéma et helpers seulement,
pages entièrement maison — ne lit aucune des custom properties `--hf-*`. Elles
partaient malgré tout sur chacune de ses pages : mesuré sur un site réel à **1 643 octets,
29 % de son bundle CSS**, entièrement mort. Coupez-les :

```js
hyperfocale({
  injectRoutes: false,   // je câble mes propres pages
  theme: 'none',         // …et je n'affiche aucun composant du plugin
})
```

Gardez `theme: 'auto'` dès que vous rendez un composant du plugin — ou, en `theme: 'none'`,
mappez ses jetons sur les vôtres (voir *Jetons*) : sans l'un ni l'autre, il s'affichera sans couleurs.

---

## Étendre le schéma

Pour ajouter des champs custom au frontmatter, utilisez `.extend()` sur le schéma de base :

```ts
// src/content.config.ts
import { defineCollection } from 'astro:content';
import { seriesSchema } from '@regrets/hyperfocale';
import { z } from 'zod';

export const collections = {
  series: defineCollection({
    type: 'content',
    schema: (ctx) =>
      seriesSchema(ctx).extend({
        tags:        z.array(z.string()).optional(),
        draft:       z.boolean().default(false),
        camera:      z.string().optional(),
        externalUrl: z.string().url().optional(),
      }),
  }),
};
```

> Voir [`docs/schema-extensibility.md`](docs/schema-extensibility.md) pour la documentation complète et les exemples de typage TypeScript.

### Vocabulaires du schéma

Les valeurs licites des champs contraints sont exportées par l'entrée racine — utiles pour construire un `<select>`, écrire un lint de contenu ou valider un import depuis un CMS :

```ts
import { CONTENT_TYPES, ATTACHMENT_KINDS, EMBED_PLATFORMS } from '@regrets/hyperfocale';

CONTENT_TYPES     // ['series', 'section']
ATTACHMENT_KINDS  // ['video', 'audio', 'document', 'file']
EMBED_PLATFORMS   // ['vimeo', 'youtube', 'dailymotion', 'soundcloud', 'bandcamp', 'spotify']
```

Les types correspondants suivent le même chemin : `ContentType`, `AttachmentKind`, `EmbedPlatform`, ainsi que `Attachment`, `Embed`, `SeriesData` et `SectionData`.

Importez-les depuis la **racine**, jamais depuis `@regrets/hyperfocale/helpers` : ce sous-chemin importe `astro:content` et n'est pas chargeable hors d'un runtime Astro — un script Node, un formulaire d'admin ou un test unitaire échouerait à l'import.

> `EMBED_PLATFORMS` est une liste **ouverte**, pas une contrainte : une plateforme absente reste licite au schéma et dégrade en lien dans `<SeriesEmbeds>`. La liste sert à reconnaître ce que le plugin sait jouer en façade, pas à refuser le reste.

---

## CLI

```bash
npx hyperfocale              # = npx hyperfocale init
npx hyperfocale init [--collection <nom>]   # nom de la collection (défaut : series)
npx hyperfocale validate <dossier> [--root <chemin>[:nodate]]… [--ignore <règle>]… [--astro-schema] [--json]
npx hyperfocale snapshot <dossier> [-o snapshot.json] [--ignore <règle>]… [--json]
npx hyperfocale diff <base.json> <target.json> [--json]
```

`init` reste la commande par défaut. Il crée ou met à jour `src/content.config.ts` dans le projet consommateur. Trois comportements :

1. **Fichier absent** → crée le fichier avec le template minimal
2. **Fichier existant sans `series`** → injecte l'import et l'entrée dans l'objet `collections`
3. **Collection déjà présente** → no-op (idempotent)

`validate`, `snapshot` et `diff` sont les commandes d'ingestion — voir [Ingestion](#ingestion). Codes de sortie : **0** ok, **1** au moins un diagnostic de sévérité `error`, **2** mauvais usage (commande, option ou argument invalide).

---

## Ingestion

Implémentation TypeScript de référence de la **couche 4 de la spec** (§4.1–4.13, introduite en 2.10-draft, projection publiable de la 2.11 comprise) : comment un corpus édité ailleurs — iCloud Drive, Dropbox, WebDAV, un disque — devient un **snapshot** complet et reproductible, se compare au dernier snapshot publié, se valide, puis se matérialise dans le dossier que lit Astro.

> **Astro-native, sans exception.** Le provider alimente un dossier ; le Content Layer lit ce dossier. Rien de ce module n'est chargé par l'intégration Astro, aucune requête de visiteur ne contacte un provider, et un site construit depuis la révision N fonctionne sans accès à la source. Changer de provider ne touche ni une page, ni un composant, ni une route.

```
source éditoriale ── provider ──► ContentSnapshot N+1 ── diffSnapshots ──► ContentChangeSet (contre N publié)
                                        validateSnapshot + guardChangeSet  (une erreur : rien n'est publié)
                                        materializeSnapshot ──► dossier du corpus ──► Content Layer ──► astro build
```

### Sous-chemins

| Import | Contenu | Runtime |
|---|---|---|
| `@regrets/hyperfocale/ingest` | types du contrat, `normalizePath`, `classifyPath`, `isExcluded`, `compareCanonical`, `computeSnapshotId`, `createSnapshot`, `parseSnapshot`, `publishable`, `isOriginalPath`, `isOriginalEntry`, `ORIGINAL_EXTENSIONS`, `urlFieldProblem`, `referenceProblem`, `applyDelta`, `diffSnapshots`, `validateSnapshot`, `guardChangeSet`, `DEFAULT_GUARD_POLICY`, `resolveGuardPolicy`, `summarizeChangeSet`, `buildImagesManifest`, `buildSeriesImagesManifest`, `declaresImages`, `waitForQuiescence`, `isPublicationTransition`, `RESPONSES_DIR`, `isResponsePath`, `writeResponse` | agnostique — WebCrypto, aucun `node:*` |
| `@regrets/hyperfocale/ingest/fs` | `FilesystemProvider`, `hashFile`, `hashBytes`, `materializeSnapshot` | Node |
| `@regrets/hyperfocale/ingest/dropbox` | `DropboxClient`, `DropboxProvider`, `verifyDropboxSignature`, `dropboxChallenge` | agnostique — `fetch` + WebCrypto, importable dans un Worker |
| `@regrets/hyperfocale/ingest/icloud` | `ICloudDriveProvider`, `iCloudDrivePath` | Node, sur un Mac |
| `@regrets/hyperfocale/ingest/webdav` | `WebDAVProvider`, `kDriveWebDAVUrl` | agnostique — `fetch` |

L'entrée racine n'importe rien de ces sous-chemins ; un test le vérifie sur les sources et sur `dist/`.

### Données de retour — `_responses/` (spec 2.18)

Le dossier `_responses/` à la **racine** du corpus est réservé aux données qu'un site dépose dans la source — les réponses d'un sondage de livraison (`_responses/<série>/poll.json`, voir `SeriesPoll`). Il est **exclu par défaut**, sans règle `ignore` : jamais énuméré par un provider, jamais dans un snapshot ni dans `publishable()`, et un delta qui ne porte que lui ne signale aucun changement. Le premier segment se compare casse ignorée (`_Responses` aussi). Depuis la 2.20, tout autre dossier en `_` est exclu de la même façon, à toute profondeur, mais ce n'est pas un dossier de retour : `writeResponse` n'y écrit pas.

### Racines du corpus — `hyperfocale.json` (spec 2.20)

Posé à la racine du corpus, il dit où le site lit ses séries et ses pages :

```json
{
  "version": 1,
  "roots": [
    { "path": "galleries", "kind": "series" },
    { "path": "pages", "kind": "pages" }
  ],
  "reserved": ["bio", "contact"]
}
```

`kind` vaut `series`, `pages` (fichiers `.md`, ni série ni rubrique) ou `other` (publié sans que son format soit jugé). Un index hors de toute racine est signalé par `entry-outside-roots`, et son dossier ne reçoit aucun autre contrôle : la validation **suppose que le consommateur l'écarte**. Il faut donc lire le fichier et passer ses `roots` à `publishable` **et** à la garde (voir *Orchestration minimale*) — la garde compte alors ses séries supprimées, et son `guard-snapshot-empty`, sur ce qui se publie : une racine retirée ou mal saisie ne les fait pas disparaître sans bruit :

```ts
const result = parseCorpusConfig(await source.read(CORPUS_CONFIG_FILE));
if (result.status === 'invalid') throw new Error(result.reason);
const { roots } = result.config;
const published = await publishable(target, { roots });
// puis guardChangeSet(changeSet, base, target, { read, policy, roots })
```

Fichier absent : comportement antérieur, ou les racines par défaut du site, à passer aux mêmes endroits.

Le fichier ne soustrait rien à §1.12 : avec lui, les contrôles de sécurité (§4.10) portent sur tout ce qui se publie — racines `pages` et `other`, fichiers hors racines que garde la projection —, avec les codes de la spec (`index-mdx-forbidden`, `url-scheme-forbidden`, `images-json-invalid`…), et les `roots` passées à `validateSnapshot` ne les bornent pas. Un `.mdx` sous une racine `pages` qui n'est pas un index donne en plus `x-mdx-forbidden`. Sous une racine `pages`, tout `.md` subit ces contrôles, index ou non (`pages/bio.md`, et un `.md` sous `media/`), sans aucune règle de format. Ailleurs, seuls les fichiers index sont lus : un `media/index.md` est un média.

Pour y écrire, passer par `writeResponse(provider, chemin, octets)` plutôt que par `provider.write()` : elle refuse tout chemin hors de `_responses/` (`ResponsePathError`) — une faute de chemin ne peut pas écrire dans une série. Un provider sans capacité d'écriture, ou un jeton Dropbox sans la portée `files.content.write`, lève `ResponseWriteUnsupportedError` : l'ingestion n'a besoin que de `files.metadata.read` et `files.content.read`, seule l'écriture de retour demande la portée de plus, et son absence ne doit jamais bloquer une publication.

```ts
import { writeResponse } from '@regrets/hyperfocale/ingest';
import { pollResponsePath, pollReportPath, renderPoll } from '@regrets/hyperfocale/delivery';

await writeResponse(provider, pollResponsePath(series), new TextEncoder().encode(JSON.stringify(doc, null, 2)));
await writeResponse(provider, pollReportPath(series), new TextEncoder().encode(renderPoll(doc, { title })));
```

### Le contrat en bref

- **Snapshot** (§4.5) — liste complète des fichiers : chemins POSIX relatifs, NFC, triés par octets UTF-8 ; `kind` (`content`, `media`, `derived`, `other`) déduit du chemin ; empreintes `sha256`, `dropbox` ou `x-*`. Son `id` est le SHA-256 d'une ligne canonique par entrée : même état, mêmes algorithmes → même `id`, quelle que soit l'implémentation.
- **Incomplet ≠ suppression.** `createSnapshot` exige `complete` sans valeur par défaut ; un listing qui a raté une page est `complete: false`, et la validation comme la garde le rendent impubliable. `applyDelta` refuse un curseur expiré (`CursorResetError`) plutôt que de l'interpréter comme « tout a été supprimé ».
- **Changeset** (§4.7) — `added`, `modified`, `deleted`, `moved` ; les déplacements s'infèrent par `identity` puis par contenu, et un appariement ambigu n'en invente aucun.
- **Diagnostics** (§4.10) — comparés par triplet `code` + `severity` + `path`. Toute erreur interdit la publication automatique. La validation porte sur des **racines** (`roots: [{ path: 'series' }, { path: 'pages', dateRequired: false }]`) ; hors racines, les fichiers sont copiés, pas validés. Par défaut, la sortie est exactement celle de la spec — la même que toute autre implémentation. Avec `astroSchema: true` (`--astro-schema` en CLI), les champs sont en plus confrontés à `baseSeriesSchema` : ce que le build refuserait sans que le contrat le code remonte en `x-schema-invalid`.
- **Bornes de lecture** (§1.12, §4.10 règles 4 et 6) — un fichier index ou un `images.json` de plus de 1 Mio (taille du snapshot) n'est jamais lu : `frontmatter-invalid` ou `images-json-invalid`, et côté garde, un index fail-closed. Même diagnostic pour un YAML de plus de 32 collections imbriquées, de plus de 100 000 nœuds une fois les alias développés, à alias circulaire ou à clé dupliquée, et pour un JSON de plus de 32 niveaux. Le YAML est mesuré sans jamais être développé : La bombe de 359 octets de la spec (9¹⁰ nœuds) est refusée en quelques millisecondes. Une borne propre au plugin, plus stricte que la spec (qui le permet), plafonne aussi le **poids du texte** développé à 1 Mio de caractères (`MAX_EXPANDED_TEXT`) : un alias vers une chaîne ne compte que pour un nœud, et trente mille alias vers une chaîne de cent mille caractères auraient fait lever le moindre `String()`. **La clé de fusion `<<` (YAML 1.1) est refusée à toute profondeur** (`frontmatter-invalid`) : le parseur d'Astro la développe, ce lecteur (YAML 1.2 *core*) ne le fait pas, et ce qu'elle introduit — `private`, `cover`, `iptc.gps` — échapperait à la validation et à la garde. Le **nombre d'alias n'est pas borné** ici, comme dans la spec ; le parseur d'Astro refuse en revanche une ancre aliasée plus de 100 fois : un frontmatter à très nombreux alias peut passer `validate` et échouer au build. `parseFrontmatter` applique ces bornes ; `MAX_READ_BYTES`, `MAX_NESTING_DEPTH`, `MAX_NODES`, `MAX_EXPANDED_TEXT` et `measureStructure` sont exportés pour un lecteur qui parse lui-même.
- **`index.mdx` interdit, contenu actif, `private`, GPS** (§1.12, §4.10 règles 7, 16 et 18, v2.17) — `index.mdx` et `index.<lang>.mdx` ne sont plus des fichiers index : jamais lus, ils ne rendent pas leur dossier porteur et produisent `index-mdx-forbidden` (`error`) dans toute racine, `placeholder` et `conflict` compris ; l'intégration, le loader et `isIndexFile` ne les admettent plus (`isForbiddenIndexFile` les reconnaît). `attachment-active-content` (`warning`) signale une entrée `media/` d'extension `.html` `.htm` `.xhtml` `.svg` `.svgz` `.xml` `.xsl` `.xslt` `.js` `.mjs` (`ACTIVE_CONTENT_EXTENSIONS`) : à servir de façon isolée. `private` doit être un booléen YAML : toute autre valeur est `private-type-invalid` (`error`), page de section comprise, et une clé qui n'en diffère que par la casse, des espaces, `_` ou `-` est `private-key-suspect` (`warning`). `gps-precision-excessive` (`warning`) signale un `iptc.gps` à plus de 2 décimales.
- **Schémas d'URL et références sûres** (§1.12, §4.10 règles 15 et 17, v2.17) — `url-scheme-forbidden` (`error`) : une valeur de `cover`, `images[].url`, `files[].url`, `embeds[].url` ou `embeds[].poster`, du frontmatter comme d'`images.json`, hors des formes admises — `http:` ou `https:` (casse ignorée), chemin absolu au site, chemin relatif. `javascript:`, `data:`, `file:`, tout autre schéma, `//hôte`, un chemin absolu à `\`, un caractère de contrôle ou une espace initiale sont refusés ; `embeds[].url` n'admet que `http(s):`. Liste blanche, valeur lue telle qu'écrite : `java<tab>script:` et `<tab>//hôte` sont jugés comme un navigateur les lirait. `reference-unsafe` (`error`) : une référence relative — `cover`, `attachments[].file`, `embeds[].poster`, entrées de `images:` et d'`images.json` — qui contient `\`, un caractère de contrôle, `%2e`, `%2f` ou `%5c` (casse ignorée), ou dont la résolution sort de la racine du **corpus** (non de la racine de validation) ; elle remplace `cover-not-found` et `attachment-not-found`, et une valeur n'a jamais les deux diagnostics. `urlFieldProblem` et `referenceProblem` rendent ce verdict sur une valeur ; le schéma Zod refuse les mêmes formes dans `images`, `files`, `embeds` et `attachments`.
- **Octets vérifiés** (§4.4) — tout ce qui est lu (validation, garde, matérialisation) est confronté à l'empreinte de l'entrée : un fichier qui a changé depuis le listing (`entry-hash-mismatch`) rend le snapshot impubliable. Une entrée `placeholder` (non téléchargée) ou `conflict` (copie conflictuelle) n'est jamais lue et bloque la publication.
- **Garde** (§4.11) — `guardChangeSet(changeSet, base, target, { read, policy })` applique des seuils : suppressions massives, déplacements massifs, fichier trop lourd. **Un seuil absent de `policy` prend sa valeur par défaut** (v2.17) — `maxDeletedSeries` 10, `maxDeletedMediaRatio` 0,25, `maxMovedSeries` 10, `maxFileBytes` 1 Mio pour `content` et `derived`, aucun plafond pour `media` et `other` (`DEFAULT_GUARD_POLICY`) : un runner non surveillé ne publie pas sans limite. Le site les règle à sa mesure, ou les désactive explicitement par `null` — `maxDeletedSeries: null`, `maxFileBytes: { content: null }` pour une seule classe, `maxFileBytes: null` pour toutes ; `0` est un seuil, pas une désactivation. Une valeur qui n'est ni un nombre valide ni `null` (`false`, `NaN`, un négatif, un ratio hors de 0–1) lève une `TypeError` : une faute de frappe ne désactive pas un contrôle en silence. `resolveGuardPolicy(policy)` rend les seuils effectifs, pour les journaliser. Toujours actives, sans seuil ni désactivation : snapshot incomplet ou vide, et série privée (`private: true` sur l'un de ses fichiers index) qui ne l'est plus dans target. `private` se lit en **booléen strict** (`true`, `True`, `TRUE`) : `"true"`, `yes`, `1`, une liste ou une clé `Private` ne sont pas un marqueur, si bien qu'une série privée dont le `private` de target prend l'une de ces formes est exposée. La garde est *fail-closed* côté base : un fichier index illisible (non matérialisé, octets divergents, frontmatter illisible) y rend la série privée par prudence.
  - **Rupture** (spec 2.17) : sans seuil, la garde était inactive. Un site qui passait `policy: {}` voit maintenant `guard-mass-deletion`, `guard-mass-move` ou `guard-oversize` sur des volumes que rien ne bornait. Pour retrouver l'ancien comportement, désactiver chaque seuil : `policy: { maxDeletedSeries: null, maxDeletedMediaRatio: null, maxMovedSeries: null, maxFileBytes: null }`.
- **Originaux** (§1.9, §4.11, v2.11) — le snapshot d'une source garde ses RAW et sidecars ; le snapshot **publié** n'en a jamais. `publishable(target)` les retire (`id` recalculé) et retire aussi `source`, la racine du dossier source et la révision du provider (v2.17) : c'est vers lui que va le diff de publication, c'est lui qu'on matérialise et qu'on enregistre. `identity` y reste, car le diff en a besoin — un site qui versionne son snapshot publié dans un dépôt public la retire de son exemplaire. La validation porte sur `target` tel quel. La garde rapporte l'exclusion en `guard-originals-excluded` (`info`, champs `count` et `bytes`) et n'évalue `guard-oversize` que sur la projection : un RAW de 80 Mo ne bloque pas une publication dont il est exclu.
- **Manifeste dérivé** (§1.5.1, v2.12) — `images.json` est une donnée `derived` qu'un outil d'ingestion PEUT régénérer, mais il NE DOIT PAS en produire pour une série dont l'`index.md` porte `images:` : il violerait lui-même la règle d'exclusivité (`images-conflict`). `buildSeriesImagesManifest(snapshot, dir, { read, urlFor? })` lit le fichier index et rend `null` dans ce cas — ou quand le frontmatter est illisible ; sinon le manifeste de `buildImagesManifest`, qui, lui, ne lit pas le frontmatter. Ce manifeste passe en forme longue `{ url, width, height }` pour les entrées dont l'option `sizeFor` connaît les dimensions (§1.5.1).

### Providers

| Provider | Capacités | Particularités |
|---|---|---|
| `FilesystemProvider` | lecture/écriture locales, `sha256` + `dropbox` calculés | hachage en flux, dossiers exclus jamais parcourus ; lien symbolique jamais suivi (§4.0) : ignoré, sans entrée au snapshot, signalé par `entry-symlink` (`warning`) dans `diagnostics`, le listing restant complet (`followSymlinks` est obsolète et sans effet) ; erreur de lecture → `complete: false` avec le motif dans `problems` ; marqueur `.<nom>.icloud` lu comme `<nom>` en `placeholder` (spec 2.19, §4.8), `<nom>` l'emportant s'il existe |
| `ICloudDriveProvider` | `FilesystemProvider`, plus `materializationAware` | un fichier resté dans iCloud est téléchargé en le lisant, sinon listé `placeholder` ; voir *iCloud Drive* |
| `DropboxProvider` | lecture/écriture distantes, incrémental, identité stable, webhook, `dropbox` | OAuth avec ou sans secret (PKCE), retry 429/5xx avec `Retry-After` plafonné (`maxRetryWait`, 60 s), upload par session au-delà de 150 Mio, casse des dossiers reconstruite ; les erreurs ne recopient jamais le corps de la réponse ; rafraîchissement du jeton partagé entre requêtes simultanées ; `read`/`write` refusent un chemin hors §4.1. `DropboxClient.upload` **remplace** un fichier existant par défaut (`mode: 'overwrite'`) — `{ mode: 'add' }` pour refuser |
| `WebDAVProvider` | lecture/écriture distantes, `x-etag` | PROPFIND `Depth: 1` récursif, ETag fort conservé tel que rendu par le serveur, ETag faible (`W/`) ignoré ; fichier sans taille ou réponse en erreur dans un `207` → `complete: false` ; `Authorization` jamais transmis vers un autre hôte, port ou protocole ; identifiants jamais dans une erreur. `https://` exigé hors boucle locale (`allowInsecureHttp: true` pour l'autoriser), délai de 120 s par requête (`timeoutMs`), listing plafonné à 32 Mio (`maxListingBytes`), `maxFileBytes` pour borner un fichier lu ; la réponse XML est lue en un seul passage, imbrication limitée à 256 niveaux (au-delà, la réponse est refusée) |

Un pipeline ne suppose jamais une capacité absente : sans webhook, il réconcilie périodiquement ; sans incrémental, il relit le listing complet (`waitForQuiescence` compare alors des listings successifs).

**Cache de hash du `FilesystemProvider`** (§4.4, « Coût et cache », #158 PERF-007). Sans provider d'API de hash, chaque `list()` relit tout le corpus. `new FilesystemProvider({ root, hashCache: true })` réutilise l'empreinte d'un fichier d'un listing à l'autre, sans relire ses octets, quand son chemin, sa taille et sa date de modification sont **tous** identiques — la règle de la spec. Le snapshot est le même, entrée par entrée, qu'avec un calcul complet. Le cache vit en mémoire, dans l'instance : il sert à un processus qui relie plusieurs fois le même corpus (un watcher, un daemon), pas à une commande qui ne liste qu'une fois.

Il est **désactivé par défaut**, parce qu'une empreinte tenue pour juste d'après la date est un pari : un fichier réécrit à taille et date identiques passerait inaperçu. Il n'est jamais une source de vérité — `materializeSnapshot` vérifie toujours les octets lus contre l'empreinte du snapshot. Sur `entry-hash-mismatch`, appelez `provider.invalidateHashes()` (ou `invalidateHashes(path)`) avant de relister ; `write()` oublie déjà l'empreinte du chemin qu'il écrit.

Le webhook Dropbox n'est qu'un **déclencheur** : `dropboxChallenge(url)` répond à la vérification, `verifyDropboxSignature(rawBody, header, appSecret)` authentifie la notification. Le Worker qui les appelle ne lit jamais Dropbox.

### iCloud Drive

```ts
import { ICloudDriveProvider, iCloudDrivePath } from '@regrets/hyperfocale/ingest/icloud';

const source = new ICloudDriveProvider({ root: iCloudDrivePath('Mon site'), ignore: ['_todo/'] });
const listing = await source.list();
```

Le runner lit, sur un Mac, le dossier que le système tient à jour sous `~/Library/Mobile Documents/com~apple~CloudDocs/`. La racine ne peut pas être iCloud Drive entier.

- Un fichier non téléchargé n'est **jamais omis** : il est `placeholder`, donc `entry-not-materialized` bloque la publication.
- Depuis macOS Sonoma, il garde son nom et sa taille, avec `blocks === 0` (mesuré sur macOS 27 après `brctl evict`, fichiers de 92 o à 3 Mo ; une lecture les retélécharge en moins d'une seconde, `sha256` inchangé). C'est une heuristique : par défaut le fichier est lu (`materialize`), avec un délai (`materializeTimeoutMs`, 120 s). `materialize: false` ne télécharge rien.
- Une lecture abandonnée continue en arrière-plan : terminer le runner par `process.exit()`. Le parcours des dossiers n'a pas de délai.
- Les versions concurrentes d'iCloud ne sont pas visibles depuis Node : l'état `conflict` n'est jamais posé.
- Les empreintes `sha256` et `dropbox` sont calculées : le premier diff après un passage depuis Dropbox est vide si le corpus a été copié tel quel.
- La quiétude (spec §4.8) reste à l'orchestration : `waitForQuiescence` compare les chemins, tailles et empreintes de listings successifs.

### kDrive (WebDAV)

```ts
import { WebDAVProvider, kDriveWebDAVUrl } from '@regrets/hyperfocale/ingest/webdav';

const source = new WebDAVProvider({
  url: kDriveWebDAVUrl({ driveId: process.env.KDRIVE_ID, folder: 'Mon site' }),
  username: process.env.KDRIVE_USER,
  password: process.env.KDRIVE_APP_PASSWORD,
});
```

**Non éprouvé sur un kDrive réel** : la forme de ses ETags (fort, faible ou absent) n'a pas été vérifiée. Avec des ETags faibles ou absents, les entrées restent sans empreinte et la publication est bloquée (`entry-hash-missing`) : le provider ne hache pas les octets à leur place. WebDAV est indisponible avec kSuite Free et Standard et avec my kSuite ([FAQ Infomaniak](https://www.infomaniak.com/fr/support/faq/2409/se-connecter-a-kdrive-par-webdav)).

### Orchestration minimale

```ts
import { readFile, writeFile } from 'node:fs/promises';
import {
  CORPUS_CONFIG_FILE, createSnapshot, diffSnapshots, guardChangeSet, memoizeRead,
  parseCorpusConfig, parseSnapshot, publishable, validateSnapshot,
} from '@regrets/hyperfocale/ingest';
import type { CorpusRoot } from '@regrets/hyperfocale/ingest';
import { FilesystemProvider, materializeSnapshot } from '@regrets/hyperfocale/ingest/fs';
import { DropboxClient, DropboxProvider } from '@regrets/hyperfocale/ingest/dropbox';

const source = new DropboxProvider({
  client: new DropboxClient({ refreshToken: process.env.DROPBOX_REFRESH_TOKEN, appKey: process.env.DROPBOX_APP_KEY }),
  root: '/Mon site',
  ignore: ['_todo/'],
});
const corpus = new FilesystemProvider({ root: 'content' }); // le dossier que lit le Content Layer
// Validation et garde lisent les mêmes fichiers index de la source : une lecture
// mémorisée les partage, chaque fichier n'est lu qu'une fois.
const readSource = memoizeRead((path: string) => source.read(path));

// 1. Dernier état publié (versionné avec le site) et état courant de la source.
const base = parseSnapshot(await readFile('.hyperfocale/snapshot.json', 'utf-8'));
const listing = await source.list();
const target = await createSnapshot(listing.entries, {
  complete: listing.complete,
  source: { provider: 'dropbox', revision: listing.revision },
});

// 2. Les racines du corpus (§1.13) : celles de `hyperfocale.json`, sinon celles
//    du site. Un fichier illisible arrête tout, sans repli.
const SITE_ROOTS: readonly CorpusRoot[] = [{ path: 'series', kind: 'series' }, { path: 'pages', kind: 'pages' }];
const declared = target.entries.some((entry) => entry.path === CORPUS_CONFIG_FILE)
  ? parseCorpusConfig(await readSource(CORPUS_CONFIG_FILE))
  : null;
if (declared?.status === 'invalid') throw new Error(`${CORPUS_CONFIG_FILE} : ${declared.reason}`);
const roots = declared?.config.roots ?? SITE_ROOTS;

// 3. Diff, validation, garde : une seule erreur, et rien n'est publié.
//    Le diff va vers la projection publiable : ni les originaux (RAW, sidecars,
//    §4.11) ni les dossiers hors racines n'arrivent dans le site. `publishable`
//    et la garde reçoivent les mêmes `roots`.
const published = await publishable(target, { roots });
const changeSet = diffSnapshots(base, published);
const diagnostics = [
  // Avec le fichier, la validation en tire ses racines ; sans lui, on les donne.
  ...(await validateSnapshot(target, {
    read: readSource,
    ...(declared === null ? { roots: roots.filter((root) => root.kind === 'series') } : {}),
  })),
  ...(await guardChangeSet(changeSet, base, target, {
    roots,
    read: (side, path) => (side === 'base' ? corpus.read(path) : readSource(path)),
    // Un seuil omis prend son défaut (§4.11) ; `null` le désactive.
    policy: { maxDeletedSeries: 5, maxDeletedMediaRatio: 0.2 },
  })),
];
if (diagnostics.some((d) => d.severity === 'error')) throw new Error('publication refusée');

// 4. Matérialisation, puis le nouvel état publié. `astro build` lit `content/`
//    comme n'importe quel corpus Hyperfocale.
await materializeSnapshot(changeSet, { targetDir: 'content', read: (path) => source.read(path) });
await writeFile('.hyperfocale/snapshot.json', `${JSON.stringify(published, null, 2)}\n`);
```

#### Ce que garantit `materializeSnapshot`, et ce qu'il ne garantit pas

- **Confinement** : aucune écriture, suppression ni renommage hors de `targetDir`. Un chemin non conforme au §4.1 (`..`, `/` initial…) ou dont un composant sous `targetDir` est un lien symbolique — le fichier compris — lève `UnsafePathError` avant toute opération ; le contrôle est refait juste avant d'appliquer. `targetDir` lui-même peut être un lien : c'est le choix de l'appelant.
- **Tout ou rien à la lecture** : tout ce qui doit être écrit est lu et vérifié contre son empreinte (`sha256`, puis `dropbox`) *avant* la moindre modification. Une empreinte divergente (`ContentMismatchError`) ou une lecture en échec laisse le dossier intact.
- **Mémoire bornée** (#158, PERF-008) : `read` rend un fichier entier, et `materializeSnapshot` en lit plusieurs à la fois (`concurrency`, défaut 4). L'option `maxInFlightBytes` (défaut 256 Mio) plafonne les **octets lus en même temps** : la taille de chaque entrée étant connue avant sa lecture, la suivante ne part que si le total en vol tient dans le budget. Des images de quelques Mo ne sont pas ralenties ; des vidéos de plusieurs centaines de Mo se lisent une par une. Un fichier plus gros que le budget est lu **seul**, jamais refusé : le pic reste alors celui de ce fichier. Une vraie lecture en flux demande une extension du contrat de provider, que la spec ne décrit pas (`izo/hyperfocale-spec#60`).
- **Pas de perte** : une erreur d'entrée-sortie *pendant* l'application laisse le dossier à moitié à jour, mais conserve le dossier de transit (`.hyperfocale-materialize-…`), qui porte les fichiers lus et les sources des déplacements.
- **Rien hors du changeset** n'est supprimé ; les dossiers vidés sont retirés, jusqu'au premier qui ne l'est pas.
- **Non garanti** : l'exclusion d'un autre processus qui modifierait `targetDir` pendant l'opération. Le contrôle des liens réduit la fenêtre, il ne la ferme pas.

La réplication des médias vers un stockage objet, le déploiement et les redirections des séries déplacées (`summarizeChangeSet`) appartiennent au site.

### Conformité

Le module passe toutes les fixtures cross-language de la spec (`fixtures/ingestion/`), les mêmes que lit le CMS Swift, épinglées sur `3dc3881` (2.20-draft). Les cas de provider (`providers/`, liens symboliques et marqueur iCloud) se rejouent, par le `FilesystemProvider` et l'`ICloudDriveProvider`, sur un arbre que le test crée ; celui qui demande des liens se saute là où la plateforme ne sait pas en créer. Le commit épinglé est lu dans `tests/fixtures/spec-ingestion/SOURCE`. Elles sont copiées à une ref épinglée sous `tests/fixtures/spec-ingestion/` :

```bash
npm run fixtures:sync -- --ref <ref>   # recopie les fixtures d'une ref de izo/hyperfocale-spec et l'épingle dans SOURCE
npm run fixtures:check                 # vérifie la copie octet pour octet contre le commit épinglé
```

Les fixtures de la couche 1 (`fixtures/format/` : tri des séries, parent d'une série, routes) sont copiées au même commit sous `tests/fixtures/spec-format/`, avec leur propre `SOURCE`, par les mêmes commandes. `tests/unit/format-conformance.test.ts` en rejoue le tri et le parent ; les routes ne le sont pas (le routage est celui d'Astro, le plugin n'expose aucune fonction pure de résolution d'URL).

**Ce que la 2.17 vérifie ici.** Les fixtures rejouées exercent, côté couche 4 : `url-scheme-forbidden`, `reference-unsafe`, et la comparaison des références en NFC, octet à octet, casse comprise ; `index-mdx-forbidden` ; `private-type-invalid` et `private-key-suspect` ; `attachment-active-content` ; `gps-precision-excessive` ; les bornes de lecture de `frontmatter-limits` ; les seuils par défaut de la garde (`defaults-*`) ; la projection publiable sans `source` ; `entry-symlink` côté provider filesystem. Côté couche 1, le tri par jour écrit (cas `fuseau-ecrit`) et le parent d'une série. Ont leurs propres tests, hors fixtures : la forme des identifiants d'embed (§1.12), les bornes de `iptc.gps` et le code ISO de `iptc.country_code` (Annexe A), le jeton `--hf-lightbox-bg` (Annexe D) et le rejet par `TypeError` d'un seuil de garde mal formé.

**Ce qu'elles n'exercent pas, et que ce module ne revendique pas.** Le plugin n'assainit pas le HTML rendu depuis le body (§1.12) ; il n'a ni liste blanche d'hôtes ni contrôle des adresses résolues pour la récupération d'URL au build (§1.12 — les fixtures `fixtures/security/` de la spec ne sont pas copiées ni rejouées ici) ; le service isolé des documents joints (§1.12) est l'affaire du site, `attachment-active-content` ne fait que signaler le fichier ; les exigences de §4.0 sur les providers autres que les liens symboliques (portée en lecture seule, secrets, signature et horodatage du webhook) n'ont pas été revérifiées pour la 2.17 ; `routes.json` n'est pas rejoué. La conformité à la 2.17 est donc partielle, et c'est ce que les tests ci-dessus bornent.

---

## Développement

```bash
# Depuis la racine du repo
npm run build        # tsup → dist/ (ESM + types)
npm run dev          # tsup --watch
npm run typecheck    # tsc --noEmit
npm run test:unit    # tests unitaires (~1s)
npm test             # tous les tests, build Astro inclus (~60s)
npm run pack:dry     # vérifier le contenu du package
```

Voir [`examples/demo-site/`](examples/demo-site/) pour un site consommateur complet. Pour publier une version : [`docs/publication.md`](docs/publication.md).

---

## Licence

[MIT](LICENSE) — © 2026 Mathieu Drouet
