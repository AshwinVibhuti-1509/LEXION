# Security and Privacy Report — M09

LEXION is deterministic and offline by default. The M09 automated campaign is
recorded in `evidence/m09/security/security-campaign.json` and passed 7/7:
least-privilege MV3 manifest, executable URL allowlist, dangerous sink scan,
inline HTML scan, credential patterns, remote-code scan and adversarial tests.

The only product network exception is explicit loopback Ollama configuration;
browser speech recognition is opt-in and controlled by the browser. Page
extraction applies shared visibility/privacy rules and bounded work. Assistant
input is filtered, bounded, not persisted to history/vocabulary/diagnostics,
and deterministic mode works without Ollama or a microphone.

This is an automated engineering campaign, not a penetration test, third-party
audit, screen-reader audit, or guarantee of perfect sensitive-content
detection. `npm audit` is point-in-time and the SBOM is unsigned.
