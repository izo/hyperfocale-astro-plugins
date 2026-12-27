# Changelog

Toutes les modifications notables de ce projet sont documentées ici.

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/)
Versioning : [Semantic Versioning](https://semver.org/lang/fr/)

---

## [Non publié]

## [0.28.0] — 2026-12-27 — spec 2.19 et 2.20 : iCloud Drive, racines du corpus, dossiers en `_`

### À faire par le consommateur qui publie

**Lire `hyperfocale.json` et passer ses `roots` à `publishable` ET à `guardChangeSet`** (`parseCorpusConfig(await source.read(CORPUS_CONFIG_FILE))`, exemple dans le README, *Orchestration minimale*). La validation le suppose : un dossier porteur hors racines n'y reçoit que l'avertissement `entry-outside-roots`, sans contrôle de format ni de sécurité, parce qu'il ne doit pas être publié. Un runner qui ne passe pas les racines le publie **sans qu'il ait été contrôlé**.

### Ajouté

- **Racines du corpus, `hyperfocale.json`** (spec 2.20, §1.13). `/ingest` exporte `parseCorpusConfig`, `rootOfPath`, `isReservedName`, `CORPUS_CONFIG_FILE` et `ROOT_KINDS`. `validateSnapshot` sans `roots` prend les racines `series` du fichier ; fournies, les siennes disent toujours ce qui est jugé. Fichier invalide : `roots-invalid`, et aucun repli sur la racine `''`. Nouveaux avertissements : `entry-outside-roots`, `segment-invalid`, `index-name-invalid`, `conflicted-copy` (les deux derniers valent aussi sans fichier).
- **`publishable(snapshot, { roots })` et `guardChangeSet(…, { roots })`** (§4.11) : un dossier porteur hors de toute racine sort de la projection et ne déclenche plus `guard-oversize`. **Sans `roots`, rien n'est écarté** : le consommateur qui publie doit passer les racines du fichier aux deux. Avec elles, la garde compte les séries supprimées sur la projection, et lève `guard-snapshot-empty` quand la projection n'a aucun contenu ou quand tous les dossiers porteurs sont écartés : une racine retirée ou mal saisie ne dépublie plus sans erreur.
- **Contrôles de sécurité sur tout ce qui se publie** (spec 2.20, §4.10) : avec un `hyperfocale.json`, `validateSnapshot` rend `index-mdx-forbidden`, `attachment-active-content`, `url-scheme-forbidden`, `reference-unsafe`, `private-type-invalid`, `private-key-suspect`, `gps-precision-excessive`, `frontmatter-invalid` et `images-json-invalid` aussi dans les racines `pages` et `other` et hors racines, quelles que soient les `roots` passées. Un dossier écarté de la publication n'en reçoit aucun. Sous une racine `pages`, tout `.md` les subit, index ou non (`pages/bio.md`, et sous `media/`), même quand l'appelant juge le format de cette racine ; ailleurs, seuls les fichiers index sont lus, et un `media/index.md` n'en est pas un. Hors des racines jugées sur le format, un fichier index ou une page sans bloc lisible mais qui s'ouvre par `---` ou `+++` (après BOM et blancs) donne `frontmatter-invalid` : Astro pourrait le lire.
- **`x-mdx-forbidden`** (`error`, §1.14) : un `.mdx` autre qu'un index sous une racine `pages` déclarée.
- **`iCloudDrivePath(chemin, home, { container })`** : dossier rangé dans le conteneur iCloud d'une application.
- Le loader de `/loader` avertit, fichier par fichier, quand un index n'existe qu'en marqueur `.icloud` (non téléchargé), au lieu de l'omettre en silence.
- **`@regrets/hyperfocale/ingest/icloud`** (Node) : `ICloudDriveProvider` lit un dossier d'iCloud Drive sur un Mac — fichier resté dans iCloud téléchargé à la lecture ou listé `placeholder`, jamais omis — et `iCloudDrivePath`.
- **`kDriveWebDAVUrl`** (`/ingest/webdav`) : URL d'un dossier kDrive. Non éprouvé sur un kDrive réel.

### Modifié (ruptures)

- **Tout dossier en `_`, à toute profondeur, n'est plus lu ni publié**, ni `node_modules`, ni `__MACOSX` (spec 2.20, §4.2) : ingestion, loader, collection virtuelle et globs des médias. Cela vaut pour un `_responses/` situé plus bas qu'à la racine, que la 0.27 publiait. **Un dossier déjà publié sous un tel nom sort au diff suivant** (les seuils de la garde peuvent se déclencher), et un ancien snapshot qui en porte une entrée donne `entry-path-invalid`.
- **Marqueur iCloud** (§4.8) : pour `FilesystemProvider` aussi (donc la CLI), `.<nom>.icloud`, jusqu'ici exclu comme fichier à point, est l'entrée `<nom>` en `placeholder` et bloque la publication ; `<nom>` présent l'emporte.
- **ETag faible** (§4.4) : `WebDAVProvider` n'enregistre plus un ETag `W/`. L'entrée reste sans empreinte (`entry-hash-missing`) ; l'`id` change, et le premier diff peut donner `hash-incomparable`.
- **WebDAV** : une réponse en erreur dans un `207` rend le listing `complete: false` (la racine lève) ; les redirections sont suivies par le provider, sans `Authorization` hors de l'origine, y compris sur un Worker de date de compatibilité antérieure au 2025-09-01.
- `FilesystemProvider` : `type` est déclaré `string`, et gagne des points d'extension protégés (`entryFor`, `hashContent`).
- Fixtures de la spec synchronisées sur `2624058` (2.20-draft).
- La collection virtuelle reste sur `glob()` : la passer sur `seriesLoader` changerait des identifiants, donc des URL.

## [0.27.0] — 2026-11-18 — spec 2.17 et 2.18 : confiance, bornes, profil Livraison, données de retour

### Modifié (rupture)

- **`_responses/` à la racine du corpus est exclu par défaut** (spec 2.18, §4.2 ; #180). Le dossier est réservé aux données de retour — réponses de clients à un sondage de livraison : `isExcluded` l'écarte sans règle `ignore`, casse du premier segment ignorée (`_Responses`), donc aucun provider ne l'énumère, il n'entre dans aucun snapshot, une entrée de snapshot à ce chemin produit `entry-path-invalid`, et un delta qui ne porte que lui ne signale aucun changement. Un `_responses` plus bas dans l'arborescence et un nom voisin (`_responses-2025/`) restent ordinaires. **Un corpus qui rangeait autre chose dans un `_responses/` racine le voit sortir du snapshot** — donc ses fichiers passer en `deleted` au diff suivant.
- **`date` : le schéma refuse une date que `date-invalid` refuse** (spec 2.17, §1.3, §4.10 règle 8). `z.coerce.date()` lisait `2024-02-30` le 1er mars, `20240101` le 5 janvier 1970 et `date: null` le 1er janvier 1970, ce qui contournait aussi « `date` requise ». Une chaîne de forme ISO que le calendrier ou l'horloge n'a pas, un nombre et un booléen sont maintenant refusés ; `null` vaut absente. Un texte libre qui n'a pas la forme ISO (`June 1, 2024 12:00:00 UTC`) garde la lecture de `Date`, pour ne pas casser un site qui s'y fie — la validation d'ingestion le refuse toujours.
- **`images[].src.src` est jugée comme tout champ d'URL** (spec 2.17, §1.12). Le schéma et `resolveSeriesMedia` laissaient passer `javascript:`, `data:`, `//hôte` dans la forme objet « `ImageMetadata` déjà traité », que le rendu écrit en `src`. `cover: { src }` reçoit le même contrôle : valeur refusée, repli sur la première image, diagnostic `url-scheme-forbidden` ou `reference-unsafe`.
- **Les seuils de la garde sont actifs par défaut** (spec 2.17, §4.11). Un seuil absent de `policy` prend sa valeur par défaut — `maxDeletedSeries` 10, `maxDeletedMediaRatio` 0,25, `maxMovedSeries` 10, `maxFileBytes` 1 Mio pour `content` et `derived`, aucun plafond pour `media` et `other` — et se désactive par `null` (`maxFileBytes: null` pour toutes les classes, `maxFileBytes: { content: null }` pour une seule). Jusqu'ici une garde à seuil était inactive sans valeur. **Un consommateur qui n'avait fixé aucun seuil (`policy: {}`) voit maintenant `guard-mass-deletion`, `guard-mass-move` (`warning`) ou `guard-oversize` apparaître sur des volumes que rien ne bornait** ; pour garder l'ancien comportement, il désactive chaque seuil par `null`. `GuardPolicy` accepte `null`. `0` reste un seuil. Une valeur qui n'est ni un nombre valide ni `null` (`false`, `NaN`, un négatif, un ratio hors de 0–1, un `maxFileBytes` qui n'est pas un objet) fait rejeter `guardChangeSet` par une `TypeError` : une faute de frappe ne doit pas éteindre un contrôle en silence. Nouveaux exports de `/ingest` : `DEFAULT_GUARD_POLICY`, `resolveGuardPolicy`, `ResolvedGuardPolicy`. Le CLI n'appelle pas la garde : ses commandes ne changent pas.
- **`FilesystemProvider` ne suit plus jamais un lien symbolique** (spec 2.17, §4.0). Un provider filesystem « NE DOIT PAS suivre les liens symboliques » : même sous `root`, un lien vers un dossier dupliquerait la série et un lien vers un fichier ajouterait un second chemin au snapshot. `followSymlinks` est obsolète et sans effet — le type l'accepte encore, il n'active plus rien ; un lien reste ignoré et signalé (`entry-symlink`, ci-dessous). Le listing **reste complet** : la spec écarte « échouer l'ingestion », alors qu'un lien rendait jusqu'ici le listing `complete: false`, donc le snapshot impubliable (`snapshot-incomplete`, `guard-snapshot-incomplete`). Conséquence à connaître : un fichier remplacé par un lien quitte le listing et le diff le range en `deleted` — les seuils de la garde (`guard-mass-deletion`) et l'avertissement sur le chemin du lien sont ce qui le rend visible. `FilesystemProvider.read` refuse un fichier devenu lien entre le listing et la lecture par une `UnsafePathError` (c'était une erreur système `ELOOP`).
- **`publishable()` retire `source`** (spec 2.17, §4.11, §4.0). La racine du dossier source (`/MDR Content`) et la révision du provider ne figurent plus dans le snapshot publié ; le reste de la projection est inchangé — `id`, `identity` et `modifiedAt` des entrées, `createdAt`, `complete`, champs inconnus. Un snapshot sans original était rendu tel quel : il l'est désormais sans `source`, au même `id` (`source` est hors `id`). Le snapshot reçu n'est jamais modifié, et `validateSnapshot(target)`, qui porte sur la source, la voit toujours. Un site qui lisait `source` dans le snapshot publié la lit dans `target`. `identity` reste dans la projection, car le diff en a besoin ; un site qui versionne son snapshot publié dans un dépôt public la retire de son exemplaire, au prix de la détection de déplacement par identité.
- **`index.mdx` n'est plus un fichier index** (spec 2.17, §1.2, §1.12). Un fichier MDX est du code exécuté au build : le module virtuel `virtual:hyperfocale/collection` globe `**/index.md` (et non plus `**/index.{md,mdx}`) — avec `@astrojs/mdx`, le fichier était compilé —, `isIndexFile('index.mdx')` rend `false`, `primaryIndex` et `index-default-missing` ne le comptent plus comme `index.md`, et `guardChangeSet` ne le lit ni ne le compte comme série. Le loader de `/loader` ne l'a jamais lu ; un test le garantit. Un site qui déclare lui-même `glob({ pattern: '**/index.{md,mdx}' })` doit retirer `mdx` (le demo-site l'a fait) et passer ses `.mdx` en `.md`.
- **Le schéma refuse les formes d'URL que la spec 2.17 refuse.** `images` (chaîne et `url`) et `embeds[].poster` n'acceptaient que « une chaîne non vide » : `javascript:`, `data:`, `file:`, `//hôte`, un antislash ou un caractère de contrôle y passaient. `files[].url` et `embeds[].url` passaient par `z.url()`, qui rogne une espace initiale et retire tabulations et sauts de ligne avant qu'on ne les voie : le contrôle de §1.12 porte désormais sur la valeur brute, avant lui. `attachments[].file` et `images[].file` refusent `\`, caractère de contrôle, `%2e`, `%2f` et `%5c`. La sortie de la racine par des `..` dépend du dossier de l'index : seule l'ingestion la juge. `cover` reste hors de `baseSeriesSchema` — le déclarer ferait lever `.extend({ cover: image() })` sur les schémas à `date` obligatoire —, `seriesSchema` le laisse à `image()`.
- **Le schéma borne `iptc.gps` et vérifie `iptc.country_code`** (spec 2.17, Annexe A). `lat` doit être comprise entre -90 et 90, `lng` entre -180 et 180, bornes incluses (`NaN` et l'infini étaient déjà refusés) ; `country_code` doit être un code ISO 3166-1 alpha-2 attribué — l'un des 249 codes de la norme, en majuscules, sans espace : `fr`, `FRA`, `UK`, `XX`, `EU` et `XK` sont refusés. Le §4.10 (règle 18) laisse ces deux contrôles à l'Annexe A et ne leur donne aucun code de diagnostic : ils n'en reçoivent pas non plus, `validateSnapshot` avec `astroSchema: true` (`hyperfocale validate --astro-schema`) les rend en `x-schema-invalid`, et la sortie par défaut reste celle de la spec. **Un site dont le contenu porte `country_code: "FRA"` ou `"fr"`, ou une coordonnée hors bornes (`lat: 999`), voit son build refusé** : `hyperfocale validate --astro-schema` les liste avant le build. Le dossier `page` réservé de l'Annexe A n'est pas contrôlé : il n'a pas non plus de code de diagnostic, et le schéma d'un fichier ne voit pas son dossier.

### Ajouté

- **Écriture de retour confinée** (spec 2.18, §4.2, §4.8 ; #180). `writeResponse(provider, path, bytes)` de `/ingest` n'écrit que sous `_responses/` : chemin hors du dossier, invalide, remontant ou caché → `ResponsePathError`, rien d'écrit. Provider sans capacité d'écriture, ou jeton Dropbox sans `files.content.write` → `ResponseWriteUnsupportedError`, que l'appelant ignore sans bloquer la publication. Nouveaux exports : `RESPONSES_DIR`, `isResponsePath`. Fixtures de la spec synchronisées sur `21d9ca7` (2.18) : `corpora/responses`, `paths/responses`, `providers/responses`, `validation/responses`, `validation/responses-in-snapshot`.
- **Profil Livraison : sondage de notation d'une série** (spec 2.18, Annexe G ; #179). Nouveau composant `SeriesPoll` — le client note chaque image de 1 à 5 puis envoie ; envoi désactivé tant qu'il manque une note, rien n'est transmis avant l'appui sur le bouton, réponse existante reprise au chargement, événement `hf:poll-submitted`. Le formulaire est construit par son script client, publié sous `@regrets/hyperfocale/components/poll-client` (`mountSeriesPoll`, `initSeriesPolls`) pour les sites dont les images ne sont connues qu'après authentification. Feuille à la demande `@regrets/hyperfocale/styles/poll.css`, libellés `poll.*` (fr, en). Nouveau sous-chemin pur `@regrets/hyperfocale/delivery` (ni `node:*`, ni astro, ni zod) : `POLL_SCORES`, `validateScores`, `buildPollDocument`, `parsePollDocument`, `scoresByFile`, `renderPoll`, `readDelivery` (bloc `delivery:`, booléens stricts), `RESPONSES_DIR`, `pollResponsePath`, `pollReportPath`. L'authentification, le stockage de la réponse et le refus du téléchargement tant qu'elle manque restent au site : ils dépendent de son serveur.
- **`entry-symlink` : le provider filesystem signale les liens qu'il ignore** (spec 2.17, §4.0, §4.10). `FilesystemProvider.list()` rend un diagnostic `warning` par lien symbolique rencontré — fichier, dossier, cassé, en cycle, cible dans le corpus ou hors du corpus — sur le chemin du lien (NFC, un seul par couple `(code, path)`), dans le nouveau champ `ProviderListing.diagnostics`. Le lien n'ajoute aucune entrée au snapshot et son dossier n'est pas parcouru : un lien vers la racine ne boucle pas. Un lien dont le chemin est exclu (§4.2 : `.git`, dossier de `ignore`) reste muet, comme n'importe quelle entrée exclue. Ce n'est pas un diagnostic de `validateSnapshot`, qui ne voit que le snapshot : le consommateur du listing le lit (`DiagnosticCode` gagne `'entry-symlink'`). Le CLI le rend : `validate` le range parmi ses diagnostics (avertissement, code de sortie inchangé) et `snapshot` l'écrit sur la sortie d'erreur. La fixture `providers/symlink.json` est rejouée sur un arbre que le test crée — un dépôt ne conserve pas les liens de façon portable — et sautée où la plateforme ne sait pas en créer.
- **Diagnostics de validation fondés sur le chemin ou le frontmatter** (spec 2.17, §1.12, §4.10 règles 7, 16 et 18). `index-mdx-forbidden` (`error`) : `index.mdx` et `index.<lang>.mdx`, dans toute racine de validation, `placeholder` et `conflict` compris — le fichier n'est jamais lu et reste `content` dans le snapshot. `attachment-active-content` (`warning`) : entrée `media` d'extension `.html`, `.htm`, `.xhtml`, `.svg`, `.svgz`, `.xml`, `.xsl`, `.xslt`, `.js` ou `.mjs`, casse ignorée, sans lire le fichier. `gps-precision-excessive` (`warning`) : `iptc.gps.lat` ou `lng` numérique à plus de 2 décimales (`|v − round(v × 100) / 100| > 10⁻⁹`) ; une valeur non numérique est ignorée. `private-type-invalid` (`error`) : `private` présent, non `null` et non booléen, page de section et `index.<lang>.md` compris. `private-key-suspect` (`warning`) : clé de premier niveau qui ne diffère de `private` que par la casse, des espaces, `_` ou `-`. Nouveaux exports de `/ingest` : `isForbiddenIndexFile`, `isActiveContentPath`, `ACTIVE_CONTENT_EXTENSIONS`. Avec `astroSchema`, un `private` mal typé ne double plus son diagnostic par un `x-schema-invalid`.
- **Schémas d'URL et références sûres** (spec 2.17, §1.12, §4.10 règles 15 et 17). `url-scheme-forbidden` (`error`) : une valeur de `cover`, `images[].url`, `files[].url`, `embeds[].url` ou `embeds[].poster` du frontmatter, ou une entrée d'`images.json` (chaîne, ou `url` d'un objet de `images` ou de `files`), qui n'a pas une forme admise — chemin relatif, chemin absolu au site à un seul `/`, `http:` ou `https:` en toute casse. `javascript:`, `data:`, `file:`, `mailto:` et tout autre schéma, `//hôte`, un chemin absolu qui contient `\`, un caractère de contrôle ou une espace initiale sont refusés ; `embeds[].url` n'admet que `http(s):`. C'est une liste blanche, et la valeur se lit telle qu'écrite : `java<tab>script:`, `<tab>javascript:`, `java<NUL>script:` et `<tab>//hôte` sont jugés comme un navigateur les lirait, `javascript%3A` ou `javascript&colon;` ne sont pas décodés. `reference-unsafe` (`error`) : une référence relative — `cover`, `attachments[].file`, `embeds[].poster`, `images[].url`, `files[].url` et entrées relatives d'`images.json` — qui contient `\`, un caractère de contrôle, `%2e`, `%2f` ou `%5c` (casse ignorée, `%252e` n'en est pas un), ou dont la résolution sort de la racine du corpus, et non de la racine de validation ; elle remplace `cover-not-found`, `cover-not-image` et `attachment-not-found`. Une valeur refusée ne subit aucun autre contrôle et n'a qu'un seul diagnostic : une valeur relative à caractère de contrôle est `reference-unsafe`, jamais aussi `url-scheme-forbidden`, sauf si un navigateur y lirait un schéma ou un `/` initial. Le diagnostic porte sur le fichier où la valeur est écrite, `images.json` compris. Nouveaux exports de `/ingest` : `urlFieldProblem`, `referenceProblem` (et leurs types). Avec `astroSchema`, une valeur déjà codée par l'une de ces règles ne redouble pas en `x-schema-invalid`.
- **`resolveSeriesMedia` applique §1.12** : une valeur refusée n'est ni rendue ni comptée — pas d'image, de couverture ni de document joint — et se signale en `url-scheme-forbidden` ou `reference-unsafe` (nouveaux `MediaDiagnosticCode`). Les `embeds[].url` et `embeds[].poster` sont contrôlés aussi, et un poster non sûr n'écarte plus rien du scan de `media/`. Nouvelle entrée `folder` : le dossier de la série relatif à la racine du corpus, qui permet de juger une remontée par `..` (défaut `''`, la série est à la racine). Le résolveur reste pur : ni `node:*`, ni `astro`, ni `zod`.
- **Bornes de lecture de la spec 2.17** (§1.12, §4.10 règles 4 et 6). Un fichier index ou un `images.json` de plus de 1 Mio n'est jamais lu : la validation s'en tient à la `size` du snapshot (`frontmatter-invalid` ou `images-json-invalid`), la garde le tient pour illisible — fail-closed côté base —, et le loader comme `readSeriesMedia` ne lisent que 1 Mio + 1 octet. Un YAML de plus de 32 collections imbriquées (racine comprise), de plus de 100 000 nœuds une fois les alias développés ou à alias circulaire est illisible, de même qu'un JSON de plus de 32 niveaux. La mesure (`measureStructure`) exploite le partage des références d'un alias : un parcours mémoïsé par identité d'objet, arrêté à la première borne franchie, qui ne développe jamais l'arbre — la bombe de la spec (359 octets, 9¹⁰ nœuds) est refusée en quelques millisecondes. Elle s'applique aussi au loader (`seriesLoader`), dont le parseur d'Astro accepte 33 collections : le fichier est refusé avant `prepare` et avant le schéma, avec son chemin dans l'erreur. `MAX_READ_BYTES`, `MAX_NESTING_DEPTH`, `MAX_NODES`, `measureStructure`, `exceedsReadBytes` et `jsonExceedsDepth` sont exportés de `@regrets/hyperfocale/ingest`.
- **Fixtures de conformité de la couche 1** (spec 2.17, `fixtures/format/`). `npm run fixtures:sync` copie désormais aussi `fixtures/format/` sous `tests/fixtures/spec-format/`, avec son `SOURCE`, au même commit que `fixtures/ingestion/` ; `fixtures:check` vérifie les deux copies, et `--path` (non épinglé) aussi. Les options sont inchangées. `tests/unit/format-conformance.test.ts` rejoue `sort-series.json` (contre `getSeriesList` et `compareSeriesOrder`) et `series-parent.json` (contre `getSubSeries`). `routes.json` n'est pas rejoué : le plugin n'a pas de fonction pure qui résolve une URL, le routage est celui d'Astro.
- **Jeton `--hf-lightbox-bg`** (spec 2.17, Annexe D). Fond de la lightbox, défini par `base.css` comme alias de `--hf-color-overlay` — le rendu par défaut est inchangé, en clair comme en sombre — et lu par `SeriesLightbox` avec `--hf-color-overlay` pour repli : un site en `theme: 'none'` qui ne définit que l'overlay garde son fond. Surcharger `--hf-lightbox-bg` ne touche pas la pastille de lecture des cartes et des embeds, qui lisent toujours `--hf-color-overlay`. Documenté au README (*Jetons*, *Jetons par composant*).
- **`materializeSnapshot` : budget d'octets en vol** (#158, PERF-008). Option `maxInFlightBytes` (défaut 256 Mio) : `read` rend un fichier entier, donc le pic de mémoire était `concurrency` × le plus gros fichier. La taille de chaque entrée étant connue avant sa lecture, la suivante ne part que si le total en vol tient dans le budget ; un fichier plus gros que le budget est lu seul, jamais refusé. Sans effet sur des images de quelques Mo. La vraie lecture en flux reste une extension de contrat, en attente de la spec (`izo/hyperfocale-spec#60`).

### Modifié

- **`seriesLoader` refuse ce que la validation refuse** : une clé de fusion `<<`, une étiquette que le lecteur YAML 1.2 *core* ne connaît pas (`date: !!timestamp …`) et un bloc de frontmatter de plus de 256 Kio (la borne de `parseFrontmatter`, plus stricte que le Mio de §1.12) lèvent une erreur qui nomme le fichier, là où le parseur d'Astro les acceptait. Un site dont un fichier en porte un voit son build s'arrêter ; `hyperfocale validate` le dit avant (`frontmatter-invalid`). Une collection générée par `hyperfocale()` lit avec `glob()` et n'a pas cette garde : seul le parseur d'Astro y lit, et il développe `<<`.
- **`resolveSeriesMedia` : une référence qui sort du corpus est `reference-unsafe`**, non plus `cover-not-found` ou `attachment-not-found` (spec 2.17, §1.12 — un seul diagnostic, qui remplace les deux). Une remontée qui reste sous la racine du corpus (`../autre-serie/media/01.jpg`, avec `folder`) n'est plus signalée : le résolveur ne voit que le `media/` de la série, il ne la vérifie ni ne la rend, mais elle n'est pas fautive.
- **`parseFrontmatter` : la borne est l'arbre développé, non le nombre d'alias.** Le plafond de 20 alias (SEC-010) refusait un frontmatter licite qui en répète davantage ; il laisse la place aux bornes de §1.12, qui protègent de la même bombe. Le plafond de 256 Kio sur le bloc de frontmatter reste, plus strict que la borne de 1 Mio sur le fichier. `ManifestProblem` gagne `limits`. Un frontmatter illisible dans `seriesLoader` lève désormais une erreur qui nomme le fichier, au lieu de l'erreur brute du parseur.
- **`private` se lit en booléen strict dans la garde** (spec 2.17, §4.11). Aucun changement de comportement — la garde comparait déjà `=== true` —, mais la règle est maintenant écrite et testée dans ses cas limites : une série privée dans base dont le `private` de target vaut `"true"`, `yes`, `1`, une liste, `null`, ou dont la clé est `Private`, est exposée ; `True` et `TRUE` (booléens YAML core) la gardent privée ; une clé dupliquée rend l'index illisible, donc sans déclaration côté target.

### Corrigé

- **Une clé de valeur `null` vaut absente dans le schéma** (spec 2.17, §4.10 règle 7). `private:`, `draft:`, `type:`, `tags:`, `images:`… sans valeur étaient refusés au build alors que l'ingestion les accepte ; ils prennent maintenant leur valeur par défaut. `title: null` reste refusé : le titre est requis.
- **`FilesystemProvider.read` confine tout le chemin, pas seulement le fichier final** (spec 2.17, §4.0). `O_NOFOLLOW` ne protège que le dernier composant : un dossier listé puis remplacé par un lien était suivi, et `read` rendait les octets d'un fichier hors de la série. Chaque composant du chemin réel est maintenant vérifié (`UnsafePathError`), le nom sur disque restant celui du listing (NFC ou non).
- **`hyperfocale snapshot -o fichier --json` rend les diagnostics du listing** (`entry-symlink`…), dans un champ `diagnostics` du JSON de stdout, comme `validate --json`. Ils ne vont plus sur stderr dans ce mode. Sans `--json`, ou sans `-o` (stdout est alors le snapshot, qui n'a pas de champ pour eux), ils restent en texte sur stderr.
- **`resolveGuardPolicy(null)` lève une `TypeError` qui nomme la politique**, non plus « Cannot destructure property… ». Une clé **inconnue** reste ignorée, à dessein : les seuils appartiennent au consommateur (§4.11) et le défaut du seuil visé reste actif.
- **Le rendu refuse `//hôte`, `/\hôte` et `\\hôte`** (spec 2.17, §1.12 : « au rendu, refuser avant de produire un `href` ou un `src` »). `isSafeLinkUrl` (donc `safeHref` : liens des embeds, documents joints) admettait `//cdn.example/x`, qu'un navigateur lit comme un hôte ; `resolveManifestImage` et `resolvePoster` rendaient en `src` toute valeur commençant par `/`, `//hôte` compris, alors qu'`images.json` n'est pas validé par le schéma Zod. Un utilitaire `isNetworkPathReference` (`src/ingest/paths.ts`) juge la valeur comme un navigateur la lit — espaces et caractères de contrôle retirés, `\` lu en `/` — et sert les trois endroits. **Changement de comportement** : un site qui référençait `//cdn.example/x` doit écrire `https://cdn.example/x`. Un seul `/` initial reste un chemin du site.
- **Une longue suite d'espaces ne gèle plus la lecture d'une valeur d'URL.** `browserView` (`src/url-forms.ts`) retirait les espaces de tête et de queue par `/^ +| +$/g`, dont l'alternative ` +$` recule en temps quadratique : 200 000 espaces internes coûtaient 27 s dans `urlFieldProblem`, que le schéma Zod, `resolveSeriesMedia` et `validateSnapshot` appellent pour toute valeur non vide. Un balayage linéaire le remplace (moins de 200 ms, test chronométré), et les messages `cover-not-image` et `cover-not-found` ne recopient plus la valeur entière.
- **`seriesLoader` lit avec le lecteur de la validation et n'a plus de recherche de texte pour la date.** Deux défauts d'une même source. (1) Le loader retrouvait le jour écrit par une expression régulière sur la ligne `date:` : toute écriture valide qui ne s'y conformait pas (`"date":`, `'date':`, `date :`, une ancre, le style flux) gardait le jour UTC de l'instant converti, et l'expression, à quantificateur paresseux suivi d'une classe qui le recouvre, reculait en temps quadratique sur un horodatage à longue suite d'espaces entre la date et l'heure — valide pour Astro : 80 000 espaces coûtaient 8,8 s, un fichier de 1 Mio environ 23 minutes, sans erreur. (2) Il ne voyait pas la clé de fusion `<<` que le parseur d'Astro développe. `readFrontmatter` juge désormais le texte avec `parseFrontmatter` de `/ingest` — bornes de §1.12, clé dupliquée, clé de fusion — et lit la date dans ce résultat, où elle reste une chaîne : `writtenDate` s'applique au scalaire, non à une ligne. Le frontmatter qui va au schéma reste celui d'Astro. L'erreur nomme le fichier. Le loader dépend donc de `js-yaml`, déjà dépendance du paquet (le test de `dist/loader.js` l'admet, et lui seul).
- **Une clé de fusion YAML `<<` ne contourne plus la validation ni la garde** (spec 2.17, §1.12 — même classe de défaut que `yes`, que la spec refuse plutôt qu'elle n'interprète). Le parseur d'Astro lit le frontmatter avec `merge: true` : `<<: *g` y devient les clés de l'ancre `g`. La couche 4 lit en YAML 1.2 *core*, sans fusion, et voyait une clé `<<` inerte : un `private: true`, un `cover: ../../x.jpg`, un `iptc.gps` à quatre décimales ou un `type: section` introduits ainsi n'avaient aucun diagnostic, et la garde ne tenait pas la série pour privée, alors que le build les publiait. `parseFrontmatter` rend désormais `invalid` — « clé de fusion YAML 1.1 (`<<`) non supportée » — pour une clé `<<` à toute profondeur, entre guillemets comprise (une fois lue, elle ne se distingue plus de la clé nue) : `validateSnapshot` rend `frontmatter-invalid`, la garde lit l'index comme illisible (privé par prudence côté base, sans déclaration côté target) et `buildSeriesImagesManifest` ne bâtit aucun manifeste. Aucune fixture de la spec n'emploie `<<`.
- **Une amplification par alias de chaîne ne fait plus lever `validateSnapshot`.** Un alias vers un scalaire compte pour un nœud quelle que soit la taille de la chaîne, que la borne de 100 000 nœuds ne voyait donc pas : un frontmatter de 190 Kio (`s: &s <100 000 caractères>` puis `type: [*s, … ×30 000]`) était accepté, puis `String(type)` levait « Invalid string length » et `hyperfocale validate` s'arrêtait sans diagnostic, même avec `--json` ; `tags: [*s ×2 500]` produisait 250 Mo à la sérialisation. `measureStructure` somme maintenant le poids du texte développé — chaînes et clés, mémoïsé par objet comme le nombre de nœuds — et refuse au-delà de `MAX_EXPANDED_TEXT` (1 Mio de caractères, nouvel export de `/ingest`) : `frontmatter-invalid`. Borne propre au plugin, plus stricte que §1.12 qui le permet ; un fichier sans alias n'en est jamais touché. `BoundViolation` gagne `'weight'` et `BOUND_MESSAGES` son message. Les messages de `validateSnapshot` n'interpolent plus une valeur lue en entier : `type`, `date`, `cover` et les pièces jointes passent par `preview`/`truncate` (80 caractères, `…`, et seulement la nature d'une liste ou d'un mapping).
- **Un identifiant d'embed qui ne vérifie pas `^[A-Za-z0-9_-]{1,128}$` ne construit plus d'URL de lecture** (spec 2.17, §1.12 — même classe de défaut que celui de la 0.18.2). `<SeriesEmbeds>` n'encodait l'`id` qu'au moment de bâtir l'URL (`encodeURIComponent`) : un `../`, un espace, un saut de ligne final ou un identifiant de 10 000 caractères partait quand même dans l'`iframe` de l'hébergeur. Il se rabat désormais sur le lien, sans erreur, comme un `id` absent ; `getSeriesEmbeds` ne marque plus l'embed `playable`. Le contrôle précède toute construction d'URL et le composant le refait, car il accepte des embeds que l'appelant a construits lui-même (`playable: true` ne suffit pas). Aucun identifiant réel n'est touché — les six hébergeurs n'emploient que ces caractères — et le schéma continue d'accepter n'importe quelle chaîne : rejeter un `id` ferait échouer un build sur un contenu que la spec tient pour valide. `isEmbedId` n'est pas exporté publiquement.
- **Le jour d'une série est celui qui est écrit, non son jour UTC** (spec 2.17, §1.3, §1.6). `date: 2026-06-15T23:30:00-05:00` est le 15 juin, alors que `z.coerce.date()` en faisait un instant du 16 en UTC : une série pouvait passer devant une autre dans `getSeriesList`, `getSubSeries`, `querySeries` et les flux, et se dater de la veille ou du lendemain dans le sitemap. `baseSeriesSchema` (`date`) ramène désormais une date ISO 8601 valide au minuit UTC de son jour écrit ; un texte hors de cette forme garde la coercion de Zod, et un `Date` déjà construit est pris tel quel. `seriesLoader` rétablit le jour écrit d'un horodatage non guillemeté, que le parseur d'Astro avait converti en instant avant le schéma : il lit le fichier une seconde fois avec le lecteur de la validation, où la date reste une chaîne, et ne le fait que quand Astro a rendu un `Date` pour `date` — quelle que soit l'écriture de la clé (guillemets, espace avant `:`, ancre, style flux). **L'heure et le fuseau de `date` ne sont plus conservés** : §1.3 les ignore, et `pubDate` d'un flux RSS ou `date_published` d'un JSON Feed tombent à minuit UTC du jour écrit. **Limite** : avec `glob()`, un horodatage à fuseau non guillemeté arrive au schéma déjà converti en instant, et son jour reste le jour UTC ; le guillemeter suffit (voir le README, *Dates de frontmatter*).
- **Les flux se rangent au jour écrit, et `SeriesFilter` groupe par année UTC.** `renderFeed` triait par instant, ce qui départageait deux séries du même jour écrit par leur heure alors que §1.6 demande titre puis chemin ; il range au jour, et l'ordre de `getSeriesList` départage. `SeriesFilter` calculait l'année en heure locale de la machine de build (`getFullYear`) : une série du 1er janvier passait en décembre de l'année précédente à l'ouest de Greenwich.
- **`validateSnapshot` et le schéma lisent une date de la même façon** (`src/written-date.ts`) : une année de 0000 à 0099 (`0050-01-01`) n'est plus refusée comme `date-invalid` (`Date.UTC` la lisait en 1950).

## [0.26.0] — 2026-10-31 — médias résolus, flux et sitemap, dette P2

### Ajouté

- **Cache de hash du `FilesystemProvider`** (#158, PERF-007) : option `hashCache: true` (défaut `false`), qui réutilise l'empreinte d'un fichier d'un listing à l'autre quand `path`, `size` et `modifiedAt` sont tous identiques, comme le prévoit §4.4 (« Coût et cache », v2.17). Le snapshot est identique avec ou sans cache. `invalidateHashes(path?)` oublie les empreintes retenues, à appeler sur `entry-hash-mismatch`.
- **Dette P2, troisième tranche** (#158) :
  - `memoizeRead` (`@regrets/hyperfocale/ingest`) : une lecture mémorisée par chemin, que `validateSnapshot` et `guardChangeSet` partagent — chaque fichier index n'est lu qu'une fois (PERF-009). L'exemple d'orchestration du README l'emploie.
  - `npm run test:coverage` (`@vitest/coverage-v8`) : rapport de couverture des tests unitaires, sans seuil, publié en artefact par la CI (CODE-009). Un job e2e hebdomadaire (lundi), lançable à la main, rattrape une dérive d'Astro ou d'une dépendance.
- **Flux de syndication et sitemap, Annexe E** (#155) : option `feeds: true` (défaut `false`). RSS 2.0 `/{prefix}/feed.xml`, JSON Feed 1.1 `/{prefix}/feed.json`, un flux par autre langue sous `/{prefix}/<lang>/`, et `/sitemap.xml`. Exige `site` dans la configuration Astro. Les brouillons sont exclus. Constructeurs purs dans `src/feeds.ts`.
- **Lot P1-P4 de l'issue #136 (composants, médias résolus, thème)** :
  - `SeriesLightbox` en `<dialog>` natif, script client dans `components/lightbox-client.ts` : `loop`, `decorativeAlt`, légende depuis l'`alt`, précharge des voisins, événements `hf:lightbox-open` / `hf:lightbox-navigate`, API `window.hfLightbox` (`open`, `close`, `setImages`).
  - `SeriesGallery` : `columns`, `masonry`, `eagerCount`, `sizes`. Pagination déléguée à `SeriesPagination`.
  - `SeriesCard` : `variant` (`default` / `overlay` / `text`), `fields`, `maxTags`, `eager`, `sizes`, `decorativeCover`, `linkAttrs`. Badge « Série privée » pour `private: true`.
  - `SeriesList` : `cardProps` (options par série, point d'extension de la carte), `masonry`, `coverImages`, `imageProvider`.
  - `SeriesMasonry`, `SeriesEmbeds` (poster) acceptent des images résolues, avec `imageProvider`.
  - Nouveaux composants : `SeriesPagination` (pagination compacte, trous en « … ») et `SeriesLineup` (line-up des sous-séries, sorti de la route `series-detail`). Exportés depuis `@regrets/hyperfocale/components`.
  - `SeriesFilter` : recherche plein texte (casse et accents ignorés), facettes collection et visibilité, index distant `indexUrl` chargé à la première interaction, rendu depuis un `<template>`.
  - `seriesJsonLd(series, images?)` (helpers) : données structurées `ImageGallery` pour le layout.
  - `buildImagesManifest` : forme longue `{ url, width, height }` avec l'option `sizeFor` (ingestion).
  - Repli d'erreur des images réécrites par un `imageProvider` (`data-hf-fallback`, module `components/image-fallback`).
  - Table « Jetons par composant » dans le README, vérifiée par `tests/unit/tokens.test.ts`.
- **`ResolvedImage`** gagne `srcset` et `sizes` ; helpers `isResolvedImage`, `applyImageProvider`, `fallbackSrc` dans `@regrets/hyperfocale/media`.
- **Images résolues par l'appelant** (#136, P0) : `SeriesCard` accepte `coverImage` (`ResolvedImage`, sortie de `resolveSeriesMedia`) et `SeriesGallery` accepte des `ResolvedImage` dans `images` / `allImages`. Ces images sont rendues en `<img>` simple, sans `astro:assets` ni `import.meta.glob`. `ResolvedImage` gagne `srcset` et `sizes`.
- **Fournisseur d'image par instance** (#136, P0) : prop `imageProvider` sur `SeriesCard`, `SeriesList`, `SeriesGallery`, `SeriesMasonry` et `SeriesEmbeds` (poster), de type `ImageProvider` = `(image, { width, height? }) => ResolvedImage`. Il ne s'applique qu'aux images résolues ; un `ImageMetadata` d'Astro passe toujours par `astro:assets`. Helpers `isResolvedImage`, `applyImageProvider` et `fallbackSrc` dans `@regrets/hyperfocale/media`.
- **Repli d'erreur des images réécrites** (#136, P0) : une image dont l'URL réécrite échoue retombe, une fois, sur son URL d'origine (`data-hf-fallback`, module client `components/image-fallback`).
- `SeriesList` accepte `coverImages` (par `series.id`) et `SeriesMasonry` et `SeriesEmbeds` acceptent des images résolues. `SeriesLightbox` accepte le type, mais affiche toujours l'URL d'origine (pas de fournisseur avant P1).
- Option `legacyPaginationRedirects` (défaut `true`) : `false` n'injecte pas la route de redirection de l'ancienne pagination `/{chemin}/{n}/` (PERF-003).

### Modifié

- **Loader Content Layer** (#158, PERF-010) : sur un événement `change` d'un fichier index déjà connu, le watcher ne relit ni ne retraite que ce fichier. Un ajout, une suppression, un fichier inconnu, un identifiant devenu autre ou une rubrique écartée relancent la synchronisation complète.
- **`SeriesLightbox`** (#158, PERF-004) : le JSON sérialisé à chaque page de galerie ne porte plus que `src` et `alt` — le script client n'emploie ni `width` ni `height`.
- **`SeriesFilter`** : les filtres par défaut incluent désormais la recherche (`['search', 'tags', 'date', 'location']`). Passer `filters` explicitement retrouve l'ancien rendu.
- **`SeriesLightbox`** : le balisage est une `<dialog>` (`div#hf-lightbox` avant). La classe `hf-lightbox--open` disparaît : l'ouverture se lit sur l'attribut `open`.
- **Routes** `series-detail` et `series-page` : libellés et formats suivent `lang` de la série (français par défaut), au lieu d'un français figé.

### Corrigé

- **Parseur XML du `WebDAVProvider` : temps de calcul borné** (#158, PERF-012). Le tokenizer à expression régulière repartait de zéro à chaque commentaire, instruction, section CDATA ou balise non fermés : une réponse hostile de 8 Ko demandait 15 s, 20 Ko plus d'une minute, et `maxListingBytes` ne borne que la taille, pas ce temps. Un serveur WebDAV malveillant pouvait donc bloquer l'ingestion. Le parseur lit désormais la réponse en un seul passage ; une construction jamais fermée arrête la lecture, et une imbrication de plus de 256 niveaux est refusée. Une réponse de 31 Mio, le plafond par défaut, se lit en 0,3 s. Les listings réels se lisent à l'identique.
- Routes injectées : « Toutes les séries », « Page {n} » et « Dans cette série » ne sont plus écrits en dur en français.
- **Fichiers système de `media/`** (#155). `Thumbs.db`, `desktop.ini` et `Icon\r` (§4.2) sont exclus du glob des documents joints — ils étaient proposés au téléchargement et copiés dans le build ; un `Icon\r` dans `media/` faisait même échouer `astro build` (nom de module invalide).
- **`embeds[].url` et `files[].url` refusent `javascript:`, `data:` et tout schéma autre que `http(s)`** (#152, SEC-003) : schéma Zod, helpers (entrées de `images.json` hors Zod) et `href` des composants.
- **`hyperfocale init` ne corrompt plus un `content.config.ts` existant** (#153, SEC-004) : fusion limitée à un objet `collections` sans imbrication, sauvegarde `content.config.ts.bak`, sinon lignes à ajouter affichées ; idempotence insensible à l'espacement et aux commentaires.
- **Dette P2 de l'audit du 2026-10-29** (#158, en partie) :
  - `hyperfocale init --collection <nom>` (CODE-006) ; `pageSize` entier et `collectionName` restreint à `[A-Za-z0-9_-]` (CODE-005) ; chemin du thème injecté en chaîne JSON (CODE-013).
  - `querySeries({ sort: 'title' })` et `getSections()` suivent l'ordre canonique NFC (§1.6) ; `sort: 'random'` est un vrai mélange de Fisher-Yates, avec `seed` optionnelle (CODE-007). **`sort: 'title'` ne suit plus la collation de la locale** : « B » passe avant « a ».
  - `scriptJson` est exporté par `@regrets/hyperfocale/components`, pour les layouts de site (SEC-006) ; README : section « Layout du site ».
  - `WebDAVProvider` : `https://` exigé hors boucle locale, délai et plafonds de taille par défaut, entité XML hors Unicode sans exception (SEC-007). `DropboxProvider` : chemins contrôlés comme ceux des autres providers (SEC-008). `FilesystemProvider.read` : `O_NOFOLLOW`, ou reconfinement avec `followSymlinks` (SEC-009). Frontmatter plafonné à 256 Kio et 20 alias YAML (SEC-010).
  - `@types/js-yaml` retiré (CODE-010) ; un test lit le barrel construit `dist/components/index.js` (CODE-008) ; `CLAUDE.md` corrigé (CODE-004).

### Performance

- `getSubSeries` : table des enfants construite une fois par collection (PERF-002). `guardChangeSet` lit les index de base en parallèle (PERF-009). Rafraîchissement du jeton Dropbox partagé entre requêtes simultanées (PERF-011). Le loader lit les fichiers index en parallèle (PERF-010). README : ce que les globs lisent et copient, brouillons compris (PERF-006).
- **`getSeriesImages`, `getSeriesAttachments` et la lecture d'`images.json` ne balaient plus tout le glob** (#151, PERF-001) : index `<collection>/<dirSlug>` construit une fois. 600 séries × 6 images : `astro build` 34,5 s → 18,0 s.

## [0.25.1] — 2026-10-27 — composants du barrel, types du module virtuel

### Corrigé

- **`@regrets/hyperfocale/components` exporte enfin les composants** (#148). Le barrel ne réexportait que les libellés : `import { SeriesList } from '@regrets/hyperfocale/components'`, la forme que montre le README, échouait au build (`MISSING_EXPORT`). Les neuf `.astro` y sont réexportés, en imports relatifs laissés externes par tsup. Les imports par chemin (`…/components/SeriesList.astro`) restent valables.
- **Déclaration de type de `virtual:hyperfocale/collection`** (#149). Le module virtuel n'en avait pas : `astro check` échouait sur `content.config.ts` (ts2307). L'intégration l'injecte désormais au hook `astro:config:done` (`injectTypes`) ; `entry.data` est typé par `seriesSchema`. Limite : `date` y reste requise même avec `dateRequired: false`.

## [0.25.0] — 2026-10-25 — alignement sur la spec 2.15, retrait du preset `project`

### Retiré

- **Preset `project`** (collection `work`, `/suivi`, `dateRequired: true`). Le profil Projet (G.12) est passé dans Hyperfocus à la spec 2.14 ; le plugin ne prend pas Hyperfocus en charge, et le schéma refuse déjà `type: project`. **Changement cassant pour un site qui écrit `preset: 'project'`** : l'intégration lève l'erreur « preset inconnu » listant les valeurs acceptées. Sortie : rester en 0.24.x, ou déclarer la collection soi-même (`collectionName: 'work'`, `prefix: '/suivi'`). Le bloc `project:` du schéma et `PROJECT_STATUSES` restent (rien ne les rend).

### Alignement sur la spec 2.15

La spec Hyperfocale a précisé en 2.13 et 2.15 trois règles de la couche 1 que le plugin n'appliquait pas ([hyperfocale-spec#38](https://github.com/izo/hyperfocale-spec/pull/38), [#43](https://github.com/izo/hyperfocale-spec/pull/43) ; ticket #143). Relevées sur `main` à la 0.24.0.

### Modifié

- **Pagination sous `page/`** (spec §1.6, 2.13) — la page *n* d'une galerie est servie à `/{prefix}/{chemin}/page/{n}/` (`n` ≥ 2) et non plus à `/{prefix}/{chemin}/{n}/`, qui se confondait avec une sous-série dont le slug est un nombre : la page 2 de la galerie d'un conteneur et sa sous-série `2` produisaient la même URL. `SeriesGallery` construit ses liens sur la nouvelle forme. **Changement visible des URLs** de toute galerie de plus d'une page.
- **Tri des séries** (spec §1.6, 2.15) — `getSeriesList()`, `getSubSeries()` et `querySeries()` (tri par date) comparent la **date calendaire** seule (l'heure éventuelle est ignorée), départagent à égalité par titre puis par chemin, et placent les séries sans date après les datées. Avant : `getTime()` complet, sans départage.
- **Ordre des fichiers** (spec §1.6, 2.13) — images et documents joints du scan de `media/` se trient dans l'ordre canonique de §4.1 (points de code du nom en NFC, casse comprise), comme le faisait déjà `resolveSeriesMedia`, et non plus par `localeCompare` : `10.jpg` précède `9.jpg`, `B.jpg` précède `a.jpg`.
- **Sous-séries** (spec §1.8, 2.15) — `getSubSeries()` retient les séries dont le plus proche ancêtre qui est une série est le conteneur : un dossier de rangement intercalé (`conteneur/lots/sous-serie/`) ne l'écarte plus, et une page de section intercalée est transparente. Avant : seules les entrées situées exactement un segment plus bas.

### Ajouté

- **Redirection de l'ancienne pagination** — `/{prefix}/{chemin}/{n}/` redirige (`meta refresh` + `canonical`) vers `/page/{n}/`, sauf si une série occupe ce chemin.
- `src/order.ts` — `compareNFC`, `calendarDay`, `compareSeriesOrder`, purs.
- Fixtures du site de démonstration : `galerie-paginee-2024` (deux pages) et `collision-pagination-2024` (une galerie à deux pages et une sous-série `2`).

### Limite connue

- `calendarDay()` lit la `Date` déjà coercée par le schéma : pour une date écrite **avec** heure et fuseau, le jour UTC peut différer du jour écrit. Sans effet sur les dates sans heure.

### Tests

- `tests/unit/order.test.ts` ; `tests/unit/lineup.test.ts` (rangement et section intercalés) ; `tests/components/render.test.ts` (liens de pagination) ; `tests/e2e/routes.test.ts` (page 2, redirection, collision).

## [0.24.0] — 2026-10-25

Le galop d'essai de `SeriesAttachments` 0.23.0 sur `mathieu-drouet.com` (izo/mdr-monorepo#329) a relevé six écarts entre le composant et le bouton « ↓ ZIP » qu'il remplaçait — badge mono de 48 × 20 px à droite du titre d'une série : pas de rendu compact, pas de moyen de retirer le titre, attributs de suivi posés sur la section et non sur le lien, format du fichier caché aux lecteurs d'écran, `<style>` scopé livré même quand rien ne s'affiche et qui battait les utilitaires Tailwind du site, pas de jeton de police mono ni de taille, et un attribut `data-astro-cid-…="true"` parasite sur le titre (#136). Tout est corrigé dans le plugin, de façon générique ; le rendu par défaut (`variant="list"`) est inchangé à la classe près. Le badge du site se reproduit au pixel près (48,1 × 20 px mesurés dans Chrome, contre 48,1 × 20 px pour l'original).

### Ajouté

- **`SeriesAttachments` — `variant: 'list' | 'inline'`** (défaut `list`, le rendu actuel). `inline` rend des badges compacts à poser à côté d'un titre : racine `<span class="hf-attachments hf-attachments--inline">`, un `<a class="hf-attachments__badge" download>` par document, texte visible = le format (`ZIP`), flèche en `::before` (jeton `--hf-attachments-badge-icon`). Ni titre, ni liste, ni lecteur : une vidéo ou un son y devient un badge (`MP4`). Un document sans extension montre son titre.
- **`heading={false}`** — aucun titre ; la section reste nommée par le libellé `attachments.heading` (`aria-label`). `heading=""` se comporte de même (voir *Corrigé*).
- **Attributs par document** — `attachment.attrs` (type `SeriesAttachmentItem` = `Attachment & { attrs? }`) et prop `linkAttrs` (objet, ou fonction `(attachment, index) => attrs`) posés sur **le lien** du document ; `attrs` l'emporte sur `linkAttrs`, clé par clé. Seuls `class` (ajoutée à `hf-attachments__link`/`__badge`), `data-*` et `aria-*` passent — `on*`, `href`, `style`, `download` et le reste sont écartés, comme sur la racine. Les attributs d'instance (`class`, `data-*`, `aria-*` du composant) restent sur la racine. Types exportés par `/components` : `SeriesAttachmentItem`, `AttachmentLinkAttrs`.
- **Nom accessible des liens** — format et taille entrent dans l'`aria-label` du lien : « Série complète — ZIP, 2,4 Mo » (`fr`), « Full series — ZIP, 2.4 MB » (`en`). Deux libellés, en `fr` et en `en` : `attachments.linkLabel` (`{title} — {details}`) et `attachments.linkDetails` (`{format}, {size}`, quand les deux sont connus ; sinon `{details}` vaut l'un des deux). Sans format ni taille, pas d'`aria-label` : le texte du lien suffit. Le badge de format reste `aria-hidden`. La description, qu'un `aria-label` masquerait, est reliée par `aria-describedby` (identifiant stable dérivé du document). Dictionnaires : 36 clés.
- **Option d'intégration `componentStyles: 'inline' | 'none'`** (défaut `inline`, validée) et prop **`unstyled`** — voir *Modifié → Styles*. Exposée aux composants par `import.meta.env.HYPERFOCALE_COMPONENT_STYLES`.
- **Feuille importable `@regrets/hyperfocale/styles/attachments.css`** (`dist/theme/attachments.css`), à importer dans une cascade layer : `@import "@regrets/hyperfocale/styles/attachments.css" layer(components);` après `@import "tailwindcss"`. `package.json` : `sideEffects: ["**/*.css"]` (au lieu de `false`) pour qu'un `import` de la feuille depuis un module ne soit pas élagué.
- **Jetons de typographie** — `--hf-font-mono` (générique) ; pour les documents joints, `--hf-attachments-font-size-heading` (1.1rem), `-title` (0.95rem), `-meta` (0.85rem), `-size` (0.8rem), `-kind` (0.7rem), `-badge` (0.75rem), et pour les badges `--hf-attachments-badge-font` (`var(--hf-font-mono)`), `--hf-attachments-badge-padding` (`0.25rem 0.5rem`), `--hf-attachments-badge-icon` (`"\2193"`). Valeurs par défaut = valeurs codées en dur jusqu'ici ; chaque longueur et police garde un repli dans la feuille (un site en `theme: 'none'` n'a rien à déclarer). 46 jetons documentés.

### Modifié

- **Styles de `SeriesAttachments`** : plus de `<style>` scopé par Astro. La feuille (le même CSS, déplacé dans `src/theme/attachments.css`) est émise dans un `<style data-hf-styles="attachments">` placé juste avant le composant, compactée (sans commentaires), **une seule fois par page** (clé : `Astro.request`) et **seulement si le composant rend quelque chose** — une page sans document joint n'en reçoit plus un octet, et le CSS n'entre plus dans les feuilles groupées d'Astro (`_astro/*.css`). Avec `componentStyles: 'none'` ou `unstyled`, rien n'est émis.
- **Spécificité** : sélecteurs d'une classe (0,1,0 ; 0,2,0 avec `:hover`/`:focus-visible`), contre 0,2,0 / 0,3,0 avec l'attribut `data-astro-cid` jusqu'ici. La feuille n'est pas mise en couche et n'emploie pas `:where()` : mesuré dans Chrome, hors couche et à spécificité nulle elle perdait contre les règles d'élément d'un site (`h2 { margin: 0 }`, `ul { list-style: disc }`), ce qui aurait changé le rendu par défaut ; c'est au site de la mettre en couche, à l'import (README, *Thème → Feuilles des composants et cascade layers*, avec les mesures sur Tailwind 4.3).
- Balisage de la variante `list` : `class="hf-attachments__media"` sur `<video>`/`<audio>` et `class="hf-attachments__caption"` sur `<figcaption>` (les sélecteurs descendants `… video`, `… figcaption` deviennent des classes) ; `<span class="hf-attachments__kind">` n'est plus émis vide quand le document n'a pas d'extension.
- Format affiché : l'extension doit ressembler à une extension (1 à 8 caractères alphanumériques, au moins une lettre), `#fragment` et `?query` retirés ; pour une `data:` URL (petit fichier inliné par Vite), le format vient de l'extension du titre — le devis du site de démo affichait un badge vide, il affiche `PDF`.
- `SeriesFilter` : le script client vit dans `src/components/filter-client.ts` (`dist/components/filter-client.js`, hors `exports`), importé par le `<script>` du composant — même logique, désormais testée.

### Corrigé

- `heading=""` rendait un titre vide (`<h2></h2>`) et une section à `aria-label=""` ; il ne rend plus de titre et la section garde son nom.
- Le titre de `SeriesAttachments` portait `data-astro-cid-…="true"` : le titre est une balise dynamique (`<Heading>` = `h2`…`h6`), qu'Astro compile en appel de composant — il lui passe alors la portée du `<style>` scopé en prop booléenne, qu'un élément HTML sérialise `="true"`. Sans style scopé, plus aucun attribut `data-astro-cid` dans le composant. `SeriesEmbeds` et `SeriesCard` ont le même titre dynamique et gardent l'attribut (inoffensif : le sélecteur scopé ne teste que sa présence).

### Tests

- `tests/components/render.test.ts` — variante `inline`, `heading={false}`/`""`, nom accessible (`fr`/`en`, format seul, taille seule, ni l'un ni l'autre, surcharge des libellés, `data:` URL), `aria-describedby`, attributs par document et `linkAttrs` (objet, fonction, priorité, filtrage de `on*`/`href`/`style`/`download`), absence de `data-astro-cid`, feuille émise une fois, compactée, avant le composant, jamais sans document ni avec `unstyled` ; deux instances sur une page (fixture `tests/components/fixtures/TwoAttachments.astro`) → une seule feuille.
- `tests/components/labels-sentinel.test.ts` — **garde contre les libellés en dur** (W3 de la revue de #139) : les 9 composants (12 cas : variantes, listes et cartes vides) rendus avec un dictionnaire sentinelle ; tout texte lisible (nœuds texte, `aria-label`, `alt`, `title`, `placeholder`, `data-hf-label-*`) doit être une sentinelle, une donnée des props ou de la ponctuation. Validé par mutation (un « Effacer » en dur dans `SeriesFilter`, un « Rien ici » dans `SeriesMap` font échouer les deux cas).
- `tests/components/filter-client.test.ts` — **script client de `SeriesFilter` exécuté en happy-dom** (W4) sur le HTML du composant : tag, intersection de tags, année, lieu (casse, espaces), aucune correspondance, compteur au pluriel `fr`/`en`, réinitialisation, événement `hf:filter-change`, balisage incomplet. Validé par mutation (`every` → `some`). Nouvelle dépendance de développement : `happy-dom` ^20.14.6 ; `vitest.components.config.ts` passe `css: true` (sans quoi Vitest remplace le `?raw` d'une feuille par une chaîne vide).
- `tests/unit/tokens.test.ts` — les feuilles de `src/theme/` (hors `base.css`) suivent les règles des `<style>` de composants (aucune couleur en dur, chaque `--hf-*` défini) ; jetons de typographie définis ; chaque longueur/police lue par `attachments.css` a un repli ; `SeriesAttachments.astro` sans `<style>` statique.
- `tests/unit/exports.test.ts` — `./styles/<feuille>.css` exporté pour chaque feuille de composant, présent dans `dist/`, `sideEffects` des `.css`.
- `tests/unit/consumer-options.test.ts` — `componentStyles` validé et transmis (`HYPERFOCALE_COMPONENT_STYLES`).
- `tests/e2e/routes.test.ts` — page de démo sans document : aucune règle `.hf-attachments…` ni dans le HTML ni dans `_astro/*.css` ; page avec devis : une feuille, `aria-label` « … — PDF », titre sans `data-astro-cid`.

### Rétro-compatibilité

Aucune prop, option, clé de libellé ni jeton retiré ou renommé ; toutes les additions sont optionnelles. Sans les nouvelles props, `SeriesAttachments` rend la même liste, aux différences suivantes près — toutes, y compris celles qu'un sélecteur de site pourrait voir :

1. **Livraison du CSS** : la feuille du composant n'est plus dans les feuilles d'Astro (`<link>`/`<style>` du `<head>`, `_astro/*.css`) mais dans un `<style data-hf-styles="attachments">` du `<body>`, juste avant la première instance qui rend quelque chose. Une page sans document n'a plus ce CSS. Une CSP sans `'unsafe-inline'` en `style-src` le bloque — comme elle bloquait déjà les styles inlinés par Astro (`build.inlineStylesheets: 'auto'`, défaut).
2. **Spécificité** des règles du composant : 0,1,0 au lieu de 0,2,0 (0,2,0 au lieu de 0,3,0 avec un état). Une règle d'élément du site (`a`, `h2`, `ul`, 0,0,1) ne l'emporte toujours pas, une classe seule (0,1,0) non plus tant qu'elle précède le `<style>` du composant (cas d'une feuille du `<head>`) ; mais une règle **descendante** du site qui atteint les éléments du composant — `.prose a { color: … }` (0,1,1), `.band h2` — l'emporte désormais, là où l'ancien attribut de portée la battait. Cas vérifié absent sur `hyperfocale.app` (ses règles descendantes visent `.prose`, `.hdr`, `.ftr`, pas la bande des documents). Une règle du site qui ciblait `[data-astro-cid-…]` ne trouve plus l'attribut.
3. Plus aucun attribut `data-astro-cid-*` dans le HTML du composant (titre, section, liste, liens, spans).
4. `<video>`/`<audio>` portent `class="hf-attachments__media"`, `<figcaption>` `class="hf-attachments__caption"`.
5. `<span class="hf-attachments__kind">` absent (au lieu de vide) pour un document sans extension reconnaissable ; une « extension » de plus de 8 caractères, sans lettre ou non alphanumérique n'est plus affichée (`.torrent` reste `TORRENT`).
6. Le titre de repli (document sans `title`) est le nom de fichier sans `?query` ni `#fragment`.
7. Un lien de document dont le format ou la taille est connu porte un `aria-label` (« titre — FORMAT, taille ») : un lecteur d'écran l'annonce au lieu du texte du lien, et un test d'accessibilité qui cherchait le lien par son texte (`getByRole('link', { name: 'devis.pdf' })` exact) doit chercher le nouveau nom. Avec une description : `aria-describedby` et un `id="hf-attachment-desc-…"` sur la description.
8. Pour une `data:` URL, le badge de format affiche l'extension du titre (`PDF`) au lieu de rien.
9. `heading=""` : plus de titre vide ni d'`aria-label=""` (la section prend le libellé `attachments.heading`).
10. Deux clés de libellé ajoutées (`attachments.linkLabel`, `attachments.linkDetails`) : un objet `labels` typé `HyperfocaleLabels` **complet** (et non `Partial<>`) écrit par un site doit les ajouter.
11. Dix jetons ajoutés à `base.css` (sur `:root`), et donc à la feuille injectée par `theme` ≠ `'none'` sur toutes les pages (≈ 460 octets).
12. `package.json` : `sideEffects` passe de `false` à `["**/*.css"]` — sans effet sur le JS.
13. `SeriesFilter` : le `<script>` importe `./filter-client.js` au lieu de contenir le code ; le bundle client produit par Astro est équivalent.

`laurenceguenoun.com` (couche data seule, `injectRoutes: false`, aucun composant rendu) n'est pas concerné. `hyperfocale.app` (0.19.0, `SeriesAttachments` en liste, CSS sans couches) garde son rendu : ses règles d'élément (`h2 { margin: 0 }`, `a { color: inherit }`, `:focus-visible { … }`) perdent toujours contre la feuille du composant.

---

## [0.23.0] — 2026-10-24

Les composants ne servaient qu'un site francophone au thème du plugin : libellés et dates en français en dur, couleurs en dur en repli de chaque jeton, aucune option par instance. `mathieu-drouet.com` — anglais par défaut, cinq langues, dark mode par classe `.dark`, jetons propres — ne pouvait en rendre aucun (#136, lot P0, partie i18n + jetons + options par instance ; galop d'essai : le bouton de téléchargement ZIP avec `SeriesAttachments`). Tout est **additif** : sans `locale`, les composants rendent les mêmes libellés français qu'en 0.22.0.

### Ajouté

- **i18n des 9 composants** — props `locale` (BCP 47, défaut `fr`) et `labels` (`Partial<HyperfocaleLabels>`). Dictionnaires `fr` et `en` complets, exportés et gelés (`HF_LABELS`), 34 clés stables et documentées (README, *Libellés*). Résolution : `labels` → langue de la locale (`en-GB` → `en`) → `en` → `fr`. Dates par `Intl.DateTimeFormat(locale)` (lues en UTC), pluriels par `Intl.PluralRules` (formes CLDR, y compris côté client dans `SeriesFilter`), tailles de fichier par `Intl.NumberFormat` avec unités o/Ko/Mo/Go ↔ B/KB/MB/GB selon la langue.
- **Sous-chemin `@regrets/hyperfocale/i18n`** (pur : ni `node:*`, ni astro, ni zod) — `HF_LABELS`, `HF_DEFAULT_LOCALE`, `resolveLabels`, `formatLabel`, `pluralLabel`, `formatDate`, `formatFileSize` ; types `HyperfocaleLabels`, `HyperfocaleLabelKey`, `HfPluralForms`, `HeadingLevel`. Mêmes exports depuis `/components`, avec le type `HyperfocaleInstanceProps`.
- **Options par instance** — `class` et attributs `data-*`/`aria-*` reportés sur l'élément racine des 9 composants (un `aria-label` passé remplace celui du composant) ; `headingLevel` (`1`–`6`, défaut `2`) sur `SeriesAttachments`, `SeriesEmbeds`, `SeriesCard`, et sur `SeriesList` qui le transmet à ses cartes. `heading` reste prioritaire sur le libellé.
- **Jetons** `--hf-color-on-accent`, `--hf-color-scrim`, `--hf-card-shadow-hover`, `--hf-embeds-gap`, `--hf-embeds-item-gap`, `--hf-embeds-radius` (les trois derniers étaient lus sans être définis). Liste complète des 36 jetons au README (*Thème → Jetons*), avec le mappage d'un site en `theme: 'none'`.

### Modifié

- **Plus aucune couleur en dur dans les composants** : les replis hex/`rgba()` de chaque `var(--hf-…)` sont retirés, et les quatre couleurs littérales (`#fff`, ombres, voile) passent par un jeton. Un site au thème du plugin (`auto`/`light`/`dark`) ne voit aucune différence ; un site en `theme: 'none'` qui affiche un composant sans mapper les jetons de couleur le voit désormais hériter de ses couleurs au lieu des gris du plugin — c'est l'objet du changement, mais la lightbox, sans `--hf-color-overlay`, a alors un fond transparent.
- Dates des routes injectées : `formatDate(date, 'fr')`, lue en UTC — la date affichée ne dépend plus du fuseau de la machine de build.
- Tailles de fichier en français : virgule décimale (`2,4 Mo`, auparavant `2.4 Mo`).

### Corrigé

- **`SeriesFilter` inerte** (#138) : le JSON du script client était écrit `{JSON.stringify(items)}` dans un `<script>`, où Astro n'évalue pas `{}` ; `JSON.parse` levait et aucun filtre ne s'appliquait. Injecté désormais par `set:html`, `<` échappé en `\u003c` comme dans `SeriesLightbox` (un titre contenant `</script>` ne ferme plus la balise).

### Tests

- `tests/components/render.test.ts` — **rendu des 9 composants** par l'API container d'Astro (`vitest.components.config.ts`, lancé par `npm run test:unit`) : rendu sans erreur en `fr` et en `en`, `class`/`data-*`/`aria-*` sur la racine et rien d'autre, `headingLevel`, libellés, dates (`fr`, `en`, `ja`), tailles, pluriels de `SeriesMap`, gabarits client de `SeriesLightbox`, et pour `SeriesFilter` un JSON présent, parseable et échappé.
- `tests/unit/i18n.test.ts` — dictionnaires (mêmes clés, mêmes paramètres), résolution, pluriels CLDR, dates UTC, tailles par langue, outils des composants.
- `tests/unit/tokens.test.ts` — aucune couleur littérale dans les styles des composants, chaque `--hf-*` lu est défini par `base.css`, chaque jeton de `base.css` est documenté au README.
- `tests/unit/ingest/exports.test.ts` — `./i18n` exporté, sans dépendance externe en source comme dans `dist/`.

### Rétro-compatibilité

Aucun changement d'API cassant : toutes les props ajoutées sont optionnelles, la locale par défaut reste `fr`. Différences visibles, toutes voulues :

- virgule décimale des tailles en français (`2,4 Mo`) ;
- unité **Go / GB** au-delà de 1 024 Mio (tout s'affichait en Mo) ;
- dates lues en **UTC** dans les routes **et** dans `SeriesCard` : la date ne dépend plus du fuseau de la machine de build ;
- en `theme: 'none'` seulement, couleurs héritées du site là où les composants retombaient sur les gris du plugin ;
- la lightbox porte des attributs `data-hf-label-*` (libellés transmis au script client) ;
- `SeriesEmbeds` n'a plus de titre d'iframe de repli « Lecteur vidéo » : le titre vient toujours de `embeds.play` (attribut `data-hf-embed-title`, posé sur chaque façade).

---

## [0.22.0] — 2026-10-24

`seriesLoader` (`/loader`, 0.21.0) ne pouvait pas porter les archives de `mathieu-drouet.com` : le contrat du site exige `series_id` et `description`, que 53 et 23 séries n'ont pas encore, quelques tags sont des années (`- 2004`, un entier en YAML), et ses rubriques (`type: section`, §1.10) ne doivent pas entrer dans la collection des séries. Le site appliquait ses replis dans son propre loader ; il ne le pouvait plus avec `seriesLoader`, qui valide aussitôt (#135). Deux options **additives** ; rien ne change sans elles.

### Ajouté

- **`prepare`** — option de `seriesLoader` : une fonction `(frontmatter, ctx) => Record<string, unknown>` (ou `Promise`), ou une liste appliquée dans l'ordre, appelée **avant** `parseData`. `ctx` porte `id`, `path` (dossier relatif à `base`), `slug` (dernier segment, §1.2), `file` (fichier index lu), `filePath` (relatif au projet), `locale` (celle du fichier lu, `undefined` pour `index.md`), `collectionLocale` et `warn(message)`. Les signalements de même message sont regroupés en un avertissement par chargement, avec le nombre d'entrées et leurs identifiants (dix au plus, puis `… (+n)`), émis même si une entrée échoue ensuite. Une préparation qui lève, ou qui ne rend pas un objet, fait échouer l'entrée comme une entrée invalide, sur un message qui nomme le fichier (`cause` conservée). Le cache porte aussi sur le frontmatter préparé : modifier un repli revalide l'entrée.
- **`fallbackField(field, value, { warn? })`** — préparation : `field` absent (`undefined`, `null`, chaîne vide) reçoit `value`, ou `value(frontmatter, ctx)` ; signalé.
- **`stringifyTags({ field?, warn? })`** — préparation : nombres et booléens d'une liste de tags convertis en chaînes ; signalé.
- **`sections: 'include' | 'exclude'`** — option de `seriesLoader`. `exclude` écarte les `index.md` en `type: section` avant `generateId`, `prepare` et `parseData` ; le discriminant est le seul `type` écrit (§1.10), une série sans `date` reste une série invalide. Défaut `include` : le comportement de la 0.21.0.
- Types exportés : `SeriesPrepare`, `SeriesPrepareContext`, `PrepareWarnOptions`.

### Tests

- `tests/unit/loader.test.ts` — contexte de `prepare` (locale, repli de locale, `generateId`, racine) ; `prepare` **avant** la validation : sur `invalid-title-missing`, que le schéma refuse, un repli rend les deux entrées valides, chaque appel à `prepare` précède le `parseData` de la même entrée (ordre d'invocation) et `parseData` reçoit l'objet préparé ; liste ordonnée, asynchrone, exception et retour non objet ; avertissements groupés ; cache.
- Rejeu des 27 corpus de la spec : `sections: 'exclude'` retire exactement les `index.md` dont le frontmatter, lu en YAML 1.2 core, porte `type: section` — et `prepare` ne les voit jamais ; avec les replis de `mathieu-drouet.com`, un schéma qui exige `series_id` et `description` passe sur tout corpus que `baseSeriesSchema` accepte, `series_id` valant le slug.

### Rétro-compatibilité

Aucun changement cassant : sans `prepare` ni `sections`, `seriesLoader` lit, identifie, valide et met en cache exactement comme en 0.21.0 (même condensé).

---

## [0.21.0] — 2026-10-24 — spec 2.12-draft

Un corpus Hyperfocale se lit désormais hors de `src/content/`. Les helpers trouvent `media/` et `images.json` par `import.meta.glob`, donc sous `src/content/` seulement et dans le runtime Astro seulement : `mathieu-drouet.com`, qui sert son corpus depuis `public/content` et ses médias depuis R2, avait dû réimplémenter loader, résolution des images et listes d'extensions, et s'était écarté de la spec en chemin (#130). Deux sous-chemins **additifs** ; rien ne change pour un site qui ne les importe pas.

La spec 2.12-draft (izo/hyperfocale-spec#35, §1.5.1) fixe la place de l'**ordre éditorial** d'une galerie dans une source distante : `images:` du frontmatter, avec des entrées relatives à `index.md`, jamais un `images.json` — l'ingestion le classe `derived` et le régénère, si bien que l'ordre posé par l'auteur était perdu sans diagnostic (constaté sur Hyperfocale CMS → Dropbox → `mathieu-drouet.com`, izo/hyperfocale-spec#33).

### Ajouté

- **`@regrets/hyperfocale/media`** — `resolveSeriesMedia({ frontmatter, manifest?, mediaFiles?, url? })`, résolveur **pur** : il ne lit rien, on lui passe le frontmatter, le texte d'`images.json` et la liste de `media/`. Il rend la galerie, la couverture et les documents joints selon la spec :
  - priorité `images:` > `images.json` > scan de `media/` (§1.5.1) ; l'ordre des deux listes écrites fait foi, formes courte et longue, trois formes d'URL, entrées relatives de `images:` résolues comme celles du manifeste (§1.5.1, v2.12) ;
  - scan de `media/` sans récursion (§1.6, §1.8), dans l'ordre canonique (octets UTF-8, celui de `buildImagesManifest`), sans les vignettes d'embeds (§1.11) ni les originaux (§1.9) ;
  - couverture : `cover`, sinon la première image — première entrée du manifeste quand il y en a un (§1.6, §1.5.1) ; un `cover` vers une sous-série (§1.8) est rendu sans vérification ;
  - documents joints : `files:` > clé `files` du manifeste > `media/`, enrichis par `attachments:` (§1.9) ;
  - jamais d'exception : une anomalie devient un diagnostic aux codes et sévérités de §4.10 (`images-conflict`, `images-json-invalid`, `media-nested`, `cover-not-found`, `cover-not-image`, `attachment-not-found`).

  Ni `node:*`, ni `astro`, ni `zod` : il s'importe dans un script Node comme dans un Worker. Le sous-chemin expose aussi les primitives qu'un site recopiait — `IMAGE_EXTENSIONS`, `ORIGINAL_EXTENSIONS`, `isImagePath`, `isOriginal`, `classifyAttachment`, `parseImageManifest`.

- **`@regrets/hyperfocale/loader`** — `seriesLoader({ base, locale?, fallback?, render?, exclude?, generateId? })`, loader Content Layer d'un corpus rangé dans un dossier quelconque : découverte récursive (§1.2 : tout dossier porteur d'un fichier index, `media/` jamais parcouru), repli de locale par fichiers frères (`index.<locale>.md`, sinon `index.md` — Annexe F, stratégie 2), **tout** le frontmatter passé à `parseData` (passthrough §1.3, une entrée invalide fait échouer le build), body rendu pour `render(entry)`, rechargement en développement. Le frontmatter est lu par `parseFrontmatter` d'`astro/markdown`, le parseur de `glob()`. Avec `readSeriesMedia(dir)`, qui lit `images.json` et la liste de `media/` d'une série, prête pour `resolveSeriesMedia`.

- **`IMAGE_EXTENSIONS`** exporté par `/ingest` (la liste que `isImagePath` employait en privé).

- **`buildSeriesImagesManifest(snapshot, dir, { read, urlFor? })`** (`/ingest`) — l'`images.json` dérivé d'une série, ou `null` quand l'outil NE DOIT PAS en écrire : la série porte `images:` (même `images: []` ; `images: null` vaut absent), ou son frontmatter est absent ou illisible. Le fichier index de référence décide (`index.md`, sinon `index.mdx`, sinon le premier `index.<lang>.md`). `declaresImages(frontmatter)` expose le critère. `buildImagesManifest` reste tel quel — il ne lit pas le frontmatter, sa documentation renvoie vers la nouvelle fonction.

### Corrigé

- **Entrées locales de `images:`** — une entrée relative (`./media/01.jpg`) se résout désormais comme une entrée relative du manifeste : `getSeriesImages` la cherche dans `media/` et rend un asset optimisé, avec ses dimensions. Elle était servie telle quelle, en URL brute sans dimensions — et le schéma la refusait de toute façon : `url` était un `z.url()`, qui n'admet qu'une URL absolue.
- **Forme courte dans `images:`** — une chaîne équivaut à `{ url: <chaîne> }`, comme dans `images.json` ; le schéma l'accepte et `getSeriesImages` la résout.

### Modifié

- Une seule implémentation des primitives : `classifyAttachment`, `isOriginal`, `parseImageManifest` et le calcul des posters vivent dans `/media`, que `/helpers` réexporte — même API, mêmes valeurs. La lecture d'`images.json` et la résolution des références relatives, jusqu'ici privées à `validateSnapshot`, sont passées dans `ingest/manifest.ts` et `ingest/paths.ts` et servent aux deux. `posterFilenames` normalise désormais en NFC et n'écarte du scan que des références relatives (un `data:` n'en est pas une).

- Schéma : `images[].url` passe de `z.url()` à `z.string().min(1)`, et l'union des entrées gagne la forme courte. Une `url` vide reste refusée. Le test qui exigeait le rejet de `url: 'pas-une-url'` est remplacé : c'est désormais un chemin relatif licite.

- `buildSeriesImagesManifest` et `declaresImages` vivent dans `ingest/series-manifest.ts` : lire le frontmatter tire js-yaml, et `ingest/manifest.ts` est importé par `/media`, qui doit rester sans dépendance externe.

- **js-yaml 5** (#111) — `^4` → `^5` (5.5.0), qui embarque ses types. Un bloc de frontmatter vide reste `frontmatter-invalid` ; seul le libellé du message change.

### Tests

- `tests/unit/media.test.ts` — les règles une à une, puis le **rejeu des corpus de la spec** : pour chacune des 29 fixtures de validation adossées à un corpus, chaque série est résolue depuis le disque, et ses diagnostics de médias doivent être exactement ceux que la fixture attend sur elle. Plus les résultats attendus des corpus valides (`minimal`, `manifest`, `nested`, `attachments`, `embeds`, `originals`).
- `tests/unit/loader.test.ts` — découverte, repli de locale (`i18n`, `invalid-index-default-missing`), passthrough, schéma, rechargement, sur les mêmes corpus.
- e2e — le demo-site déclare deux collections sur `examples/demo-site/corpus/` (hors de `src/content/`) et rend chaque entrée avec `render()` et `resolveSeriesMedia` : repli de locale, champ inconnu transmis, ordre du manifeste, original écarté, vérifiés sur le HTML produit.
- `tests/unit/ingest/exports.test.ts` — `/media` sans aucune dépendance externe, sur la source et sur `dist/` ; `/loader` limité à Node et `astro/markdown` ; l'intégration ne charge ni l'un ni l'autre.

### À faire côté consommateur d'ingestion

Remplacer `buildImagesManifest(target, dir, …)` par `await buildSeriesImagesManifest(target, dir, { read, … })` là où l'on écrit `images.json`, et ne rien écrire — supprimer un manifeste dérivé existant — quand elle rend `null`.

### Rétro-compatibilité

Aucun changement cassant : l'entrée racine, les composants, les helpers, les routes et `/ingest` gardent leur API et leurs résultats ; les tests existants passent sans modification.

Aucun contenu valide jusqu'ici n'est refusé : le schéma s'élargit. Une série dont `images:` portait une URL absolue rend la même galerie.

---

## [0.20.0] — 2026-10-20

La spec 2.11-draft entre dans le paquet : les **originaux** — RAW et sidecars de développement — sont une troisième catégorie de fichiers de `media/`, à côté des images et des documents joints, et le profil **Projet** (G.12) décrit le dossier de travail qui les porte. Jusqu'ici, un `.RAF` de `media/` tombait en document joint de classe `file` et était proposé en téléchargement après la galerie.

### Ajouté

- **Originaux (§1.9)** — liste fermée de la spec, insensible à la casse : `ORIGINAL_EXTENSIONS` (entrée racine) et `isOriginal(filename)` (`/helpers`). Un original n'alimente ni la galerie, ni la liste des pièces jointes, ni le fallback de couverture ; `classifyAttachment()` rend `null`, et une entrée `files[]` (frontmatter ou `images.json`) qui en désigne un est écartée.

  L'exclusion se fait **dès le glob** des documents joints, pas seulement au rendu : un fichier globbé en `?url` est émis par Vite — copié dans `dist/`, ou inliné en base64 sous 4 Ko — même si rien ne l'affiche. Un test relit les motifs du glob pour qu'ils restent égaux à la liste.

- **Projection publiable (§4.11)** — `publishable(snapshot)` dans `/ingest` : le snapshot sans ses entrées originales, `id` recalculé ; sans original, le snapshot lui-même. Avec `isOriginalPath`, `isOriginalEntry` (classe `media` recalculée **et** extension d'original : une entrée `other` ne l'est jamais) et une copie de `ORIGINAL_EXTENSIONS` (le sous-chemin n'importe pas zod ; un test vérifie l'égalité).

- **Garde** — `guard-originals-excluded` (`info`, toujours évaluée) rapporte le nombre et le poids des originaux retirés, dans deux champs normatifs, `count` et `bytes`, désormais portés par `Diagnostic`. `guard-oversize` ne s'évalue plus que sur la projection : un RAW de 80 Mo ne bloque pas une publication dont il est exclu.

- **Validation (§4.10, règle 12)** — une entrée `attachments:` qui désigne un original produit `attachment-not-found`, même si le fichier existe. `cover` vers un original produisait déjà `cover-not-image`.

- **Profil `project` (G.12)** — preset `project` (collection `work`, prefix `/suivi`, date requise) et bloc `project:` au schéma (`status`, `stage`, `client`, `contact`, `start`, `end`, `due`, `deliverables`, `tasks`). Rien n'y fait échouer un build : statut inconnu et clés inconnues sont conservés, un livrable sans `name` passe. `PROJECT_STATUSES` à la racine. Aucun composant ne rend ce bloc.

- **Conformité** — fixtures resynchronisées sur `izo/hyperfocale-spec main@51cbf73` : corpus `originals`, dossier `publishable/` (3 cas), `guard/originals.json`, `validation/originals.json` et `originals-references.json`, toutes rejouées et vertes.

### Corrigé

- **`.tif`** — reconnu comme image depuis la spec 2.9, mais absent du glob de galerie et de `classifyAttachment` : un `.tif` sortait en pièce jointe. Les extensions image en majuscules (`.JPG` des boîtiers) alimentent désormais la galerie au lieu de tomber en pièce jointe.
- **Originaux en casse mixte** (#125) — le glob des documents joints ne nommait que les graphies tout en minuscules et tout en majuscules : Vite comparant à la casse près, un `DSCF0002.Raf` était écarté du rendu par `isOriginal`, mais émis au build. Le motif d'exclusion porte désormais une classe par lettre (`[rR][aA][fF]`, `3[fF][rR]`…), sidecars compris ; `tests/unit/originals.test.ts` vérifie qu'il est exactement la forme insensible à la casse dérivée d'`ORIGINAL_EXTENSIONS`, et un e2e qu'un `.Raf` de plus de 4 Ko n'apparaît nulle part dans `dist/`, ni en fichier ni en base64.

### Sécurité

- **esbuild 0.28.0 → 0.28.2** (GHSA-g7r4-m6w7-qqqr, sévérité faible, signalé par le Dependency Dashboard #1) — les versions 0.27.3 à 0.28.0 laissaient le serveur de développement d'esbuild lire un fichier arbitraire sous Windows ; corrigé en 0.28.1. esbuild n'est qu'une dépendance de **développement**, tirée par `tsup` et par `astro` → `vite` : rien n'en part dans le paquet publié, et un site consommateur résout son propre esbuild par Astro.

  La montée passe par le **retrait** de l'`overrides: { esbuild: ">=0.25.0" }` du `package.json`, pas par un plancher relevé. Ce plancher — celui du correctif de l'avis de 2025 sur les esbuild ≤ 0.24.2 — ne protégeait plus rien : `tsup` 9 exige `^0.28.2` et `vite` 8 `^0.27.0 || ^0.28.0`. Il faisait pire, en forçant une résolution unique que le lockfile avait figée à 0.28.0, **sous** la plage déclarée par `tsup` lui-même (`npm ls` la marquait `overridden`). Sans lui, npm résout 0.28.2 pour les trois consommateurs, dédupliquée ; seuls `esbuild` et ses 26 binaires `@esbuild/*` changent dans le lockfile. Un `overrides` ne s'applique de toute façon qu'au projet racine, jamais chez un consommateur du paquet.

### Écart assumé

- La collection du preset `project` est `work`, pas le `projects` de G.12 : `portfolio` l'occupe depuis la 0.8.0, et deux presets ne partagent jamais une collection. Le prefix, recommandation de l'annexe, est localisé comme les autres (`/suivi`).

### À faire côté consommateur d'ingestion

Le diff de publication doit partir de `publishable(target)`, et c'est la projection qu'on matérialise et qu'on enregistre comme snapshot publié — sans quoi les originaux d'une source partent en production (voir l'orchestration du README). `guardChangeSet(changeSet, base, target, …)` garde sa signature : `target` reste le snapshot de la source.

### Rétro-compatibilité

Aucun changement d'API cassant. Un site dont `media/` ne porte aucun original et aucune image en majuscules ne voit aucune différence. Un premier diff vers une projection range en `deleted` les originaux qu'un snapshot publié antérieur contiendrait : c'est une vraie suppression de la production, comptée dans `maxDeletedMediaRatio`.

---

## [0.19.0] — 2026-09-29

Le contrat d'ingestion de la spec (couche 4, 2.10-draft) entre dans le paquet : snapshot, diff, validation, garde de publication, et trois providers génériques. Quatre sous-chemins **additifs** — l'intégration Astro n'en charge rien, et rien ne change pour un site qui ne les importe pas.

Le principe reste Astro-native : un provider alimente un dossier, le Content Layer lit ce dossier. Aucun loader Dropbox ou WebDAV n'apparaît dans le build, aucune requête de visiteur ne contacte une source éditoriale.

### Ajouté

- **`@regrets/hyperfocale/ingest`** — le contrat, agnostique du runtime (WebCrypto, aucun module `node:*`) : types (`ContentSnapshot`, `ContentChangeSet`, `ProviderCapabilities`, `ContentProvider`, `PublicationRecord`, `Diagnostic`…), `normalizePath`, `classifyPath`, `isExcluded`, `compareCanonical` (ordre des octets UTF-8), `computeSnapshotId`, `createSnapshot`, `parseSnapshot`, `applyDelta`, `diffSnapshots`, `validateSnapshot`, `guardChangeSet`, `summarizeChangeSet`, `buildImagesManifest`, `waitForQuiescence`.

  Deux garde-fous tiennent l'invariant « incomplet ≠ suppression » : `createSnapshot` exige `complete` **sans valeur par défaut**, et `applyDelta` lève `CursorResetError` sur un curseur expiré au lieu d'y lire « tout a été supprimé ».

  `validateSnapshot` produit les diagnostics de la spec (§4.10), triplet `code` + `severity` + `path`, un seul par couple. Un snapshot s'y vérifie au lieu d'être cru sur parole : rejet structurel (`snapshot-invalid`, `entry-invalid`), `id` recalculé, `kind` confronté au chemin, octets lus confrontés à l'empreinte (`entry-hash-mismatch`), entrées `placeholder` et `conflict` jamais lues. Sur demande (`astroSchema: true`, `--astro-schema`), il va un pas plus loin que le contrat : les champs sont confrontés à `baseSeriesSchema`, et une violation sans code propre (`tags: solo`) remonte en `x-schema-invalid`. Désactivé par défaut, pour que la sortie reste exactement celle de la spec — les fixtures contiennent des frontmatters que le build refuserait et que le contrat tient pour de simples avertissements.

  `guardChangeSet(changeSet, base, target, { read, policy })` lit les fichiers index des deux côtés pour suivre la confidentialité des séries (`private: true`), y compris à travers un déplacement. Elle est *fail-closed* côté base : un index illisible — non matérialisé, octets divergents, frontmatter qui ne se lit pas — rend la série privée par prudence, si bien qu'un miroir local altéré bloque la publication au lieu de laisser passer une exposition.

- **`@regrets/hyperfocale/ingest/fs`** (Node) — `FilesystemProvider` (parcours récursif, hachage `sha256` + `dropbox` en flux ; liens symboliques écartés par défaut, `followSymlinks` pour suivre ceux qui restent sous la racine ; toute lacune rend le listing incomplet, le motif dans `ProviderListing.problems`), `hashFile`, `hashBytes`, et `materializeSnapshot`, qui applique un changeset à un dossier.

  Garanties de `materializeSnapshot` : aucune opération hors du dossier cible — un chemin qui traverse un lien symbolique lève `UnsafePathError` avant toute écriture ; tout ce qui doit être écrit est lu et vérifié contre son empreinte avant la moindre modification, si bien qu'une divergence (`ContentMismatchError`) laisse le dossier intact ; une erreur d'entrée-sortie pendant l'application conserve le dossier de transit, sans perte ; rien n'est supprimé hors du changeset. Non garanti : l'exclusion d'un autre processus qui modifierait le dossier pendant l'opération.

- **`@regrets/hyperfocale/ingest/dropbox`** — `DropboxClient` (rafraîchissement OAuth avec ou sans secret, pagination, curseurs, upload par session au-delà de 150 Mio, retry 429/5xx avec `Retry-After` plafonné — `maxRetryWait`, 60 s par défaut, au-delà `DropboxRateLimitError` —, attentes interruptibles par `signal`, erreurs qui ne recopient jamais le corps de la réponse) et `DropboxProvider` (casse des dossiers reconstruite, `identity` = `id`, delta replié dans l'ordre de Dropbox). `verifyDropboxSignature` et `dropboxChallenge` servent le webhook ; le module s'importe dans un Worker.

- **`@regrets/hyperfocale/ingest/webdav`** — `WebDAVProvider`, sans dépendance : PROPFIND `Depth: 1` récursif, parseur XML minimal, empreinte `x-etag` ; un fichier sans taille rend le listing incomplet, et les identifiants n'apparaissent dans aucune erreur.

- **États de publication** — `PUBLICATION_STATES` et `isPublicationTransition(from, to)`, la liste exhaustive des transitions de §4.9, amorçage compris : `sourceDirty` avant toute publication, ou `sourceSynced` pour un pipeline mis en service sur une production déjà publiée.

- **CLI** — `hyperfocale validate`, `snapshot` et `diff`, sortie lisible ou `--json`, codes de sortie 0 / 1 (diagnostic `error`) / 2 (mauvais usage).

- **Conformité** — les fixtures cross-language de la spec sont copiées à une ref épinglée (`tests/fixtures/spec-ingestion/`, `npm run fixtures:sync` / `fixtures:check`) et rejouées en totalité : les 109 fixtures de `izo/hyperfocale-spec main@18f48de` (6 vecteurs de hash, 5 jeux de chemins, 7 identifiants, 26 snapshots de corpus, 44 validations, 15 diffs, 6 gardes), par 119 tests tous verts — les 10 autres vérifient la présence et l'épinglage de la copie.

- **Dépendance** — `js-yaml` passe en `dependencies` (la 4.3 qu'Astro 7 tire déjà, dédupliquée). Le frontmatter y est lu en schéma YAML 1.2 *core* : une date reste le texte écrit, là où le schéma par défaut convertit `2024-02-30` en 1er mars.

### Modifié

- **Commande inconnue du CLI** : `hyperfocale <inconnu>` rend désormais 2 avec l'usage. Elle lançait `init` et écrivait `src/content.config.ts` sans qu'on l'ait demandé. `hyperfocale` seul et `hyperfocale init` n'ont pas changé.

### Rétro-compatibilité

Aucun changement cassant pour un site Astro : l'entrée racine, les composants, les helpers et les routes sont intacts, et un test vérifie que `.` n'atteint aucun code d'ingestion, sur les sources comme dans `dist/`.

---

## [0.18.2] — 2026-08-24

Second correctif de sécurité issu de l'audit du jour, après la 0.18.1. Aucun changement d'API.

### Sécurité

- **`embeds[].id` pouvait détourner l'URL de lecture** (#SEC-002). `playerUrl()` interpolait l'identifiant directement dans l'URL du lecteur, alors que le schéma le laisse libre (`z.string()`). Un `id` valant `1?autoplay=0&x=1` ouvrait une query string et ajoutait un paramètre à une URL dont le chemin devait s'arrêter à l'identifiant ; le cas SoundCloud était le plus fragile, l'identifiant y atterrissant dans un paramètre `url=` déjà encodé.

  Ce n'était **pas** un XSS — Astro échappe les attributs, et le préfixe `https://<hébergeur>/` restait en place. L'effet se limitait au détournement vers une autre ressource du même hébergeur.

  Le correctif encode l'identifiant à la construction de l'URL, pour les six hébergeurs. **La contrainte n'est pas remontée au schéma**, à dessein : y figer un gabarit ferait échouer un build sur un identifiant qu'un hébergeur vient de changer, alors que §1.11 tient justement la liste des plateformes pour ouverte. Aucun identifiant réel n'est altéré — les six hébergeurs n'emploient que des caractères qu'`encodeURIComponent` laisse intacts.

### Rétro-compatibilité

Aucun changement cassant. L'encodage porte sur la **construction de l'URL**, pas sur la donnée : `embeds[].id` reste accepté tel qu'il est écrit, et les six formats d'identifiant réellement employés (Vimeo, YouTube, Dailymotion, SoundCloud, Bandcamp, Spotify) traversent `encodeURIComponent` sans être modifiés. Une plateforme hors du vocabulaire reconnu continue de dégrader en lien, comme avant.

---

## [0.18.1] — 2026-08-24

Correctif de sécurité. Aucun changement d'API, aucun contenu rejeté — toute série qui passait passe encore.

### Sécurité

- **Les données de contenu pouvaient rompre un `<script>`** (#SEC-001). Deux emplacements sérialisaient du contenu avec `JSON.stringify` puis l'injectaient via `set:html` dans un `<script>` : le JSON-LD du layout de repli (`BareLayout`) et les données de la lightbox. `JSON.stringify` **ne touche ni `<` ni `/`** — une valeur portant `</script>` fermait la balise, et tout ce qui suivait devenait du HTML actif.

  Le vecteur large est le JSON-LD : il sérialise `title`, champ **obligatoire** de toute série, et `BareLayout` est le layout servi par défaut quand le site n'en fournit pas. La lightbox exposait `images[].alt`.

  Le modèle de menace d'un générateur statique — l'auteur écrit son propre contenu — ne suffit pas à classer cela bénin. `images.json` (§1.5.1) est produit par des outils : `hyperfocale-exporter` lit les métadonnées des fichiers, `hyperfocale-cms` écrit le frontmatter. Un texte alternatif peut donc arriver d'un champ IPTC sans jamais passer sous les yeux d'un humain.

  Le correctif remplace `<` par `\u003c` avant l'injection. C'est un échappement JSON valide : `JSON.parse` restitue le `<` d'origine, la donnée est intacte, seule la séquence littérale ne peut plus apparaître. Aucun changement d'API, aucun contenu rejeté.

  Cinq tests e2e couvrent les deux sites, sur le HTML réellement produit — le seul niveau où le bug existait.

### Rétro-compatibilité

Aucun changement cassant. L'échappement porte sur la **sérialisation**, pas sur la donnée : `JSON.parse` restitue le `<` d'origine, donc tout consommateur qui lit ces blocs — la lightbox elle-même, un moteur de recherche lisant le JSON-LD — voit exactement ce qu'il voyait. Aucune valeur de frontmatter n'est refusée.

**Mise à jour recommandée pour tous les sites.** Les deux sites d'injection existent depuis 0.16.0 pour le JSON-LD, et depuis bien plus tôt pour la lightbox.

---

## [0.18.0] — 2026-08-20

Les helpers savent lire plusieurs collections dans un même build. Aucun changement cassant.

### Ajouté

- **Nom de collection Astro en argument.** `getSeriesList`, `getSeriesBySlug`, `getSections`, `getSubSeries`, `getAllTags` et `getAllCollections` acceptent une collection en dernier argument ; `querySeries` la reçoit via l'option `collectionName`. Sans argument, chacun lit la collection configurée par l'intégration — le comportement historique, inchangé.

  Le besoin vient d'un site **multilingue** : `mathieu-drouet.com` tient une collection par locale (`series` pour l'anglais, `series_fr` pour le français) et interroge les deux dans le même build. Les helpers n'avaient aucun moyen de désigner l'une plutôt que l'autre — `COLLECTION_NAME` est une constante de module figée à l'import, et l'intégration n'expose qu'une valeur par build.

  `collectionName` ne se confond pas avec l'option `collection` de `querySeries`, qui filtre sur le premier segment du slug (`music`, `fashion`) **à l'intérieur** d'une collection. L'une choisit la collection, l'autre filtre dedans ; les deux se combinent.

- **`getAllSeries(collectionName?)` — la collection brute.** Aucun filtre, aucun tri : sections, brouillons et dépubliés compris. `getSeriesList()` reste le helper du besoin courant ; celui-ci sert le consommateur qui a **ses propres règles** et ne peut pas hériter de celles du plugin.

  Sans lui, un tel site doit appeler `getCollection()` en direct et réimplémenter le cache que ce module tient déjà. C'est le cas de `mathieu-drouet.com`, qui exclut les séries privées de tous ses listings — une notion qui n'a pas vocation à remonter dans le plugin, et qui l'obligeait donc à dupliquer toute la couche de lecture pour l'appliquer.

  Le tableau rendu est celui du cache : le muter corromprait les lectures suivantes. Trier ou filtrer se fait sur une copie.

### Corrigé

- **Le cache servait une collection pour une autre.** `_seriesCache` était scalaire : la première collection lue était rendue à toutes les requêtes suivantes du build, quelle que soit la collection demandée. Sur un site bilingue, cela rendait des titres anglais sur les pages françaises — **sans erreur ni avertissement**, ce qui est le pire mode de défaillance possible. Le cache est désormais indexé par collection : une lecture par collection et par build.

  Neuf tests tiennent le comportement (`tests/unit/multi-collection.test.ts`), dont un qui compte les lectures réelles par collection — un cache scalaire fait passer les tests de résultat tout en servant le mauvais corpus, donc seul le compte de lectures prouve l'indexation.

### Rétro-compatibilité

Aucun changement cassant. Tous les arguments sont optionnels et retombent sur le comportement antérieur ; les 203 tests existants passent sans modification.

## [0.17.1] — 2026-08-12

### Corrigé

- **`ATTACHMENT_KINDS` et `EMBED_PLATFORMS` n'étaient pas exportés par l'entrée racine.** `schema.ts` porte trois vocabulaires publics ; seul `CONTENT_TYPES` y était réexporté. Les deux autres n'étaient atteignables que via `@regrets/hyperfocale/helpers` — un sous-chemin qui importe `astro:content` et **n'est donc pas chargeable hors runtime Astro**. Un consommateur écrivant un formulaire, un lint ou un import depuis un CMS n'avait aucun moyen simple de connaître les valeurs licites.

  Les types suivent : `Attachment`, `AttachmentKind`, `Embed` et `EmbedPlatform` sont désormais exportés à la racine, aux côtés de `SeriesData`, `SectionData` et `ContentType`.

  Repéré en vérifiant le contenu réel du paquet publié en 0.17.0, pas dans le dépôt.

- **Un test garde l'oubli.** Il dérive la liste des vocabulaires du module `schema.ts` — tout export en majuscules dont la valeur est un tableau — et vérifie que la racine les réexporte tous. Même principe que la liste de composants dérivée du filesystem, et pour la même raison : une liste maintenue à la main finit toujours par prendre du retard sur le code. C'est cette dérive-là qui avait déjà livré quatre composants non importables en v0.8.0.

### Rétro-compatibilité

Aucun changement cassant. Ce sont des ajouts à la surface publique ; les chemins d'import existants, `/helpers` compris, continuent de fonctionner à l'identique.

## [0.17.0] — 2026-08-12

Le plugin sait enfin décrire le média qu'il n'héberge pas. Implémente §1.11 de la spec, portée par ce plugin puis mergée en 2.8-draft. Aucun changement cassant.

### Ajouté

- **Contenus embarqués (spec §1.11)** — le champ `embeds`, pour un média hébergé par une plateforme tierce et joué dans la page : Vimeo, YouTube, Dailymotion, SoundCloud, Bandcamp, Spotify. `url` est le seul champ requis ; `platform`, `id`, `title`, `description`, `poster`, `width` et `height` sont optionnels.

  Le plugin n'avait **aucune** notion de média hébergé ailleurs. `attachments[]` ne référence que des fichiers de `media/`, `files[]` n'a ni vignette ni dimensions, et `SeriesAttachments` rend un `<video>` natif — incapable de produire le lecteur d'un tiers. Un site portant de la vidéo devait donc étendre le schéma lui-même.

  - `getSeriesEmbeds(slug, series?)` résout les entrées dans l'ordre du tableau, sans tri, et calcule un `playable` : `platform` reconnue **et** `id` présent.
  - `<SeriesEmbeds>` les rend **en façade** — le poster s'affiche, l'iframe n'arrive qu'au clic. Onze lecteurs montés d'emblée plombent la page, et chacun dépose ses cookies avant qu'on ait demandé à voir la vidéo. La façade est un `<a href>` : sans JavaScript elle reste un lien fonctionnel, jamais un bouton mort.
  - La liste des plateformes est **ouverte**. Une valeur inconnue reste licite et dégrade en lien — un `z.enum()` ferait échouer un build sur du contenu que la spec tient pour valide.
  - La construction de l'URL de lecture vit dans le composant, pas dans le schéma : §1.11 ne fige aucun gabarit d'iframe, les hébergeurs changeant les leurs plus vite qu'une spec ne se réédite.

- **Un poster n'est pas une photo de la série.** Une image de `media/` désignée par `embeds[].poster` est désormais **exclue du scan de galerie**. C'est la seule exception au principe « toute image de `media/` alimente la galerie » : sans elle, une série de trois vidéos afficherait trois vignettes parasites, et une série qui n'est *que* de la vidéo se retrouverait avec une galerie faite de ses propres posters. L'exclusion ne porte que sur le scan — `images:` et `images.json` sont des listes écrites, ce qu'elles nomment est voulu.

### Connu

- **Un embed peut refuser de se lancer en local.** Beaucoup d'hébergeurs restreignent leur lecteur au domaine déclaré ; Vimeo notamment sert un challenge anti-bot à tout navigateur piloté. Un embed muet en développement n'est donc pas nécessairement cassé, et **aucun test automatisé ne tranche la question** : le seul contrôle valable est un humain qui clique une vignette en production, dans un navigateur ordinaire. Le build, lui, ne teste que le rendu du HTML.

### Rétro-compatibilité

Aucun changement cassant. `embeds` est un champ nouveau : aucun contenu existant ne le porte, donc aucune galerie ne change. L'exclusion des posters ne s'applique qu'aux séries portant un `embeds:`.

Nouveau chemin d'import à déclarer si vous utilisez le composant : `@regrets/hyperfocale/components/SeriesEmbeds.astro`.

## [0.16.0] — 2026-08-12

Referme le point *Connu* de la 0.15.0 : l'option `theme` agit enfin sur l'apparence.

### Corrigé

- **`theme: 'light'` et `theme: 'dark'` n'avaient aucun effet** (#FE-012). Lève le point *Connu* de la 0.15.0 ci-dessous. `base.css` articule ses trois blocs sur `data-hf-theme`, attribut que **rien n'écrivait** ; `import.meta.env.HYPERFOCALE_THEME` était bien défini et lu nulle part. Tout site retombait donc sur le comportement `'auto'` : celui qui demandait `'light'` obtenait quand même le sombre sous `prefers-color-scheme: dark`.

  L'attribut est désormais posé par un script inline sur le stage `head-inline`, exécuté en synchrone dans le `<head>` — donc avant le premier paint, sans transition visible. Le poser en SSR aurait été plus direct et sans JavaScript, mais n'aurait couvert que le layout de repli interne : dès qu'un site passe son propre `layout`, ou rend `SeriesGallery` dans ses pages, le plugin ne rend plus le `<html>`. Or c'est le cas que le README recommande.

  `'auto'` et `'none'` n'émettent rien — le premier parce que le CSS nu se comporte déjà ainsi, le second parce qu'aucune feuille n'est servie. Sans JavaScript, on retombe sur `'auto'`, soit exactement le comportement d'avant ce correctif : la dégradation n'est pas une régression.

  Le CSS n'est pas touché : il était déjà écrit pour ces trois blocs, il lui manquait l'attribut qui les sélectionne.

### Rétro-compatibilité

Aucun changement cassant, mais **un changement de rendu** : un site qui passait `theme: 'light'` ou `theme: 'dark'` voyait jusqu'ici le comportement `'auto'`, et va désormais obtenir ce qu'il demandait. C'est la correction attendue ; elle reste visible.

---

## [0.15.0] — 2026-08-12

Le premier site à monter le plugin en **couche data seule** — schéma et helpers, pages entièrement maison — a montré que le thème partait quand même. Il peut désormais être coupé. Aucun changement cassant.

### Ajouté

- **`theme: 'none'`** — n'injecte aucune feuille de style. Le thème partait jusqu'ici sur **toutes** les pages du site, inconditionnellement : `injectScript('page-ssr', …)` était appelé hors du garde `injectRoutes`. Un site montant le plugin en couche data — schéma et helpers, pages entièrement maison, aucun composant du plugin rendu — embarquait donc les 30 custom properties `--hf-*` sur chacune de ses pages sans qu'une seule règle les lise. Mesuré sur `laurenceguenoun.com` : **1 643 octets, 29 % de son bundle CSS**, entièrement mort.

  Le correctif est une valeur d'opt-out, **pas** un garde sur `injectRoutes`. Les deux options restent indépendantes à dessein : un site peut parfaitement couper les routes injectées et rendre `SeriesGallery` ou `SeriesLightbox` dans ses propres pages — ceux-là ont besoin du thème. C'est l'usage des composants qui commande, pas celui des routes. Lier les deux aurait privé cet usage de ses styles, en silence.

  Non cassant : le défaut reste `'auto'`, et `'light'`/`'dark'`/`'auto'` injectent comme avant.

### Corrigé

- **La ligne de log annonçait un préfixe de routes inexistant.** Avec `injectRoutes: false`, « Initialisation hyperfocale (prefix: /series, …) » laissait croire que des routes étaient montées sous `/series`, alors qu'il n'en existait aucune. Le préfixe n'est désormais annoncé que s'il sert : `routes: /series` ou `routes: aucune`.

### Connu

- **L'option `theme` reste sans effet sur l'apparence.** `theme: 'light'` et `theme: 'dark'` ne changent rien : la valeur est posée dans `import.meta.env.HYPERFOCALE_THEME`, que rien ne lit, et aucun code n'écrit l'attribut `data-hf-theme` sur lequel `base.css` articule ses trois blocs. La feuille part toujours entière, donc le comportement est toujours celui d'`auto`. Cette version n'y touche pas — le corriger change ce qui est servi aux sites existants, ce qui relève d'un correctif de comportement à part entière. `'none'`, lui, agit bien : il ne s'agit pas de choisir un thème mais de n'en injecter aucun.

### Rétro-compatibilité

Aucun changement cassant. Le défaut reste `'auto'` ; `'light'`, `'dark'` et `'auto'` injectent la feuille exactement comme avant. Un site qui ne passe pas `theme` ne voit aucune différence, hormis une ligne de log plus exacte.

**Mise en garde de mesure** : sur un site où la coupure fait passer une feuille sous le seuil d'inlining d'Astro (4 ko), celui-ci se met à la recopier dans chaque page — l'économie peut se retourner en surcoût. Observé sur `laurenceguenoun.com` : **+40 040 octets** au total, jusqu'à ce que `build.inlineStylesheets: 'never'` rétablisse la feuille partagée. Vérifiez le poids produit après la bascule, pas seulement les octets retirés.

---

## [0.14.0] — 2026-08-12

Les onze profils de l'Annexe G sont couverts, et le dernier écart de fond entre les presets et l'annexe est refermé. Aucun changement cassant.

### Ajouté

- **Les cinq profils manquants de l'Annexe G** ([#60](https://github.com/izo/hyperfocale-astro-plugins/issues/60)) : `event` (`events`, `/evenements`, daté), `app` (`apps`, `/applications`), `book` (`books`, `/livres`), `place` (`places`, `/lieux`), `screen` (`screens`, `/ecrans`). Les onze profils de l'annexe sont désormais couverts. `collectionName` et `dateRequired` sont ceux de l'annexe ; seuls les préfixes sont localisés en français, comme les six premiers. Le bloc d'extension propre à chaque profil (`book:`, `place:`…) traverse le schéma sans validation — sa forme est décrite par l'annexe, pas contrainte par le plugin.

### Corrigé

- **Le preset `music` refusait une sortie non datée** ([#62](https://github.com/izo/hyperfocale-astro-plugins/issues/62)). `src/presets.ts` portait `dateRequired: true` depuis la 0.8.0, là où l'Annexe G.8 de la spec déclare la date de sortie **optionnelle** — « démos et sorties non datées restent valides ». Un site configuré `preset: 'music'` cassait donc au build sur un contenu que la spec tient pour valide, et que `hyperfocale-cms` produit. C'était le dernier écart de fond entre les presets et l'annexe. La spec fait foi : le plugin s'aligne. Relâcher une obligation n'est pas cassant — tout contenu qui passait continue de passer.

### Déprécié

- **`published: boolean`** ([#61](https://github.com/izo/hyperfocale-astro-plugins/issues/61)). `published: false` fait exactement ce que fait `draft: true`, en logique inverse : deux façons d'écrire la même chose, dont une seule est standardisée par la spec (§1.3). §0.5 relevait la redondance depuis la v2.1 en la laissant « à arbitrer » ; c'est `draft` qui reste.

  Le champ continue de fonctionner à l'identique — aucun site ne casse. Un build qui rencontre une série `published: false` l'annonce **une fois**, en nommant les séries concernées : le message part du chemin caché de `getCollection`, pas des filtres, sans quoi il se répéterait à chaque page générée. `published: true` reste muet, Zod appliquant ce défaut de toute façon — un `true` écrit n'est plus distinguable d'un champ absent.

  L'option `querySeries({ published })` suit le même sort. Retrait des deux en 1.0.

  Migration : remplacer `published: false` par `draft: true`, supprimer les `published: true` — ils ne faisaient rien.

### Rétro-compatibilité

Aucun changement cassant. `music` relâche une obligation — tout contenu qui passait passe encore ; `published` est déprécié, pas retiré ; les cinq profils ajoutés n'affectent aucun preset existant.

---

## [0.13.0] — 2026-08-04

### Corrigé

- **`images[]` acceptait moins de formes que les helpers n'en traitent** (gap M3). `getSeriesImages()` gère trois formes d'entrée — `url` (mode distant §1.5), `file` (média local référencé par nom), `src` (asset déjà traité par `image()`) — mais le schéma ne validait que la première. Une entrée `{ file: '01.jpg' }` était donc **rejetée par Zod avant d'atteindre le helper qui savait la lire** : la fonctionnalité existait sans être atteignable. Le champ accepte désormais une union des trois formes, mélangeables dans un même tableau. `url` reste la seule forme normative et vient en premier ; les deux autres sont documentées comme des extensions du plugin.

### Vérifié

- **Cover de conteneur traversant un sous-dossier** (gap M4, spec §1.8) : le demo-site porte un `cover: "./set-aurore/media/01.png"`, dérogation explicite au « pas de récursion dans `media/` » de §1.6. Trois rapports de conformité successifs avaient noté ce point « plausible mais non exercé » ; il est maintenant couvert par un test e2e, lui-même validé par mutation — retirer le `cover` le fait échouer, sans quoi il serait passé sur le repli.

Avec ces deux points, la matrice de conformité ne contient plus ni ❌ ni ❓.

### Rétro-compatibilité

Aucun changement cassant : l'union élargit ce que le schéma accepte, elle ne retire rien. Un frontmatter valide en 0.12.0 le reste.

---

## [0.12.0] — 2026-08-04

### Ajouté

- **Line-up des sous-séries** (spec §1.8, gap H2) : `getSubSeries(containerId)` retourne les sous-séries d'une série conteneur, et la page de détail les affiche automatiquement. C'était la dernière fonctionnalité *positivement absente* du rapport de conformité — aucune fonction ne reliait un conteneur à ses sous-séries. Le helper ne retient que les entrées situées **exactement un segment plus bas** : §1.8 limite l'imbrication à un niveau, et `archives/music/concerts/<slug>/` est une série *rangée* (§1.2), pas une sous-série de quatrième niveau. Tri par `lineup_order` croissant, date décroissante à défaut ; le champ est ajouté au schéma. Deux tokens `--hf-lineup-gap` et `--hf-lineup-heading-size`.
- **Option `imageOptimization`** (`'auto' | 'disabled'`, gap ARCH-004) : `'disabled'` sert les fichiers d'origine sans passer par `astro:assets`, pour un site dont les images sont déjà optimisées en amont. Les dimensions restent transmises au HTML — les omettre échangerait un problème d'optimisation contre des décalages de mise en page.
- **`getCollectionFetchCount()`** et le flag `HYPERFOCALE_DEBUG_CACHE=1` (gap ARCH-005) : comptent les appels réels à `getCollection`. La mesure sur un build de **126 séries produisant 127 pages donne un seul appel** — le cache module-level survit à l'ensemble du build SSG. Le `warmSeriesCache()` que la carte envisageait aurait été du code mort ; il n'est pas ajouté.
- **Documentation de l'option `preset`** : elle existait depuis la 0.8.0 sans figurer dans le README. La table des six profils y est ajoutée, avec la raison des préfixes francisés (§2.0.1 : la colonne `prefix` de l'Annexe G est une recommandation).

### Changé

- **Le preset canonique s'appelle `series`** (gap H1), nom standardisé par l'Annexe G de la spec — il s'appelait `photo`, si bien qu'un site suivant la documentation de la spec ne trouvait pas le preset qu'elle nomme. C'était le dernier écart de vocabulaire relevé par §0.5.
- **Le `srcset` haute densité est omis en développement.** Quand un site délègue l'optimisation à son hébergeur (Vercel, Netlify, Cloudflare), les URLs générées pointent vers un endpoint inexistant en local : chaque variante répondait 404. Le rendu de production est inchangé.

### Corrigé

- **`cover` avec `imageOptimization: 'disabled'`** tombait sur la branche placeholder de `<SeriesCard>`, l'image de repli n'étant calculée que lorsque `cover` est absent. Une branche explicite sert le `cover` en `<img>` brut.

### Rétro-compatibilité

`photo` reste accepté comme alias de `series`, avec un avertissement au build, et sera retiré en 1.0 : renommer un vocabulaire ne justifie pas de casser les sites existants du jour au lendemain. Aucun autre changement cassant — les défauts reproduisent le comportement 0.11.0.

---

## [0.11.0] — 2026-08-04

### Ajouté

- **`pageSize` dans `PaginationResult<T>`** (spec §3.2, gap M1) : `paginateImages()` retourne désormais la taille de page effective, aux côtés de `items`, `totalPages` et `currentPage`. Le type `PaginatedImages` de la spec la porte ; un consommateur qui n'avait pas conservé la valeur passée devait la redéduire pour calculer l'index absolu d'une image ou dimensionner un squelette de chargement. Gap signalé dans trois rapports de conformité consécutifs — juin, juillet, août.

### Rétro-compatibilité

Aucun changement cassant. L'ajout d'une propriété au résultat n'affecte pas le code qui le lit ; seul un code qui *implémenterait* `PaginationResult<T>` à la main serait concerné, cas improbable pour un type de retour.

---

## [0.10.0] — 2026-08-04

### Ajouté

Manifeste d'images externalisé — implémentation de la spec Hyperfocale **v2.6-draft §1.5.1** (#SPEC-002, gap critique C2 de l'audit du 2026-07-27) :

- **`images.json` à côté d'`index.md`** pilote la galerie. Priorité : `images:` du frontmatter > `images.json` > scan de `media/`. L'ordre du tableau fait foi — le tri alphabétique de §1.6 ne s'applique pas, un manifeste étant une donnée ordonnée et non un scan.
- **Formes courte et longue** : une entrée chaîne équivaut à `{ "url": <chaîne> }` ; la forme objet accepte les clés d'une entrée `images:` (`url`, `alt`, `width`, `height`).
- **Résolution des trois formes d'URL** : absolue (`https://…`), absolue au site (`/…`), ou relative à `index.md` (`./media/01.jpg`). Seule la dernière désigne un asset local : elle est résolue via le glob, donc optimisée par Astro avec ses dimensions réelles.
- **Clé `files` optionnelle** : alimente `getSeriesAttachments()` avec les mêmes entrées qu'en §1.9 mode distant. `images.json` est lui-même exclu des documents joints — c'est un fichier de métadonnées, au même titre qu'`index.md`.
- **Couverture** : `cover` du frontmatter, sinon la première entrée du manifeste (et non la première par ordre alphabétique).
- **`parseImageManifest()`** exporté, avec les types `ImageManifest` et `ManifestImage`.
- **Tests** : `tests/unit/manifest.test.ts` (15 cas) et 6 cas e2e — le demo-site porte `manifeste-2024/`, dont le manifeste ordonne les images 03/01/02, à rebours de l'alphabétique.

Le manifeste est chargé en `?raw` puis parsé dans un `try`, et non importé comme JSON : un import ferait échouer Vite au parsing **avant** tout `catch`, alors que §1.5.1 impose un repli sur `media/` sans jamais casser le build. JSON illisible, clé `images` absente ou non-tableau : repli silencieux, avertissement en console.

Les trois modes étant exclusifs par série, une série portant à la fois un `images:` et un `images.json` déclenche un avertissement — le frontmatter l'emporte.

### Rétro-compatibilité

Aucun changement cassant. Une série sans `images.json` conserve exactement le comportement 0.9.0.

---

## [0.9.0] — 2026-08-04

### Changé

- **Le paquet est renommé `@regrets/hyperfocale`** (auparavant `@izo/hyperfocale`). Le scope `@izo` ne correspondait à aucun compte ni organisation npm : toute tentative de publication se soldait par un 404 sur le `PUT`. Aucune version n'ayant jamais été publiée sous l'ancien nom, ce renommage ne casse aucune installation existante — il n'y a rien à migrer. L'identifiant de l'intégration, le module virtuel (`virtual:hyperfocale/collection`), la commande `npx hyperfocale init` et les préfixes CSS `--hf-*` sont inchangés.

### Ajouté

Page d'index de section — implémentation de la spec Hyperfocale **v2.6-draft §1.10** (#SPEC-001, gap critique C1 de l'audit du 2026-07-27) :

- **Champ `type`** (`'series' | 'section'`, défaut `'series'`) : un `index.md` déclarant `type: section` est une page de rangement, pas une série — pas de galerie, pas de date, absente des listings. `CONTENT_TYPES`, `ContentType` et `SectionData` sont exportés.
- **`date` conditionnelle** : non requise pour une section, inchangée pour une série. Elle est déclarée optionnelle dans le shape puis rendue obligatoire par un `.check()` qui épargne les sections — un champ ne pouvant être requis conditionnellement dans un shape Zod. `.check()` survit à `.extend()`, ce dont dépend l'API d'extension (#DATA-004) ; c'est couvert par un test.
- **Exclusion des listings** : `getSeriesList`, `querySeries`, `getAllTags` et `getAllCollections` écartent les sections, donc aucune route n'est générée pour elles.
- **`isSection(entry)` et `getSections()`** : de quoi bâtir une page de rubrique (titre, body, puis les séries rangées dans le dossier).
- **Tests** : `tests/unit/sections.test.ts` (13 cas) et 4 cas e2e — le demo-site porte une section `archives/` avec une série enfant.

La distinction série / section se lit **uniquement** dans `type`, jamais dans l'absence de `date` : une série non datée reste une série invalide (§1.10, règle « discriminant explicite »).

### Corrigé

- **Module virtuel en retard sur le schéma** : `virtual:hyperfocale/collection` redéclarait le shape en dur dans une chaîne de caractères, et avait déjà divergé de `src/schema.ts` — ni `attachments`, ni `files` (§1.9). Tout site passant par `seriesCollection` héritait donc d'un schéma en retard d'une version de spec. Le module virtuel délègue désormais à `seriesSchema()`, importé depuis `dist/schema.js` (nouvelle entrée `tsup` : un ré-export de 195 B vers le chunk partagé, sans duplication du code). Sans ce changement, le correctif §1.10 n'atteignait aucun site consommateur.

### Rétro-compatibilité

`type` devient un champ **réservé au core**, conformément à §1.10 : un site qui l'utilisait comme champ libre (le mode `looseObject` le laissait passer) verra son contenu rejeté. Vérifié sans collision sur le corpus de `mathieu-drouet.com` (332 fichiers). Aucun autre changement cassant : l'absence de `type` vaut `series`, le comportement de tout contenu antérieur à la v2.6.

---

## [0.8.0] — 2026-07-27

### Ajouté

- **Presets de domaine** (option `preset`) : `photo`, `portfolio`, `music`, `catalog`, `press`, `recipe` pré-remplissent `prefix`, `collectionName` et `dateRequired` en une seule option. Toute option fournie explicitement l'emporte sur la valeur du preset. `PRESETS`, `resolvePreset`, `PresetName` et `PresetConfig` sont exportés depuis le point d'entrée ; un preset inconnu lève une erreur explicite.
- **Option `listRoute`** (défaut `true`) : à `false`, la route d'index `/{prefix}/` n'est pas injectée, laissant le site fournir sa propre page d'index sans collision de route. Les routes de détail et de pagination restent injectées.
- **Tests** : `tests/unit/presets.test.ts` (table des presets, intégration de l'option) et couverture des routes réellement injectées — `listRoute`, `injectRoutes` et répercussion du prefix d'un preset sont vérifiés sur les patterns passés à `injectRoute`, non plus seulement sur l'acceptation de l'option.

### Corrigé

- **Composants inaccessibles à l'import** : `<SeriesFilter>`, `<SeriesMap>` et `<SeriesMasonry>` étaient bien livrés dans `dist/components/` mais ne figuraient dans aucune entrée `exports` du `package.json` — un site consommateur ne pouvait pas les importer. Les trois entrées sont ajoutées. Cause racine : le test de packaging maintenait sa liste de composants en dur (4 sur 8) ; elle est désormais dérivée de `src/components/`, ce qui couvre d'office les composants futurs.

### Rétro-compatibilité

Aucun changement cassant : `preset` et `listRoute` ont des défauts qui reproduisent le comportement 0.7.0.

---

## [0.7.0] — 2026-07-27

### Ajouté

Documents joints — implémentation de la spec Hyperfocale **v2.5-draft §1.9** (`media/` étendu à tous les types de documents ; motivé par l'export SPIP → Hyperfocale du plugin spip2astro) :

- **Schéma** (#DATA-007) : bloc frontmatter optionnel `attachments:` (`file`, `title?`, `description?`) et champ `files[]` en mode distant (`url`, `title?`, `kind?`, `size?`). Types `Attachment` et `AttachmentKind` exportés, `SeriesData` étendu.
- **`classifyAttachment(filename)`** (#MVP-006) : classification par extension (`video` / `audio` / `document` / `file`), insensible à la casse ; retourne `null` pour les images et `index.md` ; toute extension inconnue tombe en `file` (ne lève jamais d'erreur).
- **`getSeriesAttachments(slug, series?)`** (#MVP-006) : glob complet des non-images de `media/` (tri alphabétique), fusion des métadonnées du bloc `attachments:` (libellé par défaut : nom de fichier), priorité à `files[]` en mode distant.
- **`<SeriesAttachments>`** (#FE-011) : liste des pièces jointes rendue **après** la galerie dans `series-detail.astro` (invariant §1.9) ; lecteurs natifs `<video>` / `<audio>` pour ces classes, lien de téléchargement (extension + taille formatée) pour `document` / `file` ; rien n'est rendu si la liste est vide ; `prefers-reduced-motion` et focus visible respectés.
- **Design tokens** : `--hf-attachments-gap`, `--hf-attachments-radius`, `--hf-attachments-bg`, `--hf-attachments-bg-hover`.
- **Tests** : `tests/unit/attachments.test.ts` (classification, mode distant, schéma).

Consommation du plugin par un site au design soigné (dogfooding sur laurenceguenoun.com) : consommer le plugin sans perdre son chrome, ses ratios d'image ni son texte alternatif.

- **Slot de layout** (option `layout`) : les routes injectées s'enveloppent dans un layout `.astro` du site consommateur via le module virtuel `virtual:hyperfocale/layout` (repli sur un `BareLayout` interne). Contrat de props : `{ title, description, ogImage?, lang?, schema? }`. Option `injectRoutes` pour laisser le consommateur câbler entièrement ses propres pages.
- **`galleryLayout: 'grid' | 'column'`** (défaut `grid`) : le mode `column` rend une galerie en colonne pleine largeur aux ratios naturels — ne recadre pas les diptyques ni les portraits.
- **Images locales ordonnées avec alt** : `getSeriesImages` accepte un `images[]` local (`{ src: <asset image()>, alt }` ou `{ file, alt }`), en plus du mode distant — préserve l'ordre curé et l'alt là où le glob alphabétique n'en portait aucun. `SeriesGallery` utilise `image.alt`.
- **Tests** : `tests/unit/consumer-options.test.ts` (images locales ordre + alt, régression du mode distant, validation des options).

### Corrigé

- **Lightbox muette** : les données d'images étaient injectées via `<script>{JSON.stringify(...)}</script>`, non évalué par Astro 7. Passage à `is:inline set:html`.
- **Build des déclarations** : `dts: false` (tsup) + `tsc --emitDeclarationOnly` dans le script `build`. Le bundler `rollup-plugin-dts` plantait sous Node récent (`useCaseSensitiveFileNames`), bloquant `prepare`/`prepublishOnly` — donc l'installation en dépendance locale et la publication.

### Rétro-compatibilité

Aucun changement cassant : les deux blocs de frontmatter sont optionnels, le glob d'images est inchangé, et les séries sans documents joints se comportent exactement comme avant. Les nouvelles options ont toutes un défaut qui reproduit le comportement 0.6.0.

---

## [0.6.0] — 2026-06-24

### Changements cassants

- **Astro 7 uniquement** : la peer dependency `astro` passe de `^6.0.0` à `^7.0.0`. Les sites encore en Astro 6 doivent d'abord migrer.
- **`type: 'content'` supprimé** : le module virtuel `virtual:hyperfocale/collection` utilise désormais l'API Content Layer (`loader: glob(...)`). L'import `from 'virtual:hyperfocale/collection'` dans `src/content.config.ts` reste identique — seule la définition interne change.

### Modifié

- **Module virtuel** (`#ARCH-006`) : `defineCollection({ type: 'content', ... })` → `defineCollection({ loader: glob({ pattern: '**/index.{md,mdx}', base: './src/content/${collectionName}' }), ... })`. L'option `collectionName` contrôle désormais aussi le `base` du loader.
- **Schéma inline** : cohérence avec `src/schema.ts` — `z.object({}).passthrough()` → `z.looseObject({})`, `z.string().url()` → `z.url()`.
- `devDependencies.astro` et `peerDependencies.astro` passent en `^7.0.0`.
- `examples/demo-site` : ajout de la collection `brands` (sans date) via `baseSeriesSchema({ dateRequired: false })` + `glob` loader — démontre l'usage multi-collection sans double instance du plugin.

### IDs Content Layer

Avec le `glob` loader d'Astro, `entry.id` est le chemin relatif à `base` sans extension, avec le suffixe `/index` retiré automatiquement :

| Fichier | `entry.id` |
|---------|------------|
| `bretagne-2024/index.md` | `bretagne-2024` |
| `voyages/asie/tokyo-2024/index.md` | `voyages/asie/tokyo-2024` |

Les helpers (`getSeriesBySlug`, `getSeriesList`, `querySeries`) utilisaient déjà `entry.id` — aucune régression sur les slugs hiérarchiques.

---

## [0.5.0] — 2026-06-24

### Ajouté

- **`querySeries(options)`** — API de requête flexible : filtres `collection`, `tags` (ET-logique), `featured`, `exclude`, `published`, `draft` ; tri `date` / `title` / `random` ; pagination avec `limit` / `offset` (#DATA-003)
- **`getAllTags()`** — retourne tous les tags distincts avec leur fréquence (#DATA-005)
- **`getAllCollections()`** — retourne les collections parentes (premier segment du slug) avec leur nombre de séries (#DATA-005)
- **`getSeriesCover(slug, series?)`** — cover de fallback : première image alphabétique si `cover` absent du frontmatter (#MVP-004)
- **`serializeSeries(series)`** + type `SerializedSeries` — version JSON-safe pour Astro Islands (Date → ISO string) (#MVP-005)
- **`baseSeriesSchema(options?)`** — schéma de base sans `cover`, extensible via `.extend()` sans `SchemaContext` (#DATA-004)
- **`<SeriesMasonry>`** — layout masonry CSS columns, sans JS, `prefers-reduced-motion` (#FE-007)
- **`<SeriesMap>`** — carte SVG schématique depuis `iptc.gps`, marqueurs cliquables, fallback si aucune coordonnée (#FE-009)
- **`<SeriesFilter>`** — filtrage client-side par tags / date / lieu, événement DOM `hf:filter-change` pour intégration custom (#FE-010)
- **Champ `alt?`** dans `ImageMetadata` — propagé depuis `remoteImageSchema` et utilisé dans `SeriesLightbox` (#DATA-006)
- **Nouveaux champs de schéma** : `published` (défaut `true`), `alt_description`, `private` (défaut `false`), `download` (défaut `false`) ; `tags` devient `string[]` avec défaut `[]` (#DATA-002)
- **Routes catch-all** `[...slug]` — support des slugs hiérarchiques (`pays/ville/serie`) (#ARCH-003)
- **`getParentCollection(id)`** — extrait le premier segment d'un slug hiérarchique (#ARCH-003)
- **Cache singleton** `_seriesCache` — un seul appel `getCollection` par build SSG (#MVP-003)
- **Design tokens CSS** : `--hf-color-text-overlay`, `--hf-color-text-overlay-muted`, `--hf-color-btn-overlay-hover`, `--hf-map-*`, `--hf-filter-*`, `--hf-masonry-*` (#FE-006)
- **`docs/schema-extensibility.md`** — guide d'extension du schéma avec exemples (#DATA-004)

### Modifié

- `SeriesCard` : cover de fallback (première image) si `cover` absent ; garde `date instanceof Date` (#MVP-004)
- `SeriesLightbox` : swipe tactile `touchstart`/`touchend` (seuil 50px, `{ passive: true }`) ; `alt` de l'image utilisé si disponible ; valeurs hex remplacées par variables CSS (#FE-008, #FE-006)
- `seriesSchema()` délègue maintenant à `baseSeriesSchema().extend({ cover })` — aucun changement de comportement

### Corrigé

- `series.render()` → `render(series)` (API Astro 6) dans `series-page.astro`
- Garde `date instanceof Date` dans les routes et composants (`dateRequired: false` supporté)
- `getSeriesImages` passe `series` sur les pages ≥ 2 (mode distant CDN)

---

## [0.4.0] — 2026-06-06

### Changements cassants
- **Zod 3 n'est plus supporté** : la peer dependency `zod` passe de `^3.0.0 || ^4.0.0` à `^4.0.0`. Les sites consommateurs encore en zod 3 doivent migrer vers zod 4 avant de mettre à jour ce plugin.

### Modifié
- **Schéma modernisé pour zod 4** (équivalences fonctionnelles, aucun changement de comportement de validation) :
  - `iptcSchema` et `seriesSchema()` : `.passthrough()` → `z.looseObject()`
  - `remoteImageSchema.url` : `z.string().url()` → `z.url()`

### Corrigé
- **Build/typecheck cassés sur installation propre** : le callback de filtre dans `getSeriesList` (`getCollection('series', …)`) était inféré en `any` implicite sous `strict` (la collection `series` n'est pas définie côté plugin). Param typé explicitement `(entry: Series)`.

---

## [0.3.0] — 2026-05-23

### Ajouté
- **Conformité spec Hyperfocale v2.1** — schéma étendu sur `seriesCollection` (virtual module) et `seriesSchema()` :
  - `lang` : code ISO 639-1 de la langue de la série
  - `draft` : masqué en production si `true` (défaut `false`)
  - `featured` : mise en avant dans les listings (défaut `false`)
  - `tags` : tags éditoriaux libres, distincts de `iptc.keywords`
  - `iptc` : bloc structuré de métadonnées IPTC (`creator`, `credit`, `copyright`, `keywords`, `city`, `province`, `country`, `country_code`, `camera`, `lens`, `film`, `headline`, `instructions`, `source`, `gps`) + `.passthrough()` pour `iptc.custom.*`
  - `images` : mode distant — URLs CDN (format `{ url, alt?, width?, height? }`) à la place des fichiers `media/` locaux
  - `.passthrough()` racine : champs inconnus transmis sans erreur de validation
- **Mode distant** (`getSeriesImages`) : si `images[]` est présent dans le frontmatter, ces URLs sont retournées directement (priorité sur `media/`). Les deux modes sont mutuellement exclusifs par série.
- **Filtrage `draft`** (`getSeriesList`) : les séries `draft: true` sont exclues en production (toujours visibles en `DEV`).
- **Format `.tiff`** ajouté au glob `media/` dans `getSeriesImages`.
- **Normalisation slug** dans `getSeriesImages` : le suffixe `/index` est retiré pour compatibilité avec les collections legacy Astro (`type: 'content'`).

### Corrigé
- `series-detail.astro` et `series-page.astro` : `render()` migré vers l'API Astro moderne (`import { render } from 'astro:content'` à la place de `entry.render()`). Compatibilité assurée avec les content loaders Astro 5+.
- `getSeriesImages(slug, series?)` : le second argument `series` est maintenant passé depuis les routes pour activer le mode distant.

### Types exportés
- `SeriesSchemaOptions` — options de `seriesSchema()` (existe depuis 0.2.0, maintenant documenté)
- `SeriesDataOptionalDate` — variante sans `date` (inchangé)

---

## [0.2.0] — 2026-04-27

### Ajouté
- Option `collectionName` : permet de nommer la collection Astro Content (défaut : `'series'`).
  Utile pour des collections non-photo comme `brands-fr`, `products`, etc.
  La variable d'environnement `HYPERFOCALE_COLLECTION_NAME` est exposée au build.
- Option `dateRequired` : si `false`, le champ `date` du schéma devient optionnel (défaut : `true`).
  Rétrocompatible — les projets existants ne sont pas affectés.
- Type `SeriesDataOptionalDate` : variante de `SeriesData` exportée pour les collections sans date.
- `seriesSchema()` accepte un 2e paramètre `options: { dateRequired? }` pour l'extensibilité via `.extend()`.
- Tests unitaires pour `dateRequired: false` (4 nouveaux cas dans `schema.test.ts`).
- Logs intégration mis à jour : affiche `collection` en plus de `prefix` et `theme`.

### Cas d'usage motivant (Maison Léda)
Ces options ont été conçues pour des collections de marques (vins, spiritueux) qui ont :
un `nom`, un `texte` (markdown), un `logo`, des `images` et des `pdfs` — mais pas de `date`.
Voir `examples/demo-brands/` (à venir).

---

## [0.1.1] — 2026-04-24

### Corrigé
- Vulnérabilités devDep : `astro` devDep mis à jour vers `^6.1.6` (CVE XSS dans `define:vars`)
- Vulnérabilités devDep : `vitest` mis à jour de `^2.0.0` vers `^4.0.0` (CVE Vite path traversal + WebSocket)
- Script `prepare` ajouté pour garantir le build avant validation du champ `bin` lors de `npm publish`

### Modifié
- Package renommé en `@izo/hyperfocale` et publié sur GitHub Packages
- README entièrement réécrit : guide d'installation GitHub Packages, référence complète des composants, helpers, thème, schéma extensible
- `examples/demo-site` mis à jour pour utiliser `@izo/hyperfocale`
- Tous les imports dans la documentation propagés vers `@izo/hyperfocale`

### Ajouté
- Fichier `LICENSE` (MIT)
- Fichier `.npmrc` pour le registry GitHub Packages (`@izo:registry=https://npm.pkg.github.com`)
- Champs `repository`, `homepage`, `bugs` dans `package.json`

---

## [0.1.0] — 2026-04-24

### Ajouté
- Intégration Astro 6 : `defineIntegration`, options `prefix`, `pageSize`, `theme`
- Content Collection `series` avec schéma Zod (`title`, `date`, `description`, `cover`, `location`)
- Module virtuel `virtual:hyperfocale/collection` pour l'extensibilité du schéma
- Routes injectées : `/series/`, `/series/[slug]/`, `/series/[slug]/[page]/`
- Composants Astro : `SeriesCard`, `SeriesList`, `SeriesGallery`, `SeriesLightbox`
- Helpers TypeScript : `getSeriesList`, `getSeriesBySlug`, `getSeriesImages`, `paginateImages`
- Thème CSS avec custom properties `--hf-*` (light / dark / auto)
- CLI `npx hyperfocale init` — crée ou met à jour `src/content.config.ts` (idempotent)
- Build tsup : ESM + types `.d.ts`, hook de copie `.astro` et `.css`
- Suite de tests : 16 tests unitaires (schema + helpers) + 24 tests e2e (build statique Astro)
- Site exemple complet dans `examples/demo-site/`
