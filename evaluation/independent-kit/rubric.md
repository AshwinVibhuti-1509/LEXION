# Annotation rubric (LEXION language engine v0.7.0)

This rubric is frozen with the kit. It lists all 36 rule IDs in the engine and the boundary cases an independent annotator must apply. The engine is a small, deterministic, English-only rule set; annotate **what this rule set promises**, not every possible writing improvement.

## General rules

- Annotate each item after reading `rubric.md` and before running the engine on it.
- Record each rule ID **at most once per item**, even if the same rule fires more than once in the text.
- Use `expectedRuleIds: []` for clean prose. If an item contains a style observation such as a 41-word sentence, include `structure.long-sentence` only when the rubric below says it is clearly present.
- If the text could reasonably be labelled either way, record the ambiguity in `notes` and choose the stricter interpretation (do not expect a rule unless its condition is clearly met).
- Non-English or non-linguistic inputs should be labelled `expectedLanguage: "unknown"`, `expectedRuleIds: []`, `expectReading: false`. Do not annotate French/Spanish/etc. grammar as an English finding.
- The engine does not flag every grammar error. Unlisted error classes are **not** annotated as expected rules, because there is no rule ID for them; record such observations in `notes` and, where useful, in the corpus `samplingNotes`.

## Categories and rule IDs

### Capitalization (2)

| Rule ID                         | Expect this rule when…                                                                                         | Do not expect when…                                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `capitalization.sentence-start` | A declarative sentence begins with a lower-case ordinary word (for example `the library opens...`).            | Brand/usernames with internal capitals (`eBay`), intentionally lower-case style is noted in `notes`.               |
| `capitalization.pronoun-i`      | Lower-case `i` (or `i'm`, `i've`, `i'll`, `i'd`) appears as the first-person pronoun after the sentence start. | Lower-case `i` is a variable, label or part of `i.e.`; sentence-initial `i` is handled by the sentence-start rule. |

### Punctuation (5)

| Rule ID                              | Expect this rule when…                                                                                                                                                                                     | Do not expect when…                                                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `punctuation.space-before`           | Whitespace appears directly before `, . ; : ! ?` in prose (for example `early , so`).                                                                                                                      | Deliberate typography/code indentation; the rubric applies to prose text.                                                                   |
| `punctuation.comma-spacing`          | A comma sits directly between two letters with no following space (`books,notebooks`).                                                                                                                     | Comma is followed by a space, newline, digit or punctuation; code-like identifiers.                                                         |
| `punctuation.repeated-comma`         | Two or more commas appear together at the same position (`books,, notebooks`).                                                                                                                             | Other repeated punctuation that is not a comma sequence.                                                                                    |
| `punctuation.unbalanced-parentheses` | A sentence contains an opening or closing parenthesis without a matching partner **within the same sentence**.                                                                                             | Parentheses balance across the sentence; intentional multi-sentence asides (engine cannot pair across sentences).                           |
| `punctuation.missing-terminal`       | A sentence of six or more words clearly ends without terminal punctuation (`. ! ?`) or closing quote/bracket after such punctuation, is not a heading/title/interrogative opener, and has a clear subject. | Short fragments (<6 words), headings/title-case lists, questions beginning with interrogative words, sentences ending in `: ; ,` or dashes. |

### Spelling (2)

| Rule ID                       | Expect this rule when…                                                                                                        | Do not expect when…                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `spelling.missing-apostrophe` | A common contraction is written without its apostrophe (`dont`, `cant`, `wont`, `isnt`, `hasnt`, etc. from the curated list). | The word is a proper name/code or a different word not on the contraction list. |
| `spelling.common-misspelling` | A word from the engine's curated common-misspelling list appears (`recieve`, `seperate`, `definately`, etc.).                 | A typo outside the curated list; record it in notes instead.                    |

### Grammar (11)

| Rule ID                                       | Expect this rule when…                                                                                                                                                             | Do not expect when…                                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `grammar.repeated-word`                       | The same word is accidentally repeated adjacently in prose (`the the`, `and and`), excluding the engine's intentional-repetition list (`had had`, `that that`, `very very`, etc.). | The repetition is on the allowlist, is separated by punctuation/line break, or is intentional style noted in `notes`. |
| `grammar.article-a-an`                        | `a` or `an` disagrees with the following word's sound under the curate list (`a apple`, `an university`).                                                                          | Silent-h (`an hour`), consonant-sound `university`, or words outside the curated pronunciation list.                  |
| `grammar.between-you-and-i`                   | The phrase `between you and I` appears where objective case `me` is standard.                                                                                                      | `between you and me` is correct.                                                                                      |
| `grammar.subject-verb.pronoun-base`           | A third-person singular pronoun (`he`, `she`, `it`) is followed by a base-form verb (`She go`, `He have`).                                                                         | Correct third-person forms (`She goes`) or non-adjacent subjects outside the pattern.                                 |
| `grammar.subject-verb.pronoun-third-person`   | A pronoun that takes a base verb (`they`, `we`, `you`, `I`) is followed by a third-person singular verb (`They goes`).                                                             | Modal or auxiliary constructions that legitimately use base forms.                                                    |
| `grammar.subject-verb.indefinite-pronoun`     | An indefinite pronoun (`everyone`, `someone`, `each`, etc.) is paired with a plural verb (`Everyone have`).                                                                        | Correct singular agreement (`Everyone has`) and constructions outside the pattern.                                    |
| `grammar.subject-verb.there-is-plural`        | `there is` / `there was` is immediately followed by a plural noun (`There is books`).                                                                                              | Plural noun after `there are`, or non-adjacent structures.                                                            |
| `grammar.modal-base-form`                     | A modal (`can`, `should`, `must`, `might`, etc.) is followed by an inflected verb instead of the base form (`should goes`, `can went`).                                            | The verb after the modal is a valid base form.                                                                        |
| `grammar.do-support-base-form`                | `do/does/did` support is followed by an inflected verb instead of the base form (`does not likes`, `did went`).                                                                    | Correct base form after `do/does/did`.                                                                                |
| `grammar.perfect-participle`                  | `have/has/had` is followed by a simple past form where a participle is required under the curated irregular list (`have went`, `has saw`).                                         | Correct participles (`have gone`, `has seen`) or regular verbs where the past/participle forms coincide.              |
| `grammar.tense.present-perfect-finished-time` | Present perfect (`have/has` + participle) is combined with a finished-time expression (`yesterday`, `last week`, `in 2020`).                                                       | Simple past with finished time (`finished yesterday`) or present perfect with unfinished time.                        |

