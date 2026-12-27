/**
 * Tests e2e des routes automatiques injectées par le plugin hyperfocale.
 *
 * Stratégie : builder le demo-site avec `astro build`, puis analyser
 * les fichiers HTML générés pour vérifier les routes et leur contenu.
 *
 * Pourquoi ce choix :
 * - Pas de Playwright (règle projet)
 * - Pas de @astrojs/test-utils (non installé)
 * - Le build statique Astro est déterministe et vérifiable via le filesystem
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');
const DEMO_SITE = resolve(ROOT, 'examples/demo-site');
const DEMO_DIST = resolve(DEMO_SITE, 'dist');

/**
 * Builder le plugin puis le demo-site une seule fois avant tous les tests.
 * Timeout élevé car `astro build` peut prendre 30-60s.
 */
// `Icon\r` (icône de dossier macOS, §4.2) porte un retour chariot dans son nom :
// on ne le versionne pas, on le crée le temps du build (#155).
const ICON_FILE = resolve(DEMO_SITE, 'src/content/series/atelier-2026/media', 'Icon\r');

beforeAll(async () => {
  writeFileSync(ICON_FILE, `SENTINELLE-ICON-CR\n${'x'.repeat(8000)}`);

  // 1. Builder le plugin (génère dist/)
  execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'pipe' });

  // 2. Installer les deps du demo-site (crée le symlink @regrets/hyperfocale → ../../)
  execFileSync('npm', ['install', '--prefer-offline'], { cwd: DEMO_SITE, stdio: 'pipe' });

  // 3. Builder le demo-site (génère examples/demo-site/dist/). Vitest exporte
  // `DEV`, `MODE`, `PROD`… dans l'environnement : Vite les lit au build, et un
  // brouillon passerait alors pour une série en développement. On les retire
  // pour que le build soit un vrai build de production.
  const buildEnv: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production' };
  for (const key of ['DEV', 'PROD', 'MODE', 'SSR', 'BASE_URL', 'TEST']) delete buildEnv[key];
  execFileSync('npm', ['run', 'build'], {
    cwd: DEMO_SITE,
    stdio: 'pipe',
    env: buildEnv,
  });
}, 180_000);

