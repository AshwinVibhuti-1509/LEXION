# RELEASE NOTES — LEXION 1.0.0-rc.3 (Mandate III M08–M09)

## 1.0.0-rc.3 — M09

- Peach & Rose Premium Studio redesign across extension and Laboratory.
- Corrective evidence for loopback redirects, text-node selection, Ollama
  discovery/configuration, response budgets, privacy and speech races.
- 22 Vitest files / 213 tests and 21 Chromium browser tests pass.
- Security, isolated mutation, performance, capability-probe and clean-handoff
  evidence added.
- LEX-D002, LEX-D003 and LEX-D004 remain open as documented limitations.

> **Release:** 0.7.0 — "Peach & Rose Edition" · **Date:** 2026-12-24 · **Status:** LEX-M07 consolidated engineering
> handoff build (not published, not deployed, no store listing or signing).

## Highlights

- **Hardened baseline (M04-R2):** shared `DomVisibility` privacy contract across extraction/context/analysis paths
  (LEX-D008), explicit extraction budgets/cancellation/bounded async extraction (LEX-D006), and dependency governance
  with classified inventory, CycloneDX 1.5 SBOM, live vulnerability scan, licence review and bundled third-party
  notices (LEX-D005/D009).
- **Optional local inference (M05):** provider abstraction with a fully local deterministic provider for 8 tasks
  (no network) and an optional privacy-filtered Ollama **loopback-only** provider; strict structured-output
  validation, explicit user action requirement, 30 s abort timeout, no cloud fallback/API keys, no persistence.
- **Speech and listening practice (M06):** TTS `ListeningPlayer`, explicit in-memory microphone recording with
  synchronous stop/track cleanup and permission-race handling, speech recognition **off by default** with
  cloud-dependency disclosure, manual transcript fallback, and deterministic word-token LCS transcript matching that
  never claims pronunciation/phoneme accuracy.
- **Learning analytics, adaptive practice and Practice Studio (M07):** versioned local storage
  (`lexion.learning.analytics.v1`) with validation/migration/corruption recovery/future-version read-only, export,
  merging import and scoped deletion; deterministic `adaptive-score-v1` recommendations; **13 original Practice
  Studio activities** alongside the retained 10 exercise types / 24 fixtures.
- **Independent evaluation path (LEX-D002):** frozen **empty** independent kit and evaluator with self-test 20/20
  and Wilson intervals. The 71-fixture synthetic benchmark is preserved; **no independent corpus was scored and
  LEX-D002 remains open**.
- **Extension expansion:** eighth workspace **Assistant** and Settings **Local AI & speech** card; popup constrained
  to 380 px max width; 8 workspaces verified across popup/side panel/options at 320/360/390/420/480 px; manifest
  remains least-privilege `activeTab`, `scripting`, `storage`, `sidePanel`.
- **Evidence and packaging:** all Mandate II evidence under `evidence/m07/`; preserved baseline archives, R1 archive
  and R1 documents byte-identical; one primary M07 handoff archive with non-circular internal/external checksum model
  and independent extraction verifier.

## What changed in each milestone

### M00 — Engineering foundations (preserved baseline)

- npm-workspaces monorepo, 13 M00 documents, 8 Mermaid diagrams, decision log, risk register, test strategy,
  acceptance criteria; pinned toolchain.

### M01–M04 — Extension, storage, page intelligence, language engine, Laboratory, automation (preserved baseline)

- MV3 extension with least-privilege permissions and seven original workspaces; zod-validated protocol/storage;
  bounded DOM extraction; 36 deterministic English rules + reading report + lexicon; 10 Laboratory exercise types /
  24 fixtures; fail-closed origin-allowlist automation engine; Peach & Rose design system; baseline M04 deliverable
  archives preserved byte-identically.

### M04-R2 — Baseline hardening

- Added `packages/page-intelligence/src/visibility.ts` and reworked extractor/selection/context paths so all block
  kinds share one visibility/private/inert/boilerplate/sensitive exclusions policy; 3 privacy-contract tests.
- Added extraction budgets (visited nodes 12,000, depth 64, inline nodes 3,000, intermediate chars 300,000, duration
  2,500 ms; configurable/clamped), `ExtractionReport`, `ExtractionCancelledError`, cooperative async extraction with
  sync/async parity; 7 budget/cancellation/parity/stress tests. Real Chromium latency benchmark separate from jsdom.
- Dependency governance: classified inventory (`evidence/m07/dependency/dependency-inventory.json`), CycloneDX 1.5
  SBOM, live `npm audit --json` scan (0 findings at query time on 2026-12-25), licence review of 7 shipped packages
  (MIT ×4, ISC ×1, OFL-1.1 ×2; unexpected 0) and `THIRD_PARTY_NOTICES.md`/bundled notices.

