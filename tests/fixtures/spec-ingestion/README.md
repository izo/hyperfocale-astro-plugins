# Fixtures de conformité — Couche 4 (Ingestion)

Corpus de conformité **cross-language** de la couche 4 de `spec-hyperfocale.md` (§4.1 à §4.12), et des racines du corpus (§1.13). Toute implémentation du contrat d'ingestion — plugin TypeScript `@regrets/hyperfocale`, CMS Swift, outil tiers — DOIT produire exactement les résultats attendus ici. Ces fichiers sont normatifs au même titre que la prose : en cas de désaccord entre une fixture et le texte, c'est un défaut de la spec, à remonter sur [izo/hyperfocale-spec](https://github.com/izo/hyperfocale-spec/issues) avant tout code divergent.

Un consommateur copie ce dossier à une **ref git épinglée** (commit ou tag) et parcourt toutes les fixtures dans ses tests. Toute évolution du contrat met à jour les fixtures dans la même PR que la prose (epic [#23](https://github.com/izo/hyperfocale-spec/issues/23)).

## Arborescence

```
fixtures/ingestion/
├── README.md
├── corpora/<nom>/…            corpus filesystem d'entrée
├── snapshots/<nom>.json       snapshot attendu de corpora/<nom>
├── publishable/<cas>.json     projection publiable attendue d'un snapshot (originaux retirés)
├── validation/<cas>.json      diagnostics attendus de la validation
├── diff/<cas>.json            ContentChangeSet attendu entre deux snapshots
├── guard/<cas>.json           diagnostics attendus de la garde de publication
├── snapshot-id/<cas>.json     identifiant attendu d'une liste d'entrées
├── paths/<cas>.json           normalisation, validité, exclusion, classification, collisions
├── providers/<cas>.json       comportement d'un provider filesystem à l'énumération (liens symboliques, dossiers non publiés, dossier de retour, marqueur iCloud)
├── roots/<cas>.json           hyperfocale.json : lecture, dossiers écartés, noms et emplacement à l'écriture (§1.13)
└── hashes/vectors.json        vecteurs de hash sha256 et dropbox
```

## Conventions communes

- **Encodage** : tous les fichiers sont en UTF-8. Les fichiers JSON sont comparés **après parsing**, jamais textuellement (ordre des clés et indentation libres).
- **Octets exacts** : `fixtures/.gitattributes` désactive toute conversion de fin de ligne. Un checkout qui réécrirait `\n` en `\r\n` changerait les hashes attendus.
- **Échappement** : les fixtures `paths/`, `snapshot-id/` et `validation/entry-path-*.json` écrivent tout caractère non ASCII en `\uXXXX`, pour qu'une forme NFD, un homoglyphe (Α grec, K Kelvin) ou un caractère de contrôle restent visibles. Le parsing JSON rend les mêmes chaînes.
- **Ordre canonique** : tri par la séquence d'octets **UTF-8** du chemin (§4.1) — ni UTF-16, ni collation locale.
- **Diagnostics** : on compare le triplet **`code` + `severity` + `path`**, jamais `message` ni `rule` — plus les champs propres à un code quand la spec en définit (`count` et `bytes` de `guard-originals-excluded`, §4.11). Les listes attendues sont triées par `path` (ordre canonique) puis par `code` (ordre des octets), et ne contiennent jamais deux fois le même couple `(code, path)`. Un diagnostic qui porte sur le snapshot entier a pour `path` la chaîne vide `""`.

## Formats

### `corpora/<nom>/`

Arborescence d'entrée. Un provider filesystem la parcourt récursivement ; chaque fichier devient une entrée dont le chemin est relatif à `corpora/<nom>/`, en POSIX, normalisé NFC, exclusions §4.2 appliquées. Les médias sont de petits fichiers de quelques octets : l'extension suffit à la classification, le contenu (le chemin du fichier suivi de `\n`) ne sert qu'à rendre chaque hash unique. `corpora/attachments/…/media/notes.txt` est volontairement vide (0 octet). Dans `corpora/originals/`, les deux `.RAF` répètent cette ligne 16 fois : un original pèse plus lourd que les images publiées, ce que `guard/originals.json` exploite.

| Corpus | Ce qu'il couvre | Diagnostics attendus |
|---|---|---|
| `minimal` | une série canonique | aucun |
| `nested` | sections §1.10 (dont la racine du corpus), section dans une section, rangement profond §1.2, conteneur §1.8 dont la couverture traverse une sous-série | aucun |
| `i18n` | `index.md` + `index.en.md` + `index.pt-BR.md` ; `index.english.md` n'est pas un fichier index | aucun |
| `manifest` | couverture trouvée dans `images.json` par suffixe (chemin absolu au site) et par résolution (chemin relatif) ; manifeste + médias locaux | aucun |
| `attachments` | documents joints §1.9, fichier vide | aucun |
| `embeds` | contenus embarqués §1.11, plateforme inconnue, poster en couverture | aucun |
| `originals` | dossier de travail (ex-profil `project` G.12, repris par Hyperfocus) : RAW `.RAF`, sidecars `.xmp`, JPEG de l'appareil (extensions en majuscules), devis PDF | aucun |
| `responses` | dossier de retour `_responses/` à la racine du corpus (§4.2, v2.18) : `poll.json` et son rendu `poll.md` n'entrent pas au snapshot, qui ne compte que les trois fichiers de la série ; la série porte `private: true` et un bloc `delivery:` (G.13), que la couche 4 ne valide pas | aucun |
| `roots` | racines de validation (`validation/roots.json`, `validation/roots-default.json`) | selon la racine |
| `galleries` | racines déclarées par `hyperfocale.json` (`series`, `pages`, `other`) et dossiers en `_` (§1.13, §4.2) | aucun |
| `security-roots` | contrôles de sécurité *(v2.20, §4.10)* sur tout ce qui est publié : racines `pages` et `other`, `.md` de page qui n'est pas un index (`pages/bio.md`), `media/index.md` lu sous `pages` seulement, `index.mdx` et média actif hors racines, `images.json`, dossier écarté qui n'en reçoit aucun | ceux de `validation/security-roots.json` |
| `conflicted-copy-folder` | dossier de série en copie de conflit (`voyage 2/`) | `conflicted-copy` + `slug-invalid` |
| `invalid-<code>` | un corpus par diagnostic de validation `error` ou `warning` qui dépend du contenu | exactement `<code>` |
| `cover-cumulative` | `cover` relatif vers un document joint absent : deux diagnostics sur le même fichier | `cover-not-found` + `cover-not-image` |
| `container-section` | conteneur dont les sous-séries passent par un rangement (`lots/`) et par une page de section (`rubrique/`) : transparents, parent = le conteneur | aucun |
| `nesting-through-section` | conteneur → section → sous-série → série : la section ne compte pas, la série sous la sous-série est trop profonde | `nesting-too-deep` |
| `edge-bom` | `index.md` précédé d'un BOM UTF-8 | aucun |
| `edge-crlf` | frontmatter et body en `\r\n` | aucun |
| `edge-duplicate-key` | clé YAML dupliquée (`title` deux fois) | `frontmatter-invalid` |
| `edge-utf8-invalid` | octets `ff fe c3 28` dans le body (corpus sur disque : inexprimable en JSON) | `frontmatter-invalid` |
| `edge-date-time` | dates valides avec heure et fuseau (`+02:00`, `Z`, fraction, `-05:30`), 29 février bissextile | aucun |
| `edge-date-hour24` | `T24:00:00Z` : l'heure 24 est invalide | `date-invalid` |

### `snapshots/<nom>.json`

Snapshot attendu de `corpora/<nom>` (§4.5) : `createdAt` figé à `1970-01-01T00:00:00.000Z`, `complete: true`, pas de `source`, hashes `sha256` **et** `dropbox`, ni `identity`, ni `modifiedAt`, ni `state` (valeur par défaut).

Comparaison : `format`, `version`, `id`, `complete`, et pour chaque entrée `path`, `kind`, `size`, `hashes`. `createdAt` et les champs informatifs ajoutés par une implémentation (`modifiedAt`…) sont ignorés. L'`id` dépend des algorithmes présents : une implémentation qui calcule d'autres algorithmes compare sur `sha256` + `dropbox` seuls.

### `publishable/<cas>.json`

```json
{ "description": "…", "corpus": "<nom>", "expected": <snapshot> }
```

Projection publiable (§4.11) : le snapshot **sans `source`** et sans ses entrées originales, `id` recalculé. L'entrée est `snapshots/<corpus>.json`, ou un `snapshot` donné inline à la place de `corpus`. Comparaison : comme pour `snapshots/` — `format`, `version`, `id`, `complete`, et pour chaque entrée `path`, `kind`, `size`, `hashes` —, plus l'**absence** de `source` dans la projection.

| Cas | Ce qu'il couvre |
|---|---|
| `originals` | dossier de travail : `.RAF` et `.xmp` retirés, JPEG, devis et `index.md` gardés |
| `no-originals` | snapshot sans original (`minimal`) : la projection est le snapshot lui-même, même `id` |
| `source-removed` | snapshot qui porte `source` (provider, révision, racine) : la projection ne la garde pas ; `identity` des entrées conservée |
| `originals-single-hash` | originaux (`.RAF`, `.xmp`) qui ne portent qu'un seul algorithme (§4.4, *Coût et cache*) : retirés, `id` recalculé sur les entrées restantes |
| `extensions` | casse ignorée (`.RAF`, `.Dng`, `.XMP`), dernier point seul (`.jpg.cr3` original, `.raf.jpg` image), fichier sans extension, entrées `other` à extension d'original gardées |

### `validation/<cas>.json`

```json
{ "description": "…", "corpus": "<nom>", "roots": [{ "path": "", "dateRequired": true }], "expected": [ { "code", "severity", "path" } ] }
```

- Avec `corpus` : le snapshot validé est `snapshots/<corpus>.json`, et `read(path)` rend les octets de `corpora/<corpus>/<path>`.
- Avec `snapshot` + `files` (au lieu de `corpus`) : le snapshot est donné inline, et `read(path)` rend les octets UTF-8 de `files[path]`. Ces octets correspondent au hash de l'entrée, sauf dans `validation/entry-hash-mismatch.json`, qui teste précisément l'écart. `files` contient tout ce que la validation a le droit de lire ; une lecture hors de `files` est un défaut d'implémentation (par exemple lire un fichier `placeholder`). Cette forme couvre les diagnostics qui ne dépendent que du snapshot (`snapshot-*`, `entry-*`) et le cas de collision de casse.
- `roots` est toujours explicite, même quand c'est la racine par défaut — **sauf** quand le corpus porte un `hyperfocale.json` *(v2.20)* : `roots` est alors absent, et l'implémentation tire ses racines du fichier, sans aucune racine configurée. Seule exception : `validation/security-roots-configured.json`, qui configure des racines par-dessus le fichier.

### `diff/<cas>.json`

```json
{ "description": "…", "base": <snapshot | null>, "target": <snapshot>, "expected": <ContentChangeSet> }
```

Comparaison : `format`, `version`, `base`, `target` à l'identique ; `added`, `modified`, `deleted`, `moved` égaux en profondeur, dans l'ordre (§4.7, règle 6), les entrées étant comparées comme objets JSON complets (`identity` et `modifiedAt` compris) ; `diagnostics` par `code` + `severity` + `path`.

**Propriété de recomposition** (§4.8, *snapshot reconstruit depuis un état*) : pour toute fixture avec `base` non nul, `apply(base, expected)` — les entrées de `base`, moins les `deleted`, les `before` des `moved` et des `modified`, plus les `added` et les `after` des `moved` et des `modified`, triées dans l'ordre canonique — redonne exactement les entrées de `target`. Seules `hash-preference` et `provider-change` ne se comparent que sur `path`, `kind` et `size` : une entrée jugée inchangée garde sa version de `base`, y compris quand un algorithme que la comparaison n'a pas retenu diverge ou n'existe que d'un côté, et sans égard à `identity`.

### `guard/<cas>.json`

```json
{ "description": "…", "base": <snapshot | null>, "target": <snapshot>, "changeSet": <ContentChangeSet>,
  "files": { "base": { "<chemin>": "<texte>" }, "target": { … } }, "roots": [ { "path", "kind" } ], "policy": { … }, "expected": [ { "code", "severity", "path" } ] }
```

`roots` *(v2.20, facultatif)* : les racines déclarées, celles du `hyperfocale.json` de `target`. Présent, il se passe à la garde et à la projection : `changeSet` est le diff de `base` vers `publishable(target)`, dossiers hors racines écartés.

`changeSet` est le diff de `base` vers `publishable(target)`, fourni pour tester la garde indépendamment du diff (il est égal à ce que produit §4.7 ; sans original dans `target`, c'est le diff vers `target` lui-même). `read(côté, chemin)` rend les octets UTF-8 de `files[côté][chemin]` ; une lecture hors de `files` est un défaut d'implémentation. Ces octets correspondent au hash de l'entrée, sauf `series/divergente-2024/index.md` côté `base` dans `guard/private-fail-closed.json`, qui teste précisément l'écart. `policy` est toujours explicite : un seuil absent prend son défaut (§4.11, *v2.17*), si bien que les fixtures qui ne testent pas les défauts désactivent les seuils par `null` (`"maxFileBytes": null`…). `guard/defaults-*.json` testent les défauts, avec `policy: {}`. Comparaison des diagnostics : comme pour `validation/`.

### `snapshot-id/<cas>.json`

```json
{ "description": "…", "entries": [ … ], "expectedCanonical": "<chaîne L>", "expectedId": "sha256:…" }
```

`entries` peut être dans un ordre quelconque : le calcul trie. `expectedCanonical` est la chaîne `L` de §4.6, fournie pour le débogage ; seule `expectedId` est normative.

### `paths/<cas>.json`

```json
{ "description": "…", "input": ["…"], "expected": [ { "path", "valid", "kind", "excluded" } ], "collisions": ["…"] }
```

Pour chaque chaîne de `input`, dans le même ordre :

- `path` = forme NFC de l'entrée (la normalisation ne corrige rien d'autre : un `/` initial reste un `/` initial) ;
- `valid` = conformité syntaxique de `path` à §4.1 ;
- `excluded` = `path` relève d'une exclusion §4.2 ;
- `kind` = classification §4.3 si `valid` et non `excluded`, sinon `null`.

`valid` et `excluded` sont **indépendants** : un segment `..` rend un chemin invalide *et* exclu (il commence par un point). Un outil d'ingestion applique d'abord l'exclusion — l'entrée disparaît sans diagnostic —, puis la validité : un chemin non exclu et invalide produit `entry-path-invalid`. Dans un snapshot, une entrée DOIT être `valid` et non `excluded` (§4.5).

`paths/responses.json` *(v2.18)* couvre le dossier réservé `_responses/` (§4.2) : exclu quand il est le **premier segment** du chemin, comparé après minuscule simple (`_Responses`, `_RESPONSES`). Depuis la v2.20, plus bas dans l'arborescence (`a/_responses/x`) ou sous un autre nom (`_responsesX`, `_sondages`), il est exclu comme tout dossier en `_` ; `paths/folders.json` couvre cette règle et `node_modules`, `__MACOSX`.

`collisions` : parmi les chemins de `expected` valides et non exclus, triés dans l'ordre canonique, chaque chemin qui suit le premier de son groupe de collision (égalité après NFC puis minuscule simple, §4.1), sans doublon, dans l'ordre canonique. C'est l'ensemble des chemins qui recevraient `entry-path-collision`.

### `providers/<cas>.json`

```json
{ "description": "…", "outside": [ { "path", "content" } ], "files": [ { "path", "content" } ],
  "symlinks": [ { "path", "target" } ],
  "expected": { "entries": ["…"], "placeholders": ["…"], "diagnostics": [ { "code", "severity", "path" } ] } }
```

Un provider filesystem se teste sur un arbre que **le test crée** : un dépôt Git, une archive ou un checkout Windows ne conservent pas les liens symboliques de façon portable, et la fixture mentirait, comme pour les collisions de casse (voir plus bas). Le test crée, dans un dossier temporaire `T`, le corpus dans `T/corpus/` (`files`, chemins relatifs, contenu UTF-8), les fichiers de `outside` dans `T/outside/`, puis chaque lien de `symlinks` au chemin `path` (relatif au corpus) avec la cible `target` **écrite telle quelle** (relative au dossier du lien). Il énumère `T/corpus/` avec son provider. `expected.entries` est la liste, triée dans l'ordre canonique, des chemins qui entrent au snapshot ; `expected.diagnostics` les diagnostics du provider, comparés comme ceux de `validation/` (`code` + `severity` + `path`, triés). `expected.placeholders` *(v2.19, facultatif)* liste, dans le même ordre, ceux des `entries` qui sont en `state: "placeholder"` ; les autres sont matérialisées. Absent, aucune entrée n'est un `placeholder`. Les marqueurs `.<nom>.icloud` des fixtures sont de faux fichiers : leur matérialisation ne peut qu'échouer, et le test ne l'attend pas. Une plateforme qui ne peut pas créer de lien symbolique saute le cas et le dit — sauf s'il n'en déclare aucun (`symlinks: []`), auquel cas il tourne partout.

| Cas | Ce qu'il couvre |
|---|---|
| `symlink` | liens symboliques : jamais suivis, signalés par `entry-symlink` (§4.0) |
| `responses` | dossier de retour *(v2.18)* : rien de ce qui se trouve sous `_responses/` à la racine n'est énuméré, casse comprise, sans diagnostic ; `series/…/_responses/` et `_responses-2025/` ne le sont pas davantage depuis la v2.20 (§4.2) |
| `folders` | dossiers non publiés *(v2.20)* : rien sous un dossier en `_`, `node_modules` ou `__MACOSX` ; un fichier `_note.md` est énuméré (§4.2) |
| `icloud` | marqueur `.<nom>.icloud` *(v2.19)* : lu comme `<nom>` en `placeholder` avant les exclusions ; un chemin traduit exclu le reste ; `<nom>` présent l'emporte sur son marqueur (§4.8) |

### `roots/<cas>.json`

`file` est partout le **texte** du `hyperfocale.json` posé à la racine du corpus, `null` s'il est absent.

- `declaration.json` — `cases: [ { "name", "file", "expected" } ]`. `expected.status` vaut `absent`, `invalid` (la lecture produit `roots-invalid`) ou `declared`, avec `roots` (`path`, `kind`) et `reserved`.
- `outside.json` — `{ "file", "paths", "expected": { "flagged", "published" } }` : `flagged`, les fichiers index signalés `entry-outside-roots` ; `published`, les chemins que garde la projection publiable (§4.11).
- `writing.json` — pour les outils qui **écrivent** ; une implémentation d'ingestion les ignore. `names: [ { "name", "reserved", "existing", "expected" } ]` : le nom de dossier créé pour le nom voulu. `locations: [ { "name", "file", "series", "sections", "expected" } ]` : `series` et `sections` sont les dossiers de séries et de rubriques existants ; `expected` vaut `{ "under": "<dossier>" }` (créer là), `{ "choose": [ … ] }` (demander laquelle), `{ "refused": true }` (ne rien créer) ou `{ "free": true }` (rien n'est imposé).

### `hashes/vectors.json`

**`hashes/vectors.json` fait foi** pour les vecteurs `sha256` et `dropbox` (§4.4) ; ce README n'en recopie aucune valeur. `input.utf8` désigne les octets UTF-8 d'une chaîne ; `input.repeat` désigne `count` fois l'octet `byte`. Les vecteurs couvrent le fichier vide, `abc`, un bloc Dropbox plein (4 194 304 octets nuls), un bloc plein plus un octet, **5 000 000 octets nuls** et deux blocs pleins. **Aucun fichier de plus de 4 Mio n'est versionné** : les vecteurs multi-blocs se génèrent.

Le hash `dropbox` d'un fichier vide est le SHA-256 de la chaîne vide (aucun bloc) : il est égal à son `sha256`. Pour un fichier non vide d'au plus un bloc, `dropbox` = SHA-256 du digest **binaire** SHA-256 du contenu — jamais du digest hexadécimal.

## Prérequis d'une implémentation conforme

Toute implémentation conforme DOIT savoir calculer `sha256` **et** `dropbox` : les snapshots des fixtures portent les deux, et leurs `id` en dépendent. Une ingestion réelle n'a pas à les calculer partout : une seule lecture suffit pour les deux, un cache de hash est admis et un original peut n'en porter qu'un seul (§4.4, *Coût et cache*). Aucune fixture ne teste le cache : il ne change aucun résultat, c'est le même snapshot. Elle compare et trie les chemins sur leurs octets UTF-8 (ou leurs points de code) — en Swift, sur `unicodeScalars` ou `utf8`, jamais sur `String`, dont `==` identifie les formes NFC et NFD (§4.1).

## Pourquoi il n'y a pas de corpus `collision` sur disque

Deux fichiers qui ne diffèrent que par la casse ne peuvent pas coexister sur un volume insensible à la casse — APFS et HFS+ dans leur configuration par défaut, NTFS, et Dropbox lui-même. Versionné, un tel corpus serait fusionné en silence au checkout sur macOS ou Windows, et la fixture mentirait. La collision est donc exprimée sans disque :

- `paths/collision.json` — casse ASCII, équivalence NFC, et les points de code où minuscule simple et minuscule complète divergent (`İ`, sigma final) ;
- `validation/entry-path-collision.json` — snapshot inline, diagnostic `entry-path-collision`.

Pour la même raison, aucun corpus ne contient deux noms égaux après repli de casse, ni de nom de fichier non ASCII : la normalisation NFC se teste dans `paths/` et `snapshot-id/`, pas au travers d'un système de fichiers qui normalise lui-même.

## Couverture des diagnostics

| Code | Fixture |
|---|---|
| `snapshot-invalid` | `validation/snapshot-invalid-format.json`, `validation/snapshot-invalid-complete.json`, `validation/snapshot-invalid-entries.json` |
| `snapshot-version-unsupported` | `validation/snapshot-version-unsupported.json` |
| `snapshot-id-mismatch` | `validation/snapshot-id-mismatch.json` |
| `snapshot-incomplete` | `validation/snapshot-incomplete.json` |
| `snapshot-empty` | `validation/snapshot-empty.json`, `validation/snapshot-empty-no-content.json` |
| `entry-invalid` | `validation/entry-invalid.json` |
| `entry-path-invalid` | `validation/entry-path-invalid.json`, `validation/responses-in-snapshot.json` (entrée sous `_responses/`, exclue par défaut depuis la v2.18) |
| `entry-path-collision` | `validation/entry-path-collision.json` |
| `entry-kind-mismatch` | `validation/entry-kind-mismatch.json` |
| `entry-hash-missing` | `validation/entry-hash-missing.json` |
| `entry-not-materialized` | `validation/entry-not-materialized.json` |
| `entry-conflict` | `validation/entry-conflict.json` |
| `entry-hash-mismatch` | `validation/entry-hash-mismatch.json` |
| `slug-invalid` … `url-scheme-forbidden` | `validation/invalid-<code>.json` (corpus `invalid-<code>`), plus `validation/roots-default.json` — sauf `entry-symlink` |
| `entry-symlink` | `providers/symlink.json` (diagnostic du provider à l'énumération, non de la validation d'un snapshot) |
| `roots-invalid`, `entry-outside-roots`, `segment-invalid`, `index-name-invalid`, `conflicted-copy` *(v2.20)* | `validation/invalid-<code>.json` ; `validation/galleries.json` (corpus à racines sain), `validation/security-roots.json` et `validation/security-roots-configured.json` (contrôles de sécurité hors des racines jugées), `validation/conflicted-copy-folder.json`, `roots/declaration.json`, `roots/outside.json` |
| `cover-not-image`, `attachment-not-found` vers un original | `validation/originals-references.json` (snapshot inline) ; `validation/originals.json` vérifie qu'un dossier de travail sain n'en produit aucun |
| `hash-incomparable` | `diff/incomparable.json` |
| NFC et casse d'une référence relative (§4.10, règles 9 et 10) | `validation/references-nfc-case.json` (snapshot inline, chemins non ASCII en `\uXXXX`) |
| `move-ambiguous` | `diff/ambiguous.json` |

| Garde (§4.11) | Fixture |
|---|---|
| `guard-mass-deletion` | `guard/mass-deletion-series.json` (séries), `guard/mass-deletion-media.json` (ratio de médias), `guard/roots-deletion.json` (séries écartées par les racines, encore dans `target`) |
| `guard-mass-move` | `guard/mass-move.json` |
| `guard-private-exposed` | `guard/private-exposed.json`, `guard/private-fail-closed.json` (fail-closed côté `base` : octets divergents, `placeholder`, frontmatter illisible), `guard/private-type-changed.json` (`private` devenu chaîne, `yes`, entier ou clé `Private` dans `target`) |
| `guard-snapshot-incomplete`, `guard-snapshot-empty`, `guard-oversize` | `guard/always-active.json` ; `guard/roots-empty.json` (`guard-snapshot-empty` sur `publishable(target)`), `guard/roots-empty-pages.json` (tous les dossiers porteurs écartés, une page survit) |
| `guard-originals-excluded` | `guard/originals.json` (`count` et `bytes` comparés ; `.RAF` au-delà de `maxFileBytes.media` sans `guard-oversize`, puisqu'ils ne sont pas publiés) |

Chaque fixture de garde fixe sa `policy` : les seuils réels appartiennent au consommateur.

| Défauts de §4.11 | Fixture |
|---|---|
| `maxDeletedSeries` (10) | `guard/defaults-mass-deletion.json` |
| `maxMovedSeries` (10) | `guard/defaults-mass-move.json` |
| `maxFileBytes` : `content` et `derived` à 1 Mio, aucun plafond pour `media` et `other` ; désactivation par `null` | `guard/defaults-oversize.json`, `guard/defaults-disabled.json` |

| Bornes de lecture (§1.12) | Fixture |
|---|---|
| Alias exponentiels, profondeur 32 / 33, fichier de plus de 1 Mio (jamais lu), JSON à 33 niveaux | `validation/frontmatter-limits.json` (snapshot inline ; les deux fichiers de plus de 1 Mio sont déclarés par leur `size` et n'ont aucune entrée dans `files`) |

| Dossier de retour `_responses/` (§4.2, v2.18) | Fixture |
|---|---|
| Exclusion par le chemin : racine seulement, casse ignorée | `paths/responses.json` |
| Absent du snapshot d'un corpus qui en porte un, sans diagnostic | corpus `responses`, `snapshots/responses.json`, `validation/responses.json` |
| Non énuméré par un provider filesystem | `providers/responses.json` |
| Présent dans un snapshot : `entry-path-invalid` (comme tout dossier en `_`) | `validation/responses-in-snapshot.json` |

Aucune famille de fixtures ne décrit un lot de changements d'un provider (§4.8) : qu'un lot ne portant que des chemins sous `_responses/` ne change rien découle de l'exclusion — ces chemins n'entrent dans aucun snapshot, donc deux listings pris avant et après une écriture de retour ont le même `id`, et leur diff est vide (`diff/idempotence.json`). Le document de réponse lui-même (`poll.json`, G.13) n'est validé par aucune fixture : la couche 4 ne le lit pas.

## Diffs couverts

`initial` (base `null`), `added`, `modified`, `deleted`, `moved-identity` (l'identité résout ce que le contenu laisserait ambigu), `moved-content`, `moved-and-modified`, `moved-identity-resized` (move par identité sans algorithme commun, taille ou `kind` changé : pas de `hash-incomparable`), `ambiguous`, `ambiguous-one-to-two` (1 supprimé : 2 ajoutés), `identity-duplicated` (identité portée par deux entrées : pas de move par identité), `provider-change` (nouvelle source qui partage `dropbox` : changeset vide malgré un autre `id` et la perte d'`identity`), `incomparable` (changement de provider, taille différente, move par identité sans algorithme commun), `hash-preference` (sha256 > dropbox > `x-*` alphabétique), `mixed-algorithms` (algorithmes différents d'une paire : le premier commun décide, jamais un index sur une clé unique ; ambiguïté par deux algorithmes), `rename-series-folder` (N moves), `idempotence` (`diff(S, S)` vide, entrée `placeholder` comprise).

## Provenance des valeurs attendues

Les hashes, identifiants, changesets et diagnostics ont été calculés par un script jetable qui implémente la couche 4 (non versionné : ce dépôt ne contient aucun code). Chaque résultat a été confronté à une attente écrite à la main avant écriture, puis recoupé par des implémentations indépendantes : `shasum` + `xxd` pour les vecteurs de hash, un second calcul en Python pour tous les `id` de snapshot et toutes les chaînes canoniques.
