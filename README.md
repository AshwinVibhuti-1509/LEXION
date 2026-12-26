# LEXION — Peach & Rose Studio Edition

LEXION is a privacy-first browser extension and local Laboratory for bounded page intelligence, deterministic English-language feedback, vocabulary, listening practice and transparent educational exercises. This is an experimental **1.0.0-rc.3 release candidate**, not a stable-release or accuracy claim.

## Capabilities

- MV3 extension with eight workspaces, active-tab user authorization and local storage.
- Shared DOM extraction, selection handling, visibility/privacy filtering and resource budgets.
- Deterministic language rules and reading summaries that work without accounts, Ollama, paid APIs or a microphone.
- Optional, explicit Ollama loopback integration with model discovery and cancellation; no cloud fallback.
- Separate Laboratory with 24 original exercises and 13 Practice Studio activities.
- Optional speech recording and browser recognition with manual transcript fallback. Recordings are discarded on stop/failure and are never uploaded or persisted by LEXION.

## Install

Requirements: Node.js 24 and npm 11. Run `npm.cmd ci`, then `npm.cmd run build`. Serve the Laboratory with `npm.cmd run preview:laboratory` at `http://localhost:4173/`. Load `apps/extension/dist` unpacked from Chrome or Edge developer mode.

## Architecture

The extension background service worker routes validated messages; the content script performs bounded DOM extraction; shared contracts validate settings, documents and inference responses. The language engine is deterministic. Storage is versioned local browser storage. The Laboratory uses an explicit `data-lexion-*` automation contract owned by this project.

## Privacy and security

Default operation is offline. Ollama accepts credential-free loopback origins only and rejects redirects. Assistant input is filtered and bounded; results are not persisted. The security campaign checks manifest privileges, executable URLs, dangerous sinks, inline HTML, credential patterns and remote code. This is not a penetration test or guarantee of perfect sensitive-content detection.

## Testing and limitations

The recorded candidate run passed 22 Vitest files / 215 tests, 21 Chromium tests, 7/7 security checks and 6/6 mutation checks. LEX-D002 independent evaluation, LEX-D003 native browser acceptance and LEX-D004 manual accessibility acceptance remain open. Real Ollama generation, microphone hardware and screen-reader acceptance were not performed. See `MANUAL_ACCEPTANCE_CHECKLIST.md`.

## Learning and licence

See `LEARNING_GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY_PRIVACY_REPORT.md` and `THIRD_PARTY_NOTICES.md`. The project is MIT licensed. Third-party notices are included. AI-assisted development attribution: implementation and test work used OpenCode, DeepSeek Flash, and the owner’s ChatGPT account connected to OpenCode. The exact underlying model for every execution is not asserted; the owner remains responsible for review, acceptance and publication decisions.