### M05 — Local inference

- `packages/inference-engine`: deterministic local provider for all 8 tasks (`external: false`, `model: null`);
  loopback-only Ollama provider with endpoint validation, strict JSON validation, timeout and typed errors; privacy
  filter redacting URL/email/auth/secret/API-token/IP/payment/phone/opaque-token patterns and bounding lengths.
- Contracts/settings/router/storage/UI updates: `inferenceMode` default `deterministic-local`, `lexion.inference.run`
  and `lexion.inference.status`, 8th Assistant workspace, Settings card, 30 s abort, no result persistence.
- 16 unit + 4 router integration tests; browser Assistant flow test. **Real Ollama model was not proven available**;
  provider verified through injected fetch only.

### M06 — Speech and listening

- `packages/speech-engine`: `ListeningPlayer`, `RecordingController` (explicit start, visible state, in-memory
  chunks, synchronous stop/track cleanup, late-stream permission-race handling, discard), `SpeechRecognitionController`
  (default off, factory only when explicitly enabled, unavailable/manual fallback), `matchTranscript` token LCS with
  explicit non-pronunciation warning.
- Laboratory Practice Studio integrates listening comprehension, transcript dictation, manual fallback, optional
  recording state and transcript matching; extension Settings adds speech-recognition toggle (off by default).
- 11 unit tests + browser coverage; headless Chromium records honest permission-denied/unavailable state.

### M07 — Learning analytics, adaptive practice, Practice Studio, independent evaluation

- `packages/learning-analytics`: schema v1 store key `lexion.learning.analytics.v1`, sessions/attempts/correctness/
  error categories/topic performance/vocabulary history/progress, limits and trimming, validation, v0 migration,
  corruption/schema recovery metadata, future-version read-only protection, export/import merge/dedupe, scoped
  deletion, deterministic `adaptive-score-v1` selection and summaries.
- Laboratory `PracticeStudio` with **13 original activities** (2 listening comprehension, 2 transcript dictation,
  4 vocabulary revision, 2 grammar reasoning, 2 reading comprehension, 1 mixed review), explainable hints,
  adaptive recommendations, progress dashboard, export/import/delete and recovery notices; original 10 types /
  24 fixtures retained.
- Independent evaluation kit (frozen empty) + `scripts/evaluate-independent-corpus.mjs` with template/self-test,
  corpus validation, micro/item/classification/category/rule metrics and 95% Wilson intervals. Self-test 20/20;
  **LEX-D002 remains open**.
- Browser coverage expanded to 9 Laboratory + 8 extension tests (17 total) including 320/360/390/420/480 px layouts.
- M07 packaging: new deliverable archive names + `dist/M07-SHA256SUMS.txt`; M07 handoff packager/verifier; baseline
  preservation and credential gates; external sidecar + `evidence/m07-external/` records.

## Governance and defect status

See `DEFECT_REGISTER.md`, `docs/DEFECT_IDENTIFIER_RECONCILIATION.md` and `docs/DEPENDENCY_LICENCE_REVIEW.md`.
Mandate II working definitions vs R1 §13 are documented separately; no R1 closure was transferred.

| ID       | Status at 0.7.0                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------- |
| LEX-D001 | Permissions/privilege boundary (inferred) — mitigated by automated evidence; native gesture acceptance under LEX-D003 |
| LEX-D002 | Independent language evaluation — **open** (empty kit/evaluator delivered; no independent corpus scored)              |
| LEX-D003 | Native Chrome/Edge acceptance (inferred) — **open** (manual/native acceptance not performed)                          |
| LEX-D004 | Accessibility (inferred) — **open** (automated checks pass; manual screen-reader/WCAG audit outstanding)              |
| LEX-D005 | Dependency inventory/SBOM/vulnerability governance (inferred grouping) — mitigated, point-in-time scan                |
| LEX-D006 | Extraction budgets/cancellation/bounded async extraction — mitigated with tracked limitations                         |
| LEX-D007 | **Undefined/reserved** — no definition found; no closure fabricated                                                   |
| LEX-D008 | Privacy contract across extraction/context/analysis — mitigated with heuristic residual                               |
| LEX-D009 | Licence metadata/notices/bundling (inferred grouping) — mitigated, not legal advice                                   |

## Verification summary (v0.7.0)

Authoritative records: `evidence/m07/verification-summary.json`, `evidence/m07/verify.log`,
`evidence/m07/browser/playwright-results.json`, `evidence/m07/benchmarks/*.json`,
`evidence/m07/dependency/*`, `evidence/m07/evaluation/evaluator-self-test.json`.

