# LEXION 1.0.0-rc.3 — Learning Guide

> How to use LEXION's deterministic English tools, Laboratory exercises and Practice Studio for deliberate practice.
> LEXION is a local study aid, not a accredited course, exam, or pronunciation assessment.

## 1. What LEXION can help with

| Tool                                         | Best use                                                                                                                                                                       | Honest limits                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Language Analysis workspace                  | Check short English passages for common punctuation, capitalisation, spelling, word-choice, agreement and sentence issues; inspect reading report/summary/keywords             | 36 curated rules; English-only; findings are signals with explanations, not a grade or full grammar checker              |
| Vocabulary workspace                         | Save words, add notes, look up curated entries                                                                                                                                 | Small original lexicon; unknown words return `unknown` rather than guessing                                              |
| Page Intelligence                            | Extract visible page text/selection into bounded blocks after an explicit action                                                                                               | Skips hidden/scripting/private/boilerplate content; ignores form values and unsupported pages                            |
| Laboratory Exercises (10 types, 24 fixtures) | Practise grammar, vocabulary, reading, sentence correction/arrangement, matching etc. with one-step hints and deterministic feedback                                           | Ground truth is in the client bundle; open sandbox, not secure assessment                                                |
| Practice Studio (13 original activities)     | Listening comprehension, transcript dictation, vocabulary revision, grammar reasoning, reading comprehension and mixed review with adaptive suggestions and progress analytics | Original authored content; listening/transcript requires audio/TTS playback; transcript matching compares words only     |
| Assistant workspace (optional)               | Get a deterministic local explanation/summary/suggestion or explicit loopback Ollama attempt on demand                                                                         | Deterministic output is template/extractive, not a neural model; loopback Ollama not proven available; no cloud fallback |

## 2. Suggested practice routine

1. **Warm-up (5–10 min):** open Language Analysis and paste a short passage you wrote or a page extract. Read the
   findings, rule explanations and limitations, and decide which suggestions genuinely improve meaning. Do not accept
   every finding blindly — rules are high-precision heuristics, not authority.
2. **Targeted practice:** open Laboratory → **Practice Studio** and choose **Recommend next** to get an explainable
   recommendation based on your local attempts. Try the hint one step at a time before answering; after submitting,
   read the reasoning and note error categories (agreement, tense, word choice, comprehension, etc.).
3. **Listening/transcript work:** use **Play passage** when TTS is supported; if unsure, reveal the passage after
   listening. For transcript dictation, type what you hear (or use manual transcript when microphone capture is
   unavailable) and inspect word-overlap feedback — remember it does not judge pronunciation or phonemes.
4. **Vocabulary revision:** rate words `again`, `review` or `known`; schedule and progress are stored locally in your
   browser. Save useful words in the extension Vocabulary workspace with a short note about the context where you met
   them.
5. **Review progress:** Practice Studio shows attempts, correctness, topic performance, vocabulary history and
   adaptive reasons. Export JSON if you want a personal backup; import merges safely and deduplicates IDs.
6. **Reset for a fresh session:** Reset exercise/session in Laboratory or delete/clear analytics in Practice Studio.
   Clearing browser storage removes local data permanently.

## 3. Privacy habits while learning

- Keep **history** disabled or cleared if page titles/URLs could be sensitive; history stores compact summaries, not
  raw page text.
- Leave **browser speech recognition off** unless you accept that it may contact a browser/vendor online service; manual
  transcripts always work offline.
- Local AI Assistant runs only when you press the explicit run button. Deterministic local mode makes no network calls;
  if you select optional Ollama loopback, only your loopback endpoint is attempted and common sensitive patterns are
  filtered first, but review pasted text before sending anything to a local model.
- Learning analytics, recordings (none persisted), settings and vocabulary stay in this browser profile; there are no
  accounts, sync or telemetry.

## 4. Using feedback honestly

- Treat deterministic suggestions as questions to check against the source text, audience and purpose.
- Use error categories and topic performance to notice patterns, not as a validated psychometric diagnosis.
- The synthetic 71-fixture rule benchmark and any self-tests are not independent evidence of real-world accuracy;
  LEX-D002 remains open pending an independent corpus (see `docs/M07_INDEPENDENT_EVALUATION.md`).
- Automated accessibility checks passed for labels, focus visibility, reduced motion and narrow layouts, but LEXION has
  no manual screen-reader/WCAG audit claim.

## 5. Where to read more

`README.md`, `INSTALL.md`, `RECOVERY.md`, `docs/M07_REPORT.md`, `docs/M05_REPORT.md`, `docs/M06_REPORT.md`,
`docs/KNOWN_LIMITATIONS.md`, `docs/PRIVACY_MODEL.md`, `docs/M07_INDEPENDENT_EVALUATION.md`, `DEFECT_REGISTER.md`.
