# LEXION independent language-evaluation kit

This kit exists to address **LEX-D002** (independent language evaluation) for LEXION 1.0.0-rc.1 (M09). Its protocol, templates and rubric are re-carried unchanged from the 0.7.0 freeze. The existing 71-fixture benchmark is synthetic and author-written. Passing it shows only that the deterministic rule set behaves as designed on its own fixtures; it is **not** independent evidence of precision or recall on real-world English.

No genuine independently authored and annotated corpus was available at the 1.0.0-rc.1 cut (2026-12-26) either. The kit therefore remains **empty**, and LEX-D002 remains **open** until an independent evaluator supplies a corpus.

## What is included

| File                   | Purpose                                                             |
| ---------------------- | ------------------------------------------------------------------- |
| `README.md`            | This protocol.                                                      |
| `rubric.md`            | Annotation rules and decision guidance for the 36 rule IDs.         |
| `rule-catalog.json`    | Machine-readable list of the 36 rule IDs and categories.            |
| `corpus.template.json` | Empty JSON corpus template accepted by the evaluator.               |
| `corpus.template.csv`  | Empty CSV worksheet for human annotation before conversion to JSON. |

The evaluator is `scripts/evaluate-independent-corpus.mjs`. It runs the real `@lexion/language-engine` through Vite's local module loader (no network).

## Independence requirements

An evaluation corpus qualifies for closing LEX-D002 only when all of the following are true and recorded in the corpus metadata:

1. The texts were written or selected independently of the LEXION rule implementation and were not copied from `packages/test-fixtures/src/language.ts` or any other repository fixture.
2. The expected labels were produced by a human annotator (or an independent annotation process) **without viewing engine output for the same texts**, then frozen before evaluation.
3. The corpus declares its authors, date, provenance, licence or usage permission, and annotator guidance in the metadata fields.
4. `independenceAttestation.writtenWithoutEngineOutput` and `independenceAttestation.notDerivedFromSyntheticFixtures` are both `true`.
5. The corpus has at least 30 items spanning clean prose, at least four rule categories, and non-English/unknown samples. A smaller corpus may be scored, but it is not sufficient for closure.

A corpus that fails these conditions is still useful as development material, but the evaluator marks its status and reports must not describe it as independent evidence.

## Corpus schema

The authoritative schema is enforced by `scripts/evaluate-independent-corpus.mjs`. A JSON corpus looks like this:

```json
{
  "schemaVersion": 1,
  "corpusId": "example-independent-v1",
  "title": "Describe the corpus and sampling method",
  "provenance": "Who wrote the texts, when, and how they were selected",
  "license": "License or permission statement",
  "annotator": "Annotator name or role",
  "createdAt": "2026-12-24T00:00:00.000Z",
  "annotationFrozenAt": "2026-12-24T00:00:00.000Z",
  "independenceAttestation": {
    "writtenWithoutEngineOutput": true,
    "notDerivedFromSyntheticFixtures": true
  },
  "samplingNotes": "Optional notes on genre, length and difficulty",
  "items": [
    {
      "id": "ind-001",
      "text": "One independent English sentence or paragraph.",
      "category": "clean",
      "expectedLanguage": "en",
      "expectedRuleIds": [],
      "expectReading": true,
      "notes": "Optional annotator rationale"
    }
  ]
}
```

Item rules:

- `id` is unique and 1–80 characters; use a stable identifier.
- `text` is a non-empty string of at most 60,000 characters (the engine's default input cap).
- `category` is one of `clean`, `grammar`, `punctuation`, `capitalization`, `spelling`, `word-choice`, `structure`, `language-unsupported`.
- `expectedLanguage` is `en` or `unknown`.
- `expectedRuleIds` is a set of rule IDs from `rule-catalog.json`. It must be empty for `clean` items and for `expectedLanguage: "unknown"`. Only list rules that the rubric says are clearly present; do not list every conceivable style preference.
- `expectReading` records whether a reading report is expected (`true` for English prose, `false` for unknown-language input).
- `category: "language-unsupported"` requires `expectedLanguage: "unknown"`, `expectedRuleIds: []` and `expectReading: false`.

The CSV template has columns `id,text,category,expectedLanguage,expectedRuleIds,expectReading,notes`. Multiple rule IDs in the CSV cell use semicolons (for example `spelling.missing-apostrophe;capitalization.sentence-start`). Convert the completed worksheet to the JSON schema above before scoring; the evaluator deliberately does not parse CSV so that malformed quoting cannot silently corrupt annotations.

## Annotation workflow

1. Copy `corpus.template.json` and `corpus.template.csv` to a new directory outside this repository (or a new corpus directory agreed with the supervisor). Do not overwrite the frozen templates.
2. Collect and annotate texts using `rubric.md`. Freeze the labels and record `annotationFrozenAt` before running any engine evaluation.
3. Record provenance, licence and independence attestation. If any requirement cannot be met, record that honestly.
4. Run the evaluator with output written to a new evidence file:

```powershell
node scripts/evaluate-independent-corpus.mjs `
  --corpus C:\path\to\independent-corpus.json `
  --out evidence/m07/evaluation/independent-corpus-result.json
```

5. Review the report: finding-level micro precision/recall/F1 with 95% Wilson intervals, item exact-set match rate with its Wilson interval, language classification agreement, per-category and per-rule breakdowns. Do not describe results as general accuracy beyond the sampled corpus.

## Metric definitions

Each item produces a predicted set of unique rule IDs from `analyzeText(text).findings` and a human-expected set.

- A **true positive (TP)** is an `(item, ruleId)` pair present in both sets.
- A **false positive (FP)** is a predicted rule ID absent from the expected set.
- A **false negative (FN)** is an expected rule ID not predicted.
- **Precision** = TP / (TP + FP); **Recall** = TP / (TP + FN); **F1** = 2PR / (P + R).
- If a denominator is zero, that metric is reported as `null` rather than fabricated as 1.
- **Item exact-set match** is the fraction of items where the predicted rule-ID set equals the expected set exactly.
- **Wilson score intervals** use z = 1.959963984540054 (95%). For proportion p̂ over n observations:

  `centre = (p̂ + z²/(2n)) / (1 + z²/n)`
  `margin = z * sqrt(p̂(1−p̂)/n + z²/(4n²)) / (1 + z²/n)`
  `interval = [max(0, centre − margin), min(1, centre + margin)]`

  If n = 0 the interval is `null`. Wilson intervals describe binomial sampling uncertainty for the observed corpus only; they do not correct annotation error or corpus-selection bias.

## Self-test and template check

```powershell
node scripts/evaluate-independent-corpus.mjs --check-template
node scripts/evaluate-independent-corpus.mjs --self-test --out evidence/m07/evaluation/evaluator-self-test.json
```

`--check-template` validates both empty templates without running an evaluation. `--self-test` verifies metric arithmetic, the Wilson interval calculation, rejection of malformed/duplicate/unknown-rule corpora, and a smoke check through the real engine. It never substitutes for an independent corpus.

## Status and non-claims

At LEXION 0.7.0, the evaluator and kit are implemented and self-tested, and **no independent corpus has been scored**. The preserved 71-fixture synthetic benchmark (`evidence/m07/benchmarks/language-fp-fn.json`) still reports 36/36 rule IDs with 0 FP and 0 FN **on that synthetic suite only**. LEX-D002 remains open pending a qualifying independent corpus and a frozen pre-registered annotation.