### Word choice (15)

| Rule ID                          | Expect this rule when…                                                                                                              | Do not expect when…                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `word-choice.modal-of`           | `should of`, `could of`, `would of` or `might of` replaces `have`.                                                                  | Correct modal + `have`.                                    |
| `word-choice.their-there`        | `their` is used where existential `there` is required (`their is`, `their are`).                                                    | `their` is a possessive before a noun (`their books`).     |
| `word-choice.there-their`        | `there` is used where possessive `their` is required in the engine's phrase pattern (`there own`, `there books`).                   | Existential `there is/are` or locative `there`.            |
| `word-choice.theyre-their`       | `they're` is used where possessive `their` is required (`they're books`), or the pattern explicitly covered in the rule.            | Correct `they're` = `they are`.                            |
| `word-choice.your-youre`         | `your` appears where `you're` (`you are`) is required before a verb/adjective pattern (`your going`).                               | Possessive `your books`.                                   |
| `word-choice.your-youre-phrase`  | Phrase-level `your welcome` / `your right` style patterns where `you're` is required.                                               | Correct possessive usage.                                  |
| `word-choice.youre-your`         | `you're` appears where possessive `your` is required (`you're books`).                                                              | Correct `you're` = `you are`.                              |
| `word-choice.its-its`            | `it's` is used where possessive `its` is required (`it's colour`), or the rule's stated confusion pattern.                          | Correct contraction `it's` = `it is` / `it has`.           |
| `word-choice.its-its-phrase`     | Phrase-level confusion such as `it's own` where `its own` is required.                                                              | Correct `it's` contraction.                                |
| `word-choice.its-its-possessive` | Possessive `its` is used where contraction `it's` (`it is`/`it has`) is required (`its going`, `its been`).                         | Correct possessive `its colour`.                           |
| `word-choice.too-to`             | `too` is used where preposition/infinitive `to` is required in the curated pattern (`too the`, `too go`).                           | Correct `too` = excessively/also, or correct `to`.         |
| `word-choice.to-too-much`        | `to much`, `to many`, `to late`, etc. appear where `too` is required.                                                               | Correct `to` preposition or `too much` spelled correctly.  |
| `word-choice.then-than`          | `then` is used for comparison where `than` is required (`better then`, `more then`).                                                | Temporal `then` (`we ate, then left`).                     |
| `word-choice.lose-loose`         | `loose` is used as the verb meaning to lose (`do not loose`), or `lose` where adjective `loose` is required in the curated pattern. | Correct `loose` = not tight, or correct `lose` = misplace. |
| `word-choice.double-comparative` | Double comparative forms (`more better`, `most easiest`) appear.                                                                    | Single comparative/superlative (`better`, `easiest`).      |

### Structure (1)

| Rule ID                   | Expect this rule when…                                                                   | Do not expect when…                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `structure.long-sentence` | A sentence exceeds 40 word tokens and is flagged as an optional readability observation. | Sentences of 40 or fewer words; this is a style observation, not a grammar error. |

## Non-English and non-linguistic items

Mark these `expectedLanguage: "unknown"`, `category: "language-unsupported"`, `expectedRuleIds: []`, `expectReading: false`. Examples include French, Spanish, German, Greek or other non-Latin script, symbol/digit-only strings, and invented pseudo-words without English markers. If the engine misclassifies an item as English, that shows up in language agreement and (likely) false positives; do not change the frozen human label to match the engine.

## Reading-report expectation

Set `expectReading: true` for English prose. Set it `false` for unknown-language items and for empty/whitespace text. The evaluator only compares presence/absence of a reading report; it does not score summary or readability quality.

## Freezing and revision

Once `annotationFrozenAt` is set, do not edit labels after seeing engine results. If a genuine annotation error is found, record a new corpus version (`corpusId` suffix `-v2`, new frozen timestamp) and preserve the prior version. Report both if the prior version was scored.
