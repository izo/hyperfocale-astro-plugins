/**
 * `@regrets/hyperfocale/ingest` — contrat d'ingestion (spec, « Couche 4 »).
 *
 * Agnostique du runtime : WebCrypto et `fetch`, aucun module `node:*`. S'importe
 * aussi bien dans un script Node que dans un Worker. N'est jamais chargé par
 * l'intégration Astro : un provider alimente un dossier, et c'est ce dossier
 * que lit le Content Layer.
 */

export type {
  ContentChangeSet,
  ContentProvider,
  ContentSnapshot,
  Diagnostic,
  DiagnosticCode,
  EntryKind,
  EntryState,
  HashMap,
  ListingProblem,
  ModifiedEntry,
  MovedEntry,
  ProviderCallOptions,
  ProviderCapabilities,
  ProviderDelta,
  ProviderListing,
  PublicationRecord,
  PublicationState,
  ReadFn,
  Severity,
  SnapshotEntry,
  SnapshotSource,
} from './types.js';
export { ENTRY_KINDS, PUBLICATION_STATES } from './types.js';
export { isPublicationTransition } from './publication.js';

export {
  ACTIVE_CONTENT_EXTENSIONS,
  classifyPath,
  collisionKey,
  compareCanonical,
  IMAGE_EXTENSIONS,
  isActiveContentPath,
  isExcluded,
  isForbiddenIndexFile,
  isImagePath,
  isIndexFile,
  isOriginalEntry,
  isOriginalPath,
  isResponsePath,
  normalizePath,
  ORIGINAL_EXTENSIONS,
  referenceProblem,
  RESPONSES_DIR,
  urlFieldProblem,
} from './paths.js';
export type { ExclusionRule, NormalizedPath, UrlFieldOptions, UrlFieldProblem } from './paths.js';

export { ResponsePathError, ResponseWriteUnsupportedError, writeResponse } from './responses.js';

export {
  DROPBOX_BLOCK_SIZE,
  commonHashAlgorithm,
  compareEntryContent,
  computeSnapshotId,
  dropboxContentHash,
  sha256Hex,
  toHex,
  verifyEntryBytes,
} from './hash.js';
export type { ContentComparison } from './hash.js';

export { CursorResetError, SnapshotFormatError, applyDelta, createSnapshot, parseSnapshot, publishable } from './snapshot.js';
export type { CreateSnapshotOptions, SnapshotFormatErrorCode } from './snapshot.js';

export { CORPUS_CONFIG_FILE, ROOT_KINDS, isReservedName, parseCorpusConfig, rootOfPath } from './roots.js';
export type { CorpusConfig, CorpusConfigResult, CorpusRoot, RootKind } from './roots.js';
export { diffSnapshots } from './diff.js';
export { validateSnapshot } from './validate.js';
export type { ValidateSnapshotOptions, ValidationRoot } from './validate.js';
export { DEFAULT_GUARD_POLICY, guardChangeSet, resolveGuardPolicy } from './guard.js';
export type { GuardOptions, GuardPolicy, GuardSide, ResolvedGuardPolicy } from './guard.js';
export { summarizeChangeSet } from './summary.js';
export type { ChangeSetSummary, MovedSeries } from './summary.js';
export { buildImagesManifest } from './manifest.js';
export type { BuildImagesManifestOptions, ImagesManifest, ImagesManifestEntry } from './manifest.js';
export { buildSeriesImagesManifest, declaresImages } from './series-manifest.js';
export type { BuildSeriesImagesManifestOptions } from './series-manifest.js';
export { waitForQuiescence } from './quiescence.js';
export { memoizeRead } from './concurrency.js';
export type { QuiescenceOptions, QuiescenceResult } from './quiescence.js';
export { parseFrontmatter } from './frontmatter.js';
export type { FrontmatterResult } from './frontmatter.js';
export {
  MAX_EXPANDED_TEXT,
  MAX_NESTING_DEPTH,
  MAX_NODES,
  MAX_READ_BYTES,
  exceedsReadBytes,
  jsonExceedsDepth,
  measureStructure,
} from './bounds.js';
export type { BoundViolation, MeasureOptions } from './bounds.js';
