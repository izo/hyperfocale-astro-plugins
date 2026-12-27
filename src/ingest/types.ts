/**
 * Types du contrat d'ingestion (spec, « Couche 4 — Ingestion »).
 *
 * Tout ce qui est ici est de la donnée sérialisable : un snapshot écrit par
 * l'implémentation TypeScript doit se relire à l'identique par l'implémentation
 * Swift du CMS, et inversement. Les deux ne partagent aucun code — seulement ce
 * contrat et les fixtures de la spec.
 */

/** Classe d'une entrée (§4.3). */
export type EntryKind = 'content' | 'media' | 'derived' | 'other';

/** Toutes les classes, dans l'ordre de la règle de classification (§4.3). */
export const ENTRY_KINDS = ['derived', 'media', 'content', 'other'] as const satisfies readonly EntryKind[];

/**
 * État d'une entrée (§4.5).
 *
 * `placeholder` : le fichier existe côté provider mais ses octets ne sont pas
 * disponibles localement (iCloud Drive non téléchargé) — `entry-not-materialized`.
 * `conflict` : le provider signale un conflit de version (copie conflictuelle
 * Dropbox, versions concurrentes iCloud) — `entry-conflict`. L'un comme l'autre
 * bloque la publication, et l'entrée n'est jamais lue.
 */
export type EntryState = 'materialized' | 'placeholder' | 'conflict';

/**
 * Empreintes d'une entrée : `{ "<algorithme>": "<valeur>" }` (§4.4).
 *
 * Algorithmes enregistrés : `sha256` et `dropbox`, en hexadécimal minuscule.
 * Tout autre est préfixé `x-` (`x-etag`) : valeur opaque, comparable
 * seulement à elle-même.
 */
export type HashMap = Readonly<Record<string, string>>;

/** Une entrée de snapshot — un fichier, jamais un dossier (§4.5). */
export interface SnapshotEntry {
  /** Chemin POSIX relatif à la racine du corpus, NFC (§4.1). */
  readonly path: string;
  readonly kind: EntryKind;
  /** Taille en octets. */
  readonly size: number;
  /** Requis sauf `state: "placeholder"` ou `"conflict"`. */
  readonly hashes?: HashMap;
  /** Identifiant stable du provider, qui survit au renommage. Hors `id`. */
  readonly identity?: string;
  /** Informatif, hors `id`. */
  readonly modifiedAt?: string;
  /** Absent = `materialized`. */
  readonly state?: EntryState;
  /** Extensions : un écrivain n'invente de champ que sous le préfixe `x-`. */
  readonly [extension: `x-${string}`]: unknown;
}

/** Provenance d'un snapshot — opaque, hors `id` (§4.5). */
export interface SnapshotSource {
  readonly provider?: string;
  readonly revision?: string;
  readonly root?: string;
  readonly [extension: `x-${string}`]: unknown;
}

/** ContentSnapshot v1 (§4.5). */
export interface ContentSnapshot {
  readonly format: 'hyperfocale.snapshot';
  readonly version: 1;
  /** `sha256:<hex>` calculé (§4.6). */
  readonly id: string;
  /** ISO 8601 UTC, informatif, hors `id`. */
  readonly createdAt: string;
  /** `true` seulement si le listing a abouti sans erreur ni page manquante. */
  readonly complete: boolean;
  readonly source?: SnapshotSource;
  /** Triées dans l'ordre canonique (§4.1), chemins uniques. */
  readonly entries: readonly SnapshotEntry[];
  readonly [extension: `x-${string}`]: unknown;
}

/** Entrée présente des deux côtés dont le contenu a changé (§4.7). */
export interface ModifiedEntry {
  readonly path: string;
  readonly before: SnapshotEntry;
  readonly after: SnapshotEntry;
}

/** Entrée déplacée, par identité ou par contenu (§4.7). */
export interface MovedEntry {
  readonly from: string;
  readonly to: string;
  readonly before: SnapshotEntry;
  readonly after: SnapshotEntry;
  /** Contenu modifié en plus du déplacement (move par identité seulement). */
  readonly modified: boolean;
}