afterAll(() => {
  rmSync(ICON_FILE, { force: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function htmlOf(relPath: string): string {
  const abs = resolve(DEMO_DIST, relPath);
  if (!existsSync(abs)) {
    throw new Error(`Fichier HTML non généré : ${abs}`);
  }
  return readFileSync(abs, 'utf-8');
}

function fileExists(relPath: string): boolean {
  return existsSync(resolve(DEMO_DIST, relPath));
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Structure de build
// ─────────────────────────────────────────────────────────────────────────────

describe('dossiers en `_` (§4.2)', () => {
  it('ni page, ni média, ni document joint dans le build', () => {
    const emitted = readdirSync(DEMO_DIST, { recursive: true }) as string[];
    expect(emitted.filter((path) => /_brouillon|nonpublie/.test(path))).toEqual([]);
    expect(htmlOf('series/index.html')).not.toContain('Brouillon jamais publié');
  });
});

describe('build du plugin', () => {
  it('génère dist/index.js', () => {
    expect(existsSync(resolve(ROOT, 'dist/index.js'))).toBe(true);
  });

  it('génère dist/helpers/index.js', () => {
    expect(existsSync(resolve(ROOT, 'dist/helpers/index.js'))).toBe(true);
  });

  it('génère dist/components/index.js', () => {
    expect(existsSync(resolve(ROOT, 'dist/components/index.js'))).toBe(true);
  });

  it('copie dist/routes/*.astro', () => {
    expect(existsSync(resolve(ROOT, 'dist/routes/series-list.astro'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/routes/series-detail.astro'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/routes/series-page.astro'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/routes/series-page-legacy.astro'))).toBe(true);
  });

  it('copie dist/theme/base.css', () => {
    expect(existsSync(resolve(ROOT, 'dist/theme/base.css'))).toBe(true);
  });

  it('copie dist/components/*.astro', () => {
    expect(existsSync(resolve(ROOT, 'dist/components/SeriesCard.astro'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/components/SeriesList.astro'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/components/SeriesGallery.astro'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'dist/components/SeriesLightbox.astro'))).toBe(true);
  });

  it('dist/index.js peut être chargé par Node.js sans erreur (pas d\'import astro: au top-level)', () => {
    // Si le build du demo-site a réussi (beforeAll), c'est que dist/index.js
    // est chargeable par Node.js — preuve que les imports astro: sont confinés
    // dans le module virtuel (template literal) et non au top-level du module.
    expect(existsSync(resolve(DEMO_DIST, 'series/index.html'))).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Routes générées par le demo-site
// ─────────────────────────────────────────────────────────────────────────────

describe('route /series/ (liste des séries)', () => {
  it('génère le fichier series/index.html', () => {
    expect(fileExists('series/index.html')).toBe(true);
  });

  it('contient la structure HTML de base', () => {
    const html = htmlOf('series/index.html');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html');
    expect(html).toContain('</html>');
  });

  it('contient le titre "Séries photo"', () => {
    const html = htmlOf('series/index.html');
    expect(html).toContain('Séries photo');
  });

  it('contient le thème CSS injecté (custom properties --hf-*)', () => {
    const html = htmlOf('series/index.html');
    expect(html).toContain('--hf-color-bg');
    expect(html).toContain('--hf-color-accent');
    expect(html).toContain('--hf-gallery-gap');
  });

  it('contient le composant SeriesList (classe .hf-series-list)', () => {
    const html = htmlOf('series/index.html');
    expect(html).toContain('hf-series-list');
  });

  it('contient les styles du mode sombre (prefers-color-scheme)', () => {
    const html = htmlOf('series/index.html');
    expect(html).toContain('prefers-color-scheme');
    expect(html).toContain('dark');
  });
});

describe('route /index.html (page d\'accueil)', () => {
  it('génère le fichier index.html', () => {
    expect(fileExists('index.html')).toBe(true);
  });

  it('contient le titre "Hyperfocale Demo"', () => {
    const html = htmlOf('index.html');
    expect(html).toContain('Hyperfocale Demo');
  });

  it('contient un lien vers /series/', () => {
    const html = htmlOf('index.html');
    expect(html).toContain('/series/');
  });

  it('contient le thème CSS injecté', () => {
    const html = htmlOf('index.html');
    expect(html).toContain('--hf-color-bg');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Intégration du plugin (contenu de dist/index.js)
// ─────────────────────────────────────────────────────────────────────────────

describe('intégration hyperfocale (dist/index.js)', () => {
  const indexContent = readFileSync(resolve(ROOT, 'dist/index.js'), 'utf-8');

  it('exporte la fonction hyperfocale par défaut', () => {
    expect(indexContent).toContain('function hyperfocale');
  });

  it('injecte les 3 routes via injectRoute()', () => {
    expect(indexContent).toContain('series-list.astro');
    expect(indexContent).toContain('series-detail.astro');
    expect(indexContent).toContain('series-page.astro');
  });

  it('configure le module virtuel virtual:hyperfocale/collection', () => {
    expect(indexContent).toContain('virtual:hyperfocale/collection');
  });

  it('injecte le CSS du thème via injectScript', () => {
    expect(indexContent).toContain('injectScript');
    expect(indexContent).toContain('base.css');
  });

  it('utilise vite.define pour passer les options aux routes', () => {
    expect(indexContent).toContain('HYPERFOCALE_PREFIX');
    expect(indexContent).toContain('HYPERFOCALE_PAGE_SIZE');
    expect(indexContent).toContain('HYPERFOCALE_THEME');
  });

  it('utilise le loader Content Layer glob (pas de type: content)', () => {
    expect(indexContent).not.toContain("type: 'content'");
    expect(indexContent).toContain('astro/loaders');
    expect(indexContent).toContain('loader: glob(');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Routes inexistantes (404)
// ─────────────────────────────────────────────────────────────────────────────

describe('routes inexistantes', () => {
  it('ne génère pas de fichier pour un slug inexistant', () => {
    // Un slug qui n'existe pas ne doit pas avoir de fichier HTML
    expect(fileExists('series/slug-inexistant/index.html')).toBe(false);
  });

  it('ne génère pas de page 2 quand pageSize >= nombre d\'images', () => {
    // Le demo-site a pageSize=4 et 4 images par série -> pas de page 2
    // (même si la collection était peuplée)
    expect(fileExists('series/bretagne-2024/2/index.html')).toBe(false);
  });
});

describe('pagination sous `page/` (spec §1.6, 2.13)', () => {
  it('génère la page 2 sous /page/2/', () => {
    expect(fileExists('series/galerie-paginee-2024/page/2/index.html')).toBe(true);
    expect(htmlOf('series/galerie-paginee-2024/page/2/index.html')).toContain('Page 2');
  });

  it('la page 1 de la galerie pointe vers /page/2/, jamais vers /2/', () => {
    const html = htmlOf('series/galerie-paginee-2024/index.html');
    expect(html).toContain('href="/series/galerie-paginee-2024/page/2/"');
    expect(html).not.toContain('href="/series/galerie-paginee-2024/2/"');
  });

  it('redirige l\'ancienne forme /2/ vers /page/2/', () => {
    expect(fileExists('series/galerie-paginee-2024/2/index.html')).toBe(true);
    const html = htmlOf('series/galerie-paginee-2024/2/index.html');
    expect(html).toContain('http-equiv="refresh"');
    expect(html).toContain('/series/galerie-paginee-2024/page/2/');
  });

  it('une sous-série dont le slug est 2 garde son URL : la page 2 de la galerie ne la confond pas', () => {
    const sub = htmlOf('series/collision-pagination-2024/2/index.html');
    expect(sub).toContain('Sous-série numéro 2');
    expect(sub).not.toContain('http-equiv="refresh"');
    const gallery = htmlOf('series/collision-pagination-2024/page/2/index.html');
    expect(gallery).toContain('Page 2');
    expect(gallery).not.toContain('Sous-série numéro 2');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Page d'index de section (spec §1.10, #SPEC-001)
// ─────────────────────────────────────────────────────────────────────────────

describe('page d\'index de section (§1.10)', () => {
  // Le seul fait que `beforeAll` ait abouti prouve le correctif central :
  // `archives/index.md` porte `type: section` et n'a pas de `date`, ce qui
  // faisait échouer la validation de la collection — donc tout le build.
  it('le build passe avec un index.md `type: section` sans date', () => {
    expect(fileExists('series/index.html')).toBe(true);
  });

  it('la section n\'apparaît pas dans le listing des séries', () => {
    const html = htmlOf('series/index.html');
    expect(html).not.toContain('Archives');
    expect(html).not.toContain('href="/series/archives/"');
  });

  it('aucune page de galerie n\'est générée pour la section', () => {
    expect(fileExists('series/archives/index.html')).toBe(false);
  });

  it('les séries rangées dans la section restent des séries à part entière', () => {
    expect(fileExists('series/archives/concerts-2023/index.html')).toBe(true);
    expect(htmlOf('series/index.html')).toContain('Concerts 2023');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Line-up des sous-séries (spec §1.8, H2)
// ─────────────────────────────────────────────────────────────────────────────

describe('série conteneur et line-up (§1.8)', () => {
  // `festival-2024/` porte son propre index.md daté, sa galerie, et deux
  // sous-séries. Leurs `lineup_order` contredisent volontairement les dates :
  // un line-up trié chronologiquement les afficherait dans l'autre sens.
  const container = () => htmlOf('series/festival-2024/index.html');

  it('génère les deux niveaux d\'URL', () => {
    expect(fileExists('series/festival-2024/index.html')).toBe(true);
    expect(fileExists('series/festival-2024/set-aurore/index.html')).toBe(true);
    expect(fileExists('series/festival-2024/set-crepuscule/index.html')).toBe(true);
  });

  it('affiche le line-up sur la page du conteneur', () => {
    const html = container();
    // `class="hf-lineup"` et non `hf-lineup` : le <style> scopé de la route
    // injecte la règle CSS dans toutes les pages, rendue ou non.
    expect(html).toContain('class="hf-lineup"');
    expect(html).toContain('Set du crépuscule');
    expect(html).toContain('Set de l\'aurore');
  });

  it('le conteneur garde sa galerie propre', () => {
    // §1.8 : « body + galerie propre éventuelle + liste des sous-séries ».
    expect(container()).toContain('hf-gallery');
  });

  it('`lineup_order` pilote l\'ordre, pas la date', () => {
    const html = container();
    // set-crepuscule (20/07, order 1) doit précéder set-aurore (21/07, order 2).
    expect(html.indexOf('Set du crépuscule')).toBeLessThan(html.indexOf('Set de l\'aurore'));
  });

  it('une série ordinaire n\'affiche aucun line-up', () => {
    expect(htmlOf('series/bretagne-2024/index.html')).not.toContain('class="hf-lineup"');
  });

  it('le cover du conteneur traverse un sous-dossier', () => {
    // §1.8 : « le `cover` du conteneur PEUT pointer vers une image d'une
    // sous-série, en chemin relatif » — dérogation explicite au « pas de
    // récursion dans media/ » de §1.6.
    //
    // Que le build aboutisse est déjà une preuve : `image()` valide le chemin
    // au schéma, un cover irrésolu ferait échouer la collection. Reste à
    // vérifier que la card emprunte la branche `cover` et non le repli sur la
    // première image — la couverture optimisée par `<Image>` est servie depuis
    // `/_astro/…webp`, là où le repli sert le fichier d'origine.
    const list = htmlOf('series/index.html');
    const cards = [...list.matchAll(/<article class="hf-card[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]);
    const card = cards.find((c) => c.includes('href="/series/festival-2024/"'));
    expect(card).toBeDefined();
    expect(card).toMatch(/src="\/_astro\/[^"]+\.webp"/);
    expect(card).toContain('alt="Couverture de la série Festival 2024"');
    expect(card).not.toContain('hf-card__placeholder');
    // Le chemin relatif est résolu, pas servi tel quel.
    expect(card).not.toContain('./set-aurore/');
  });

  it('les sous-séries restent listées dans l\'index global', () => {
    // §1.8 : « Listing global : aplatir par défaut ».
    const list = htmlOf('series/index.html');
    expect(list).toContain('Festival 2024');
    expect(list).toContain('Set de l\'aurore');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Manifeste d'images externalisé (spec §1.5.1, #SPEC-002)
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Tests — Entrées locales de `images:` (spec 2.12, §1.5.1)
// ─────────────────────────────────────────────────────────────────────────────

describe('entrées locales de `images:` (§1.5.1, v2.12)', () => {
  // `ordre-editorial-2024/` reprend les trois images de `manifeste-2024/` et
  // le même ordre 03, 01, 02 — écrit cette fois dans `images:` du frontmatter,
  // en entrées relatives : la seule place d'un ordre éditorial dans une source
  // distante. Elles doivent se résoudre comme celles du manifeste.
  const gallery = () => htmlOf('series/ordre-editorial-2024/index.html');

  it('l\'ordre écrit prime sur le tri alphabétique de media/', () => {
    const html = gallery();
    const troisieme = html.indexOf('Troisième vue, posée en tête par le frontmatter');
    const premiere = html.indexOf('alt="Photo 2"');
    const deuxieme = html.indexOf('Deuxième vue, reléguée en fin de galerie');
    expect(troisieme).toBeGreaterThan(-1);
    expect(troisieme).toBeLessThan(premiere);
    expect(premiere).toBeLessThan(deuxieme);
  });

  it('les entrées relatives, longues et courtes, deviennent des assets Astro optimisés', () => {
    const html = gallery();
    expect(html).not.toContain('./media/0');
    expect(html.match(/<img[^>]*class="hf-gallery__img"/g) ?? []).toHaveLength(3);
  });
});

describe('manifeste d\'images externalisé (§1.5.1)', () => {
  // `manifeste-2024/` porte trois images nommées 01/02/03 et un images.json qui
  // les ordonne 03, 01, 02 : si la galerie sortait dans l'ordre alphabétique,
  // c'est que le manifeste n'a pas été lu.
  const gallery = () => htmlOf('series/manifeste-2024/index.html');

  it('génère la page de la série', () => {
    expect(fileExists('series/manifeste-2024/index.html')).toBe(true);
  });

  it('l\'ordre du manifeste prime sur le tri alphabétique de media/', () => {
    // L'ordre se lit dans les `alt`, pas dans les noms d'assets générés :
    // Astro déduplique les images par contenu, si bien qu'un fichier peut
    // sortir sous le nom d'un homonyme d'une autre série.
    const html = gallery();
    const troisieme = html.indexOf('Troisième vue');   // ./media/03.png, 1re du manifeste
    const premiere = html.indexOf('alt="Photo 2"');    // ./media/01.png, forme courte, 2e
    const deuxieme = html.indexOf('Deuxième vue');     // ./media/02.png, 3e
    expect(troisieme).toBeGreaterThan(-1);
    expect(premiere).toBeGreaterThan(-1);
    expect(deuxieme).toBeGreaterThan(-1);
    expect(troisieme).toBeLessThan(premiere);
    expect(premiere).toBeLessThan(deuxieme);
  });

  it('les chemins relatifs sont résolus en assets Astro optimisés', () => {
    // Une URL brute `./media/03.png` signalerait une résolution manquée.
    expect(gallery()).not.toContain('./media/03.png');
  });

  it('la forme longue porte son `alt` jusqu\'au HTML', () => {
    expect(gallery()).toContain('Troisième vue, posée en tête par le manifeste');
  });

  it('la forme courte est acceptée sans alt', () => {
    // `"./media/01.png"` équivaut à `{ "url": "./media/01.png" }` — elle doit
    // produire une image, avec l'alt de repli du composant.
    const images = gallery().match(/<img[^>]*class="hf-gallery__img"/g) ?? [];
    expect(images).toHaveLength(3);
    expect(gallery()).toContain('alt="Photo 2"');
  });

  it('images.json n\'est pas rendu comme document joint', () => {
    // Le nom du fichier apparaît dans la description et le body de la série —
    // ce qui compte est qu'aucune section de pièces jointes ne soit rendue.
    // (`class="hf-attachments` n'apparaît que si le composant a rendu quelque chose.)
    expect(gallery()).not.toContain('class="hf-attachments');
  });

  it('une page sans document joint ne reçoit pas la feuille de SeriesAttachments (0.24.0)', () => {
    // Avant la 0.24.0, le `<style>` scopé du composant partait sur toute page
    // qui l'importait — ici la route de détail — même quand il ne rendait rien.
    // Les jetons `--hf-attachments-*` du thème sont attendus ; les règles du composant, non.
    const RULES = /\.hf-attachments(?:__|--|[\s{,:[])/;
    expect(gallery()).not.toMatch(RULES);
    const assets = resolve(DEMO_DIST, '_astro');
    const css = existsSync(assets)
      ? readdirSync(assets).filter((f) => f.endsWith('.css')).map((f) => readFileSync(resolve(assets, f), 'utf-8')).join('\n')
      : '';
    expect(css).not.toMatch(RULES);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Contenus embarqués — spec §1.11
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `documentaire-2024` porte deux embeds et deux images dans `media/` :
 * `01.png`, photo de la série, et `poster-vimeo.png`, vignette du premier embed.
 *
 * C'est le seul endroit où l'exclusion des posters s'observe réellement : le
 * glob de Vite est statique et vide en test unitaire, donc le scan de `media/`
 * ne s'exerce qu'ici, sur un vrai build.
 */
describe('contenus embarqués (§1.11)', () => {
  const page = () => htmlOf('series/documentaire-2024/index.html');

  it('rend la section des embeds', () => {
    expect(page()).toContain('class="hf-embeds"');
  });

  it('rend une façade pour un lecteur constructible', () => {
    // plateforme reconnue + id → data-hf-embed porte l'URL de lecture.
    expect(page()).toContain('data-hf-embed="https://player.vimeo.com/video/123831041?autoplay=1"');
  });

  it("n'insère aucune iframe au rendu — la façade attend le clic", () => {
    expect(page()).not.toContain('<iframe');
  });

  it('dégrade en lien une plateforme inconnue', () => {
    const html = page();
    expect(html).toContain('class="hf-embeds__link"');
    expect(html).toContain('https://peertube.test/w/abcdef');
    // Aucune façade construite pour elle : un seul data-hf-embed sur la page.
    expect(html.match(/data-hf-embed=/g) ?? []).toHaveLength(1);
  });

  it('conserve un lien fonctionnel sans JavaScript', () => {
    // La façade est un <a href> vers la page de l'hébergeur : sans JS elle
    // reste cliquable, il n'y a jamais de bouton mort.
    expect(page()).toContain('href="https://vimeo.com/123831041"');
  });

  it('porte titre et description dans la légende', () => {
    const html = page();
    expect(html).toContain('Le film');
    expect(html).toContain('74 min');
  });

  it('exclut le poster de la galerie — la seule exception au scan', () => {
    const html = page();
    // Une seule image de galerie : 01.png. poster-vimeo.png n'y est pas.
    const galleryImages = html.match(/<img[^>]*class="hf-gallery__img"/g) ?? [];
    expect(galleryImages).toHaveLength(1);
  });

  it('le poster reste rendu, mais comme vignette d\'embed', () => {
    // Mutation : retirer l'exclusion ferait passer la galerie à 2 images ;
    // retirer le poster du rendu ferait disparaître cette classe.
    expect(page()).toContain('class="hf-embeds__poster"');
  });

  it('réserve le ratio pour éviter un décalage à l\'insertion', () => {
    expect(page()).toContain('aspect-ratio: 1920 / 1080');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// #SEC-001 — les données de contenu ne doivent pas pouvoir rompre un `<script>`
//
// Deux emplacements sérialisent du contenu avec `JSON.stringify` puis l'injectent
// via `set:html`. `JSON.stringify` ne touche ni `<` ni `/` : sans échappement,
// une valeur portant `</script>` ferme la balise et la suite devient du HTML actif.
//
// Ces tests portent sur le HTML **réellement produit** — c'est le seul niveau où
// le bug existe. Un test unitaire ne vérifierait que la ligne de correctif.
// Fixtures : `series/garde-injection/` et `pages/garde-lightbox.astro`.
// ─────────────────────────────────────────────────────────────────────────────

describe('#SEC-001 · rupture de <script> par le contenu', () => {
  /** Portion de `html` comprise entre l'ouverture de `<script …attr…>` et le premier `</script>`. */
  function scriptBody(html: string, attr: string): string {
    const open = html.indexOf(attr);
    expect(open, `balise <script ${attr}> absente du HTML produit`).toBeGreaterThan(-1);
    const start = html.indexOf('>', open) + 1;
    return html.slice(start, html.indexOf('</script>', start));
  }

  it('le JSON-LD encaisse un `</script>` dans le titre de la série', () => {
    const html = htmlOf('series/garde-injection/index.html');
    const body = scriptBody(html, 'application/ld+json');

    // Le titre est bien passé au JSON-LD — sans quoi le test ne prouverait rien.
    expect(body).toContain('marqueur-titre');
    // …mais sous forme échappée : la séquence littérale ne doit pas exister.
    expect(body).not.toContain('</script>');
    expect(body).toContain('\\u003c');
  });

  it('la charge du titre ne devient pas du HTML actif', () => {
    const html = htmlOf('series/garde-injection/index.html');
    // `<em>marqueur-titre</em>` ne doit apparaître nulle part comme balise réelle.
    expect(html).not.toContain('<em>marqueur-titre</em>');
  });

  it('la lightbox encaisse un `</script>` dans un texte alternatif', () => {
    const html = htmlOf('garde-lightbox/index.html');
    const body = scriptBody(html, 'id="hf-lightbox-data"');

    expect(body).toContain('marqueur-lightbox');
    expect(body).not.toContain('</script>');
    expect(body).toContain('\\u003c');
  });

  it('la charge de l\'alt ne devient pas du HTML actif', () => {
    const html = htmlOf('garde-lightbox/index.html');
    expect(html).not.toContain('<em>marqueur-lightbox</em>');
  });

  it('le JSON échappé reste parsable — l\'échappement n\'abîme pas la donnée', () => {
    const body = scriptBody(htmlOf('garde-lightbox/index.html'), 'id="hf-lightbox-data"');
    const parsed = JSON.parse(body) as Array<{ alt?: string }>;
    // `<` est un échappement JSON valide : `JSON.parse` restitue le `<`.
    expect(parsed[0]?.alt).toContain('</script>');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// #SEC-002 — `embeds[].id` ne doit pas pouvoir détourner l'URL de lecture
//
// Depuis la spec 2.17 (§1.12, *Identifiants d'embed*), l'identifiant se borne à
// `^[A-Za-z0-9_-]{1,128}$` avant d'entrer dans une URL de lecture : un autre
// texte (séparateur, `%`, espace, caractère non ASCII) ne s'encode plus, il
// oblige l'adaptateur à se rabattre sur le lien de l'embed. Un id mal formé
// ne produit donc ni `iframe` ni URL de lecture.
// Fixture : `series/garde-injection/`, un embed Vimeo à l'id porteur de `?` et
// `&` (refusé, repli sur le lien) et un second à l'id conforme (façade).
// ─────────────────────────────────────────────────────────────────────────────

describe('#SEC-002 · identifiant d\'embed borné (§1.12)', () => {
  const page = () => htmlOf('series/garde-injection/index.html');

  it('un id hors du motif ne produit aucune URL de lecture', () => {
    const html = page();
    // Ni encodé, ni littéral : l'id `1?autoplay=0&marqueur-id=1` n'entre pas dans une URL.
    expect(html).not.toContain('video/1%3Fautoplay');
    expect(html).not.toContain('video/1?autoplay=0');
    expect(html).not.toContain('&marqueur-id=1');
    expect(html).not.toContain('marqueur-id=1');
  });

  it('un id hors du motif se rabat sur le lien, titre échappé', () => {
    const html = page();
    expect(html).toContain('hf-embeds__link');
    expect(html).toContain('href="https://vimeo.com/123831041"');
    // L'apostrophe du titre arrive échappée dans le HTML.
    expect(html).toContain('Garde encodage d&#39;identifiant');
  });

  it('un id conforme garde la façade et son URL de lecture', () => {
    // Mutation inverse : si le contrôle refusait tout, on perdrait la façade et ce
    // test tomberait sans que les précédents le signalent.
    const html = page();
    expect(html).toContain('player.vimeo.com/video/123831041?autoplay=1');
    expect(html).toContain('Garde identifiant conforme');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Originaux — spec §1.9, v2.11
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `atelier-2026` porte une image, un devis PDF et trois originaux (`.RAF`,
 * `.xmp` et `.Raf`, en casse mixte — #125). Comme pour les posters, le glob de Vite ne s'exerce que sur un vrai
 * build : c'est ici que se vérifie qu'un original n'est ni rendu ni copié.
 */
describe('originaux (§1.9, v2.11)', () => {
  const ORIGINALS = ['DSCF0001.RAF', 'DSCF0001.xmp'];
  const page = () => htmlOf('series/atelier-2026/index.html');

  it('la galerie ne montre que l\'image', () => {
    const images = page().match(/<img[^>]*class="hf-gallery__img"/g) ?? [];
    expect(images).toHaveLength(1);
  });

  it('le devis est un document joint, pas les originaux', () => {
    const html = page();
    expect(html).toContain('class="hf-attachments');
    expect(html).toContain('devis.pdf');
    // Feuille émise une fois, avec le composant ; nom accessible avec le format (0.24.0).
    expect(html.match(/<style data-hf-styles="attachments">/g)).toHaveLength(1);
    expect(html).toMatch(/<a class="hf-attachments__link" href="[^"]+" download aria-label="[^"]* — PDF[^"]*"/);
    expect(html).not.toMatch(/<h2 class="hf-attachments__heading"[^>]*data-astro-cid/);
    // Le body de la série cite les noms : on cherche des liens, pas du texte.
    expect(html).not.toMatch(/href="[^"]*DSCF000[12]\.(RAF|xmp|Raf)/);
  });

  it('aucun original n\'est copié dans le build', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? walk(resolve(dir, d.name)) : [d.name],
      );
    expect(walk(DEMO_DIST).some((n) => /\.(raf|xmp)$/i.test(n))).toBe(false);
  });

  it('aucun original n\'est inliné en data URL', () => {
    // Vite inline en base64 un asset de moins de 4 Ko : le devis, minuscule,
    // sort en `data:application/pdf`. Un original globbé en `?url` sortirait
    // de même — on cherche donc son contenu, pas seulement un fichier.
    const html = page();
    expect(html).toContain('data:application/pdf;base64,');
    for (const name of ORIGINALS) {
      const content = Buffer.from(`atelier-2026/media/${name}\n`).toString('base64');
      expect(html).not.toContain(content);
    }
  });

  // #125 — Vite compare les extensions à la casse près : seule une classe par
  // caractère (`[rR][aA][fF]`) exclut `.Raf` du glob. Sans elle, le fichier est
  // écarté du rendu mais émis quand même. `DSCF0002.Raf` pèse plus de 4 Ko à
  // dessein : sous ce seuil, Vite l'inlinerait dans le bundle serveur, que le
  // build statique jette — le test passerait sans rien prouver. On le cherche
  // partout dans `dist/` : comme fichier, et comme contenu inliné en base64.
  it('un original en casse mixte (`.Raf`) n\'est émis nulle part', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? walk(resolve(dir, d.name)) : [resolve(dir, d.name)],
      );
    const source = readFileSync(resolve(DEMO_SITE, 'src/content/series/atelier-2026/media/DSCF0002.Raf'));
    expect(source.length).toBeGreaterThan(4096);
    const files = walk(DEMO_DIST);
    expect(files.filter((f) => /DSCF0002|\.raf$/i.test(f))).toEqual([]);
    const content = source.toString('base64').slice(0, 64);
    for (const f of files.filter((f) => /\.(html|js|mjs|css|json)$/.test(f))) {
      expect(readFileSync(f, 'utf-8'), f).not.toContain(content);
    }
  });
});

// #155 — fichiers système (§4.2) : `Thumbs.db`, `desktop.ini` et `Icon\r` sont
// posés dans `atelier-2026/media/` (le dernier le temps du build). Plus de 4 Ko
// chacun, pour être émis comme fichiers s'ils étaient globbés.
describe('fichiers système (§4.2)', () => {
  const page = () => htmlOf('series/atelier-2026/index.html');

  it('ne sont pas des documents joints', () => {
    const html = page();
    expect(html).toContain('devis.pdf');
    expect(html).not.toMatch(/Thumbs|desktop\.ini|Icon/);
    expect(html.match(/<a class="hf-attachments__link"/g) ?? []).toHaveLength(1);
  });

  it('ne sont émis nulle part dans le build', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? walk(resolve(dir, d.name)) : [resolve(dir, d.name)],
      );
    const files = walk(DEMO_DIST);
    expect(files.filter((f) => /Thumbs|desktop|Icon/i.test(f))).toEqual([]);
    for (const marker of ['SENTINELLE-THUMBS-DB', '[.ShellClassInfo]', 'SENTINELLE-ICON-CR']) {
      const content = Buffer.from(marker).toString('base64').slice(0, 24);
      for (const f of files.filter((f) => /\.(html|js|mjs|css|json)$/.test(f))) {
        expect(readFileSync(f, 'utf-8'), `${f} / ${marker}`).not.toContain(content);
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// #130 — corpus hors de src/content/ : seriesLoader + resolveSeriesMedia
// ─────────────────────────────────────────────────────────────────────────────

describe('seriesLoader et resolveSeriesMedia dans un vrai build (#130)', () => {
  const RUMEUR = 'archives/concerts/la-rumeur-2005';
  const mediaOf = (html: string) =>
    JSON.parse(/<script type="application\/json" data-media>([^<]*)<\/script>/.exec(html)?.[1] ?? 'null');

  it('une page par entrée et par locale, corpus lu hors de src/content/', () => {
    for (const locale of ['fr', 'en']) {
      expect(fileExists(`corpus/${locale}/${RUMEUR}/index.html`)).toBe(true);
      expect(fileExists(`corpus/${locale}/archives/salon-2022/index.html`)).toBe(true);
    }
  });

  it('repli de locale : index.en.md pour en, index.md sinon (et pour salon-2022 en)', () => {
    expect(htmlOf(`corpus/en/${RUMEUR}/index.html`)).toContain('<h1>La Rumeur — Le Grand Mix (EN)</h1>');
    expect(htmlOf(`corpus/fr/${RUMEUR}/index.html`)).toContain('<h1>La Rumeur — Le Grand Mix</h1>');
    expect(htmlOf('corpus/en/archives/salon-2022/index.html')).toContain('<h1>Salon 2022</h1>');
  });

  it('passthrough d\'un champ inconnu du schéma et body rendu par render()', () => {
    const html = htmlOf(`corpus/fr/${RUMEUR}/index.html`);
    expect(html).toContain('<p data-artist>La Rumeur</p>');
    expect(html).toContain('<strong>Grand Mix</strong>');
  });

  it('médias : scan sans original, couverture explicite, document joint enrichi', () => {
    const media = mediaOf(htmlOf(`corpus/fr/${RUMEUR}/index.html`));
    expect(media.source).toBe('media');
    expect(media.images.map((i: { path: string }) => i.path)).toEqual(['media/01.jpg', 'media/02.jpg']);
    expect(media.cover.src).toBe(`/media/${RUMEUR}/media/02.jpg`);
    expect(media.attachments).toEqual([
      { src: `/media/${RUMEUR}/media/setlist.pdf`, kind: 'document', title: 'Setlist', size: 2 },
    ]);
    expect(media.diagnostics).toEqual([]);
  });

  it('médias : l\'ordre d\'images.json fait foi, couverture = première entrée', () => {
    const media = mediaOf(htmlOf('corpus/fr/archives/salon-2022/index.html'));
    expect(media.source).toBe('manifest');
    expect(media.images.map((i: { path: string }) => i.path)).toEqual(['media/02.jpg', 'media/01.jpg']);
    expect(media.cover.path).toBe('media/02.jpg');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Flux de syndication et sitemap (Annexe E, #155) — feeds: true dans la démo
// ─────────────────────────────────────────────────────────────────────────────

describe('flux RSS, JSON Feed et sitemap (Annexe E, #155)', () => {
  const SITE = 'https://demo.hyperfocale.example';

  it('RSS 2.0 de la langue par défaut : URLs absolues, enclosure, pas de série étrangère', () => {
    const xml = htmlOf('series/feed.xml');
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain(`<link>${SITE}/series/</link>`);
    expect(xml).toContain(`<link>${SITE}/series/atelier-2026/</link>`);
    expect(xml).toContain('<enclosure ');
    expect(xml).not.toContain('English feed');
  });

  it('JSON Feed 1.1 de la langue par défaut', () => {
    const feed = JSON.parse(htmlOf('series/feed.json'));
    expect(feed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(feed.feed_url).toBe(`${SITE}/series/feed.json`);
    expect(feed.items.length).toBeGreaterThan(0);
  });

  it('flux de la langue en : /series/en/feed.xml et .json, seulement ses séries', () => {
    const xml = htmlOf('series/en/feed.xml');
    expect(xml).toContain('<language>en</language>');
    expect(xml.match(/<item>/g)).toHaveLength(1);
    expect(xml).toContain('English feed');
    const feed = JSON.parse(htmlOf('series/en/feed.json'));
    expect(feed.items.map((i: { title: string }) => i.title)).toEqual(['English feed']);
  });

  it('sitemap : toutes les séries publiées, sans brouillon, URLs absolues', () => {
    const xml = htmlOf('sitemap.xml');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(`<loc>${SITE}/series/atelier-2026/</loc>`);
    expect(xml).toContain(`<loc>${SITE}/series/feeds-en-2025/</loc>`);
    expect(xml).not.toContain('feeds-brouillon-2025');
  });

  it('un brouillon n’a pas de page de détail', () => {
    expect(fileExists('series/feeds-brouillon-2025/index.html')).toBe(false);
  });
});
