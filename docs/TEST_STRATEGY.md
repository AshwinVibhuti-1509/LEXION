# Test Strategy — M09

The release candidate uses layered evidence:

1. strict TypeScript, ESLint and Prettier gates;
2. unit, integration, adversarial and benchmark Vitest suites;
3. Playwright Chromium UI/protocol tests at responsive widths;
4. real built-content Chromium extraction timings;
5. manifest/static security campaign and bounded isolated mutation campaign;
6. live dependency inventory, licence review and point-in-time npm audit;
7. capability probes for installed browsers, speech API presence and local
   Ollama discovery;
8. clean ZIP extraction and internal SHA-256 verification.

Automated tests do not replace independent language evaluation, native
Chrome/Edge toolbar acceptance, manual accessibility review, microphone
hardware testing or a third-party security audit.