/** ContentChangeSet v1 (§4.7). */
export interface ContentChangeSet {
  readonly format: 'hyperfocale.changeset';
  readonly version: 1;
  readonly base: string | null;
  readonly target: string;
  readonly added: readonly SnapshotEntry[];
  readonly modified: readonly ModifiedEntry[];
  readonly deleted: readonly SnapshotEntry[];
  readonly moved: readonly MovedEntry[];
  readonly diagnostics: readonly Diagnostic[];
}

/** Sévérité d'un diagnostic (§4.10). */
export type Severity = 'error' | 'warning' | 'info';

/** Codes de diagnostic du contrat (§4.10) et de la garde de publication (§4.11). */
export type DiagnosticCode =
  | 'snapshot-invalid'
  | 'snapshot-version-unsupported'
  | 'snapshot-incomplete'
  | 'snapshot-empty'
  | 'snapshot-id-mismatch'
  | 'entry-invalid'
  | 'entry-path-invalid'
  | 'entry-kind-mismatch'
  | 'entry-path-collision'
  | 'entry-hash-missing'
  | 'entry-not-materialized'
  | 'entry-hash-mismatch'
  | 'entry-conflict'
  | 'entry-symlink'
  | 'roots-invalid'
  | 'entry-outside-roots'
  | 'segment-invalid'
  | 'index-name-invalid'
  | 'conflicted-copy'
  | 'slug-invalid'
  | 'media-nested'
  | 'media-orphan'
  | 'index-default-missing'
  | 'nesting-too-deep'
  | 'section-has-media'
  | 'frontmatter-missing'
  | 'frontmatter-invalid'
  | 'title-missing'
  | 'date-missing'
  | 'date-invalid'
  | 'type-invalid'
  | 'cover-not-found'
  | 'cover-not-image'
  | 'images-conflict'
  | 'images-json-invalid'
  | 'attachment-not-found'
  | 'embed-url-missing'
  | 'gps-precision-excessive'
  | 'attachment-active-content'
  | 'private-type-invalid'
  | 'private-key-suspect'
  | 'index-mdx-forbidden'
  | 'url-scheme-forbidden'
  | 'reference-unsafe'
  | 'hash-incomparable'
  | 'move-ambiguous'
  | 'guard-snapshot-incomplete'
  | 'guard-snapshot-empty'
  | 'guard-mass-deletion'
  | 'guard-mass-move'
  | 'guard-private-exposed'
  | 'guard-oversize'
  | 'guard-originals-excluded'
  // Contrôle propre à une implémentation ou à un consommateur (§4.10).
  | `x-${string}`;

/**
 * Diagnostic (§4.10). Deux implémentations sont conformes si elles rendent les
 * mêmes triplets `code` + `severity` + `path` — jamais `message`, texte libre.
 */
export interface Diagnostic {
  readonly code: DiagnosticCode;
  readonly severity: Severity;
  /** `""` pour un diagnostic qui porte sur le snapshot entier. */
  readonly path: string;
  readonly message: string;
  /** Règle de la spec invoquée (`§1.2`). */
  readonly rule?: string;
  /**
   * Champs propres à un code, normatifs pour lui seul (§4.10) : nombre
   * d'entrées et somme de leurs tailles pour `guard-originals-excluded`.
   */
  readonly count?: number;
  readonly bytes?: number;
}

/**
 * Capacités déclarées d'un provider (§4.8).
 *
 * Le pipeline ne DOIT jamais supposer une capacité absente : pas de webhook →
 * réconciliation périodique ; pas d'incrémental → listing complet.
 */
export interface ProviderCapabilities {
  readonly localRead: boolean;
  readonly localWrite: boolean;
  readonly remoteRead: boolean;
  readonly remoteWrite: boolean;
  readonly incrementalChanges: boolean;
  readonly stableIdentity: boolean;
  readonly serverWebhook: boolean;
  readonly clientChangeObservation: boolean;
  readonly materializationAware: boolean;
  readonly hashAlgorithms: readonly string[];
}