| Gate                            | Result                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| Typecheck / lint / format       | Pass (0 errors, 0 warnings; Prettier clean)                                              |
| Vitest                          | 20 files, 176 tests passed (132 unit, 16 integration, 24 adversarial, 4 benchmarks)      |
| Playwright Chromium             | 17 tests passed (Laboratory 9, extension 8), 0 skipped                                   |
| Builds                          | Extension MV3 0.7.0 + notices; Laboratory static bundle + notices                        |
| Language FP/FN (synthetic)      | 71 fixtures: 42 TP, 0 FP, 0 FN, precision 1, recall 1, F1 1 on the curated suite only    |
| Dependency inventory            | 12 workspaces, 29 direct third-party, 247 installed, 7 shipped, 240 dev/build/test-only  |
| Vulnerability scan              | Live `npm audit --json`, 0 vulnerabilities at query time (point-in-time)                 |
| Licence review                  | 7 shipped packages, unexpected licences 0, notices bundled                               |
| Independent evaluator self-test | 20/20 assertions passed; no independent corpus scored; LEX-D002 open                     |
| M07 deliverable archives        | 3 new ZIPs + `dist/M07-SHA256SUMS.txt`; baseline archives/manifests untouched            |
| M07 full handoff                | `dist/LEXION-v0.7.0-M07-Full-Handoff.zip`; verified via `scripts/verify-handoff-m07.mjs` |

## Artefacts

Preserved baseline (byte-identical, never overwritten):

- `dist/LEXION-M04-Extension.zip` (368,812 B)
- `dist/LEXION-M04-Laboratory.zip` (265,530 B)
- `dist/LEXION-M04-Engineering-Review.zip` (3,048,607 B)
- `dist/LEXION-v0.4.0-M04-R1-Full-Handoff.zip` (7,673,937 B) + `.sha256`
- root and `dist/SHA256SUMS.txt` (298 B), R1 documents (`docs/SUPERVISORY_EVIDENCE_R1.md`,
  `docs/EVIDENCE_PACKAGING_R1.md`) and original evidence.

New M07 outputs:

- `dist/LEXION-v0.7.0-M07-Extension.zip` — production MV3 build + `INSTALL.txt` + notices
- `dist/LEXION-v0.7.0-M07-Laboratory.zip` — static Laboratory build + `README.txt` + notices
- `dist/LEXION-v0.7.0-M07-Engineering-Review.zip` — source, tests, docs, evaluation kit, scripts, evidence, configs
- `dist/M07-SHA256SUMS.txt` — SHA-256 of the three M07 deliverables
- `dist/LEXION-v0.7.0-M07-Full-Handoff.zip` — consolidated archive (current + historical source/builds/evidence);
  outer SHA-256 in external `dist/LEXION-v0.7.0-M07-Full-Handoff.zip.sha256` and `evidence/m07-external/`

## Known limitations

See `docs/KNOWN_LIMITATIONS.md` and `DEFECT_REGISTER.md`. In short: synthetic language benchmark and no independent
corpus (LEX-D002 open); real Ollama model not live-verified; real TTS/microphone/recognition service not end-to-end
verified; Chromium-only automation with native Chrome/Edge acceptance and manual accessibility audit outstanding
(LEX-D003/D004); bounded synchronous extraction still on page thread; local data unencrypted beyond profile;
point-in-time vulnerability scan with no continuous SCA/SBOM signing; LEX-D007 undefined; no hosted CI; nothing
published/deployed.

## Upgrade / compatibility notes

- Extension and Laboratory storage schemas remain **v1**; new settings fields have defaults (`inferenceMode:
deterministic-local`, `speechRecognitionEnabled: false`). Legacy v0 migrates; newer stored versions remain
  read-only. Learning analytics key is separate (`lexion.learning.analytics.v1`, schema v1).
- Extension `minimum_chrome_version: 116` unchanged; permissions unchanged; no host permissions/static scripts.
- Laboratory expects port 4173 (preview) or 5173 (dev) on localhost/127.0.0.1 for automation allowlisting.
- M07 deliverables use new archive names; existing M04/R1 archives remain valid historical artefacts. The external
  R1 verification records under `evidence/r1-external/` and M07 records under `evidence/m07-external/` are not
  inside the handoff archives.

## Not included (out of scope)

- M08+ features, store publishing/signing, hosted services/CI, cloud AI, API-key accounts, telemetry, third-party
  assessment adapters, non-English analysis, independent corpus authoring/annotation, native Chrome/Edge manual
  acceptance and manual accessibility/WCAG audit.