/** Ce qui a rendu un listing incomplet, pour le diagnostic humain. */
export interface ListingProblem {
  /** Chemin concerné, relatif à la racine (`''` pour la racine elle-même). */
  readonly path: string;
  readonly reason: string;
}

/** Résultat d'un listing complet d'un provider. */
export interface ProviderListing {
  readonly entries: readonly SnapshotEntry[];
  /** `false` dès qu'une erreur ou une page manquante a été rencontrée. */
  readonly complete: boolean;
  /** Motifs de l'incomplétude, quand le provider sait les nommer. */
  readonly problems?: readonly ListingProblem[];
  /**
   * Diagnostics produits à l'énumération, hors validation d'un snapshot : un
   * lien symbolique ignoré (`entry-symlink`, §4.0). Ils ne rendent pas le
   * listing incomplet.
   */
  readonly diagnostics?: readonly Diagnostic[];
  /** Point de reprise pour `changes()`, si le provider est incrémental. */
  readonly cursor?: string;
  /** Révision opaque de la source. */
  readonly revision?: string;
}

/**
 * Changements depuis un curseur.
 *
 * `deletions` : un chemin supprimé emporte lui-même **et tous ses descendants**.
 * `reset` : le curseur a expiré — seul un `list()` complet est interprétable,
 * jamais « tout a été supprimé ».
 */
export interface ProviderDelta {
  readonly upserts: readonly SnapshotEntry[];
  readonly deletions: readonly string[];
  readonly cursor: string;
  readonly reset?: boolean;
}

/** Options communes aux appels réseau d'un provider. */
export interface ProviderCallOptions {
  readonly signal?: AbortSignal;
}

/**
 * Contrat d'un provider de contenu — l'interface TypeScript de §4.0 et §4.8.
 *
 * Le provider alimente un snapshot filesystem : il ne remplace jamais le
 * Content Layer d'Astro, et aucune requête visiteur ne le contacte.
 */
export interface ContentProvider {
  readonly type: string;
  readonly capabilities: ProviderCapabilities;
  /** Listing complet. */
  list(opts?: ProviderCallOptions): Promise<ProviderListing>;
  /** Si `capabilities.incrementalChanges`. */
  changes?(cursor: string, opts?: ProviderCallOptions): Promise<ProviderDelta>;
  latestCursor?(opts?: ProviderCallOptions): Promise<string>;
  read(path: string, opts?: ProviderCallOptions): Promise<Uint8Array>;
  /** Si `capabilities.remoteWrite` ou `localWrite`. */
  write?(path: string, bytes: Uint8Array, opts?: ProviderCallOptions): Promise<SnapshotEntry>;
  remove?(path: string, opts?: ProviderCallOptions): Promise<void>;
  move?(from: string, to: string, opts?: ProviderCallOptions): Promise<void>;
}

/** Vocabulaire des états de publication (§4.9). */
export const PUBLICATION_STATES = [
  'sourceDirty',
  'sourceSynced',
  'snapshotPending',
  'validating',
  'publishing',
  'published',
  'failed',
  'conflict',
] as const;

/**
 * État de publication (§4.9). Transitions permises : `isPublicationTransition`
 * — amorçage vers `sourceDirty`, ou vers `sourceSynced` pour un pipeline mis en
 * service sur une production déjà publiée.
 */
export type PublicationState = (typeof PUBLICATION_STATES)[number];

/** Enregistrement d'état de publication (§4.9). */
export interface PublicationRecord {
  readonly format: 'hyperfocale.publication';
  readonly version: 1;
  readonly state: PublicationState;
  readonly sourceProvider?: string;
  readonly sourceRevision?: string;
  /** `sha256:…` du snapshot concerné. */
  readonly snapshot?: string;
  /** Défini par le consumer (commit git, par exemple). */
  readonly publishedRevision?: string;
  readonly updatedAt: string;
  readonly error?: { readonly code: string; readonly message: string };
}

/** Lecture des octets d'une entrée par son chemin. */
export type ReadFn = (path: string) => Promise<Uint8Array | string>;
