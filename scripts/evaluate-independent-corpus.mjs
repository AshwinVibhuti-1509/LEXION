import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createServer } from 'vite';

/**
 * Independent language-evaluation runner and scorer (LEX-D002, M09).
 *
 * The frozen synthetic 71-fixture benchmark is NOT an independent corpus.
 * This script only scores an externally supplied JSON corpus that satisfies the
 * frozen annotation protocol in evaluation/independent-kit/. It uses the real
 * @lexion/language-engine loaded through Vite's local SSR loader; no network
 * request is made. Self-test mode validates metric math, validation rules and
 * an engine smoke check without pretending that a corpus was evaluated.
 */

const root = resolve(import.meta.dirname, '..');
const kitDir = resolve(root, 'evaluation', 'independent-kit');
const defaultSelfTestOut = resolve(
  root,
  'evidence',
  'm09',
  'evaluation',
  'evaluator-self-test.json',
);
const defaultResultOut = resolve(
  root,
  'evidence',
  'm09',
  'evaluation',
  'independent-corpus-result.json',
);
const Z_95 = 1.959963984540054;

const RULE_IDS = Object.freeze([
  'capitalization.sentence-start',
  'capitalization.pronoun-i',
  'punctuation.space-before',
  'punctuation.comma-spacing',
  'punctuation.repeated-comma',
  'punctuation.unbalanced-parentheses',
  'punctuation.missing-terminal',
  'spelling.missing-apostrophe',
  'spelling.common-misspelling',
  'grammar.repeated-word',
  'word-choice.modal-of',
  'word-choice.their-there',
  'word-choice.there-their',
  'word-choice.theyre-their',
  'word-choice.your-youre',
  'word-choice.your-youre-phrase',
  'word-choice.youre-your',
  'word-choice.its-its',
  'word-choice.its-its-phrase',
  'word-choice.its-its-possessive',
  'word-choice.too-to',
  'word-choice.to-too-much',
  'word-choice.then-than',
  'word-choice.lose-loose',
  'word-choice.double-comparative',
  'grammar.between-you-and-i',
  'grammar.article-a-an',
  'grammar.subject-verb.pronoun-base',
  'grammar.subject-verb.pronoun-third-person',
  'grammar.subject-verb.indefinite-pronoun',
  'grammar.subject-verb.there-is-plural',
  'grammar.modal-base-form',
  'grammar.do-support-base-form',
  'grammar.perfect-participle',
  'grammar.tense.present-perfect-finished-time',
  'structure.long-sentence',
]);
const RULE_ID_SET = new Set(RULE_IDS);
const CATEGORIES = Object.freeze([
  'clean',
  'grammar',
  'punctuation',
  'capitalization',
  'spelling',
  'word-choice',
  'structure',
  'language-unsupported',
]);
const CATEGORY_SET = new Set(CATEGORIES);

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const argValue = (name, fallback = null) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const round = (value, digits = 6) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Number(value.toFixed(digits));

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function writeJson(target, value) {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function ratio(numerator, denominator) {
  return denominator === 0 ? null : numerator / denominator;
}

/** 95% Wilson score interval for a binomial proportion; null when n = 0. */
function wilsonInterval(successes, total, z = Z_95) {
  if (!Number.isFinite(total) || total <= 0) return null;
  const p = successes / total;
  const z2 = z * z;
  const denominator = 1 + z2 / total;
  const centre = (p + z2 / (2 * total)) / denominator;
  const halfWidth = (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denominator;
  return {
    successes,
    total,
    rate: round(p),
    lower: round(Math.max(0, centre - halfWidth)),
    upper: round(Math.min(1, centre + halfWidth)),
    method: 'wilson-score-95',
    z,
  };
}

function normalizeRuleSet(values) {
  return [...new Set(values)].sort();
}

function scoreRows(rows) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let exactMatches = 0;
  let languageMatches = 0;
  let readingMatches = 0;
  let cleanOrUnsupportedItems = 0;
  let cleanOrUnsupportedWithUnexpectedFindings = 0;
  const perCategoryMap = new Map();
  const perRule = new Map(
    RULE_IDS.map((ruleId) => [
      ruleId,
      {
        ruleId,
        expectedCount: 0,
        predictedCount: 0,
        truePositives: 0,
        falsePositives: 0,
        falseNegatives: 0,
      },
    ]),
  );

  for (const row of rows) {
    const expected = new Set(row.expectedRuleIds);
    const detected = new Set(row.detectedRuleIds);
    const rowTp = [...expected].filter((ruleId) => detected.has(ruleId));
    const rowFp = [...detected].filter((ruleId) => !expected.has(ruleId));
    const rowFn = [...expected].filter((ruleId) => !detected.has(ruleId));
    const exact = rowTp.length === expected.size && rowFp.length === 0;
    const languageCorrect = row.expectedLanguage === row.detectedLanguage;
    const readingCorrect = row.expectReading === row.readingProduced;

    tp += rowTp.length;
    fp += rowFp.length;
    fn += rowFn.length;
    if (exact) exactMatches += 1;
    if (languageCorrect) languageMatches += 1;
    if (readingCorrect) readingMatches += 1;

    const noFindingCategory = row.category === 'clean' || row.category === 'language-unsupported';
    if (noFindingCategory) {
      cleanOrUnsupportedItems += 1;
      if (rowFp.length > 0) cleanOrUnsupportedWithUnexpectedFindings += 1;
    }

    const category = perCategoryMap.get(row.category) ?? {
      category: row.category,
      items: 0,
      truePositives: 0,
      falsePositives: 0,
      falseNegatives: 0,
      exactMatches: 0,
      languageMatches: 0,
      readingMatches: 0,
    };
    category.items += 1;
    category.truePositives += rowTp.length;
    category.falsePositives += rowFp.length;
    category.falseNegatives += rowFn.length;
    if (exact) category.exactMatches += 1;
    if (languageCorrect) category.languageMatches += 1;
    if (readingCorrect) category.readingMatches += 1;
    perCategoryMap.set(row.category, category);

    for (const ruleId of RULE_IDS) {
      const rule = perRule.get(ruleId);
      const expectedHere = expected.has(ruleId);
      const detectedHere = detected.has(ruleId);
      if (expectedHere) rule.expectedCount += 1;
      if (detectedHere) rule.predictedCount += 1;
      if (expectedHere && detectedHere) rule.truePositives += 1;
      if (!expectedHere && detectedHere) rule.falsePositives += 1;
      if (expectedHere && !detectedHere) rule.falseNegatives += 1;
    }
  }

  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const f1 =
    precision === null || recall === null || precision + recall === 0
      ? null
      : (2 * precision * recall) / (precision + recall);

  const perCategory = [...perCategoryMap.values()]
    .sort((a, b) => a.category.localeCompare(b.category))
    .map((category) => {
      const categoryPrecision = ratio(
        category.truePositives,
        category.truePositives + category.falsePositives,
      );
      const categoryRecall = ratio(
        category.truePositives,
        category.truePositives + category.falseNegatives,
      );
      return {
        ...category,
        precision: round(categoryPrecision),
        recall: round(categoryRecall),
        f1: round(
          categoryPrecision === null ||
            categoryRecall === null ||
            categoryPrecision + categoryRecall === 0
            ? null
            : (2 * categoryPrecision * categoryRecall) / (categoryPrecision + categoryRecall),
        ),
        exactMatchRate: round(category.exactMatches / category.items),
      };
    });

  return {
    items: rows.length,
    findingLevel: {
      expectedTotal: tp + fn,
      predictedTotal: tp + fp,
      truePositives: tp,
      falsePositives: fp,
      falseNegatives: fn,
      precision: round(precision),
      recall: round(recall),
      f1: round(f1),
      precisionWilson95: wilsonInterval(tp, tp + fp),
      recallWilson95: wilsonInterval(tp, tp + fn),
    },
    itemLevel: {
      exactRuleSetMatches: exactMatches,
      exactRuleSetMatchRate: round(exactMatches / rows.length),
      exactRuleSetMatchWilson95: wilsonInterval(exactMatches, rows.length),
    },
    classification: {
      languageMatches,
      languageAgreement: round(languageMatches / rows.length),
      languageAgreementWilson95: wilsonInterval(languageMatches, rows.length),
      readingMatches,
      readingAgreement: round(readingMatches / rows.length),
      readingAgreementWilson95: wilsonInterval(readingMatches, rows.length),
    },
    cleanAndUnsupported: {
      items: cleanOrUnsupportedItems,
      itemsWithAnyUnexpectedFinding: cleanOrUnsupportedWithUnexpectedFindings,
      itemFalsePositiveRate: round(
        ratio(cleanOrUnsupportedWithUnexpectedFindings, cleanOrUnsupportedItems),
      ),
      itemFalsePositiveWilson95: wilsonInterval(
        cleanOrUnsupportedWithUnexpectedFindings,
        cleanOrUnsupportedItems,
      ),
    },
    perCategory,
    perRule: [...perRule.values()],
  };
}

function isIsoDate(value) {
  if (typeof value !== 'string' || value.trim() === '') return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

/** Validate a completed corpus. Returns { issues: string[], normalized }. */
function validateCorpus(data, options = {}) {
  const { allowEmpty = false } = options;
  const issues = [];
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { issues: ['Corpus must be a JSON object.'], normalized: null };
  }
  if (data.schemaVersion !== 1) issues.push('schemaVersion must be 1.');
  const requiredText = ['corpusId', 'title', 'provenance', 'license', 'annotator'];
  for (const field of requiredText) {
    if (typeof data[field] !== 'string' || data[field].trim().length === 0) {
      issues.push(`${field} must be a non-empty string.`);
    }
  }
  if (typeof data.corpusId === 'string' && data.corpusId.length > 120) {
    issues.push('corpusId must be 120 characters or fewer.');
  }
  if (!isIsoDate(data.createdAt)) issues.push('createdAt must be an ISO date string.');
  if (!isIsoDate(data.annotationFrozenAt)) {
    issues.push('annotationFrozenAt must be an ISO date string.');
  }
  if (
    isIsoDate(data.createdAt) &&
    isIsoDate(data.annotationFrozenAt) &&
    Date.parse(data.annotationFrozenAt) < Date.parse(data.createdAt)
  ) {
    issues.push('annotationFrozenAt must not precede createdAt.');
  }
  if (typeof data.samplingNotes !== 'string' && data.samplingNotes !== undefined) {
    issues.push('samplingNotes must be a string when present.');
  }
  const attestation = data.independenceAttestation;
  if (
    !attestation ||
    typeof attestation !== 'object' ||
    attestation.writtenWithoutEngineOutput !== true ||
    attestation.notDerivedFromSyntheticFixtures !== true
  ) {
    issues.push(
      'independenceAttestation must set writtenWithoutEngineOutput=true and notDerivedFromSyntheticFixtures=true.',
    );
  }
  if (!Array.isArray(data.items)) {
    issues.push('items must be an array.');
    return { issues, normalized: null };
  }
  if (!allowEmpty && data.items.length === 0) {
    issues.push('items must contain at least one corpus item for evaluation.');
  }
  if (data.items.length > 5_000) issues.push('items must contain at most 5000 entries.');
  const seenIds = new Set();
  const normalizedItems = [];
  data.items.forEach((item, index) => {
    const where = `items[${index}]`;
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      issues.push(`${where} must be an object.`);
      return;
    }
    if (typeof item.id !== 'string' || item.id.trim().length === 0 || item.id.length > 80) {
      issues.push(`${where}.id must be a non-empty string of at most 80 characters.`);
    } else if (seenIds.has(item.id)) {
      issues.push(`${where}.id duplicates "${item.id}".`);
    } else {
      seenIds.add(item.id);
    }
    if (typeof item.text !== 'string' || item.text.trim().length === 0) {
      issues.push(`${where}.text must be a non-empty string.`);
    } else if (item.text.length > 60_000) {
      issues.push(`${where}.text must be 60,000 characters or fewer.`);
    }
    if (!CATEGORY_SET.has(item.category)) {
      issues.push(`${where}.category must be one of ${CATEGORIES.join(', ')}.`);
    }
    if (item.expectedLanguage !== 'en' && item.expectedLanguage !== 'unknown') {
      issues.push(`${where}.expectedLanguage must be "en" or "unknown".`);
    }
    if (!Array.isArray(item.expectedRuleIds)) {
      issues.push(`${where}.expectedRuleIds must be an array.`);
    } else {
      const unique = new Set();
      for (const ruleId of item.expectedRuleIds) {
        if (typeof ruleId !== 'string' || !RULE_ID_SET.has(ruleId)) {
          issues.push(`${where}.expectedRuleIds contains unknown rule id "${String(ruleId)}".`);
          continue;
        }
        if (unique.has(ruleId)) {
          issues.push(`${where}.expectedRuleIds lists "${ruleId}" more than once.`);
        }
        unique.add(ruleId);
      }
    }
    if (typeof item.expectReading !== 'boolean') {
      issues.push(`${where}.expectReading must be a boolean.`);
    }
    if (item.notes !== undefined && typeof item.notes !== 'string') {
      issues.push(`${where}.notes must be a string when present.`);
    }
    if (item.expectedLanguage === 'unknown') {
      if (Array.isArray(item.expectedRuleIds) && item.expectedRuleIds.length > 0) {
        issues.push(`${where}: unknown-language items must have expectedRuleIds: [].`);
      }
      if (item.expectReading !== false) {
        issues.push(`${where}: unknown-language items must set expectReading: false.`);
      }
    }
    if (item.expectedLanguage === 'en' && item.expectReading !== true) {
      issues.push(`${where}: English items must set expectReading: true.`);
    }
    if (
      item.category === 'clean' &&
      Array.isArray(item.expectedRuleIds) &&
      item.expectedRuleIds.length > 0
    ) {
      issues.push(`${where}: clean items must have expectedRuleIds: [].`);
    }
    if (
      item.category === 'language-unsupported' &&
      (item.expectedLanguage !== 'unknown' || item.expectReading !== false)
    ) {
      issues.push(
        `${where}: language-unsupported items require expectedLanguage "unknown" and expectReading false.`,
      );
    }
    normalizedItems.push({
      id: item.id,
      text: item.text,
      category: item.category,
      expectedLanguage: item.expectedLanguage,
      expectedRuleIds: Array.isArray(item.expectedRuleIds)
        ? normalizeRuleSet(item.expectedRuleIds.filter((ruleId) => RULE_ID_SET.has(ruleId)))
        : [],
      expectReading: item.expectReading,
      notes: typeof item.notes === 'string' ? item.notes : '',
    });
  });
  return {
    issues,
    normalized: {
      schemaVersion: 1,
      corpusId: data.corpusId,
      title: data.title,
      provenance: data.provenance,
      license: data.license,
      annotator: data.annotator,
      createdAt: data.createdAt,
      annotationFrozenAt: data.annotationFrozenAt,
      samplingNotes: data.samplingNotes ?? '',
      independenceAttestation: {
        writtenWithoutEngineOutput:
          data.independenceAttestation?.writtenWithoutEngineOutput === true,
        notDerivedFromSyntheticFixtures:
          data.independenceAttestation?.notDerivedFromSyntheticFixtures === true,
      },
      items: normalizedItems,
    },
  };
}

let enginePromise = null;
async function loadLanguageEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const server = await createServer({
        root,
        appType: 'custom',
        logLevel: 'silent',
        server: { middlewareMode: true, hmr: false },
      });
      try {
        return await server.ssrLoadModule('/packages/language-engine/src/index.ts');
      } finally {
        await server.close();
      }
    })();
  }
  return enginePromise;
}

function engineAnalyzer(engine) {
  return (text) => {
    const report = engine.analyzeText(text);
    return {
      language: report.language.code,
      findings: report.findings.map((finding) => finding.ruleId),
      readingProduced: report.reading !== null,
    };
  };
}

function evaluateCorpus(corpus, analyzer) {
  const rows = corpus.items.map((item) => {
    const report = analyzer(item.text);
    const detectedRuleIds = normalizeRuleSet(report.findings);
    const expectedSet = new Set(item.expectedRuleIds);
    const detectedSet = new Set(detectedRuleIds);
    return {
      id: item.id,
      category: item.category,
      expectedLanguage: item.expectedLanguage,
      detectedLanguage: report.language,
      expectedRuleIds: item.expectedRuleIds,
      detectedRuleIds,
      falsePositiveRuleIds: detectedRuleIds.filter((ruleId) => !expectedSet.has(ruleId)),
      falseNegativeRuleIds: item.expectedRuleIds.filter((ruleId) => !detectedSet.has(ruleId)),
      exactRuleSetMatch:
        item.expectedRuleIds.length === detectedRuleIds.length &&
        item.expectedRuleIds.every((ruleId, index) => ruleId === detectedRuleIds[index]),
      expectReading: item.expectReading,
      readingProduced: report.readingProduced,
      notes: item.notes,
    };
  });
  const metrics = scoreRows(rows);
  const categoriesCovered = new Set(corpus.items.map((item) => item.category));
  const ruleCategories = new Set(
    corpus.items.flatMap((item) => item.expectedRuleIds.map((ruleId) => ruleId.split('.')[0])),
  );
  const hasNonEnglish = corpus.items.some((item) => item.expectedLanguage === 'unknown');
  const minimumSizeMet = corpus.items.length >= 30;
  const categoryCoverageMet = ruleCategories.size >= 4;
  const qualification = {
    minimumSize: { required: 30, actual: corpus.items.length, met: minimumSizeMet },
    ruleCategoryCoverage: {
      required: 4,
      actual: ruleCategories.size,
      categories: [...ruleCategories].sort(),
      met: categoryCoverageMet,
    },
    nonEnglishIncluded: hasNonEnglish,
    cleanItemsIncluded: categoriesCovered.has('clean'),
    independentAttestationRecorded: true,
    meetsKitMinimumRequirements:
      minimumSizeMet && categoryCoverageMet && hasNonEnglish && categoriesCovered.has('clean'),
    note: 'Meeting kit minimums does not automatically close LEX-D002; the supervisory reviewer must confirm provenance and freeze.',
  };
  return { rows, metrics, qualification };
}

function validateTemplateFiles() {
  const issues = [];
  const jsonPath = resolve(kitDir, 'corpus.template.json');
  const csvPath = resolve(kitDir, 'corpus.template.csv');
  if (!existsSync(jsonPath)) issues.push('Missing evaluation/independent-kit/corpus.template.json');
  if (!existsSync(csvPath)) issues.push('Missing evaluation/independent-kit/corpus.template.csv');
  if (issues.length > 0) return issues;
  let template;
  try {
    template = JSON.parse(readFileSync(jsonPath, 'utf8'));
  } catch (error) {
    issues.push(`JSON template is not valid JSON: ${error.message}`);
    return issues;
  }
  if (template.schemaVersion !== 1) issues.push('JSON template schemaVersion must be 1.');
  if (!Array.isArray(template.items) || template.items.length !== 0) {
    issues.push('JSON template items must be an empty array.');
  }
  const expectedTopKeys = [
    'schemaVersion',
    'corpusId',
    'title',
    'provenance',
    'license',
    'annotator',
    'createdAt',
    'annotationFrozenAt',
    'independenceAttestation',
    'samplingNotes',
    'items',
  ];
  for (const key of expectedTopKeys) {
    if (!(key in template)) issues.push(`JSON template is missing key "${key}".`);
  }
  if (
    template.independenceAttestation?.writtenWithoutEngineOutput !== false ||
    template.independenceAttestation?.notDerivedFromSyntheticFixtures !== false
  ) {
    issues.push('JSON template attestation booleans must default to false (not yet attested).');
  }
  const csvLines = readFileSync(csvPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  if (
    csvLines.length !== 1 ||
    csvLines[0] !== 'id,text,category,expectedLanguage,expectedRuleIds,expectReading,notes'
  ) {
    issues.push('CSV template must contain exactly the documented header row and no data rows.');
  }
  const catalogPath = resolve(kitDir, 'rule-catalog.json');
  if (!existsSync(catalogPath)) {
    issues.push('Missing evaluation/independent-kit/rule-catalog.json');
  } else {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
    const catalogIds = (catalog.rules ?? []).map((rule) => rule.id).sort();
    const expectedRuleIds = [...RULE_IDS].sort();
    if (
      catalogIds.length !== expectedRuleIds.length ||
      catalogIds.some((id, index) => id !== expectedRuleIds[index])
    ) {
      issues.push('rule-catalog.json must list exactly the 36 engine rule IDs.');
    }
  }
  return issues;
}

async function runSelfTest(outPath) {
  const assertions = [];
  const assert = (id, condition, detail) => {
    assertions.push({ id, passed: Boolean(condition), detail });
  };

  assert(
    'rule-id-count',
    RULE_IDS.length === 36 && new Set(RULE_IDS).size === 36,
    `RULE_IDS=${RULE_IDS.length}, unique=${new Set(RULE_IDS).size}.`,
  );

  const wilson = wilsonInterval(5, 10);
  assert(
    'wilson-5-of-10',
    Math.abs(wilson.lower - 0.236593) < 0.001 && Math.abs(wilson.upper - 0.763407) < 0.001,
    `5/10 95% Wilson=[${wilson.lower}, ${wilson.upper}].`,
  );
  const wilsonZero = wilsonInterval(0, 10);
  assert(
    'wilson-zero-of-10',
    wilsonZero.lower === 0 && Math.abs(wilsonZero.upper - 0.277532) < 0.001,
    `0/10 95% Wilson=[${wilsonZero.lower}, ${wilsonZero.upper}].`,
  );
  assert('wilson-n-zero', wilsonInterval(0, 0) === null, 'n=0 returns null.');
  assert('ratio-zero-denominator', ratio(0, 0) === null, '0/0 ratio returns null.');

  const stubRows = [
    {
      id: 'stub-1',
      category: 'spelling',
      expectedLanguage: 'en',
      detectedLanguage: 'en',
      expectedRuleIds: ['spelling.common-misspelling', 'spelling.missing-apostrophe'],
      detectedRuleIds: ['grammar.repeated-word', 'spelling.common-misspelling'],
      expectReading: true,
      readingProduced: true,
    },
    {
      id: 'stub-2',
      category: 'clean',
      expectedLanguage: 'en',
      detectedLanguage: 'en',
      expectedRuleIds: [],
      detectedRuleIds: [],
      expectReading: true,
      readingProduced: true,
    },
    {
      id: 'stub-3',
      category: 'language-unsupported',
      expectedLanguage: 'unknown',
      detectedLanguage: 'en',
      expectedRuleIds: [],
      detectedRuleIds: ['capitalization.sentence-start'],
      expectReading: false,
      readingProduced: true,
    },
  ];
  const stubMetrics = scoreRows(stubRows);
  const close = (actual, expected) => Math.abs(actual - expected) <= 1e-6;
  assert(
    'micro-metrics',
    stubMetrics.findingLevel.truePositives === 1 &&
      stubMetrics.findingLevel.falsePositives === 2 &&
      stubMetrics.findingLevel.falseNegatives === 1 &&
      close(stubMetrics.findingLevel.precision, 1 / 3) &&
      close(stubMetrics.findingLevel.recall, 0.5) &&
      close(stubMetrics.findingLevel.f1, 0.4),
    `TP=1 FP=2 FN=1 => P=${stubMetrics.findingLevel.precision}, R=${stubMetrics.findingLevel.recall}, F1=${stubMetrics.findingLevel.f1}.`,
  );
  assert(
    'item-and-classification-metrics',
    stubMetrics.itemLevel.exactRuleSetMatches === 1 &&
      close(stubMetrics.itemLevel.exactRuleSetMatchRate, 1 / 3) &&
      stubMetrics.classification.languageMatches === 2 &&
      close(stubMetrics.classification.languageAgreement, 2 / 3) &&
      stubMetrics.classification.readingMatches === 2 &&
      close(stubMetrics.classification.readingAgreement, 2 / 3) &&
      stubMetrics.cleanAndUnsupported.itemsWithAnyUnexpectedFinding === 1 &&
      close(stubMetrics.cleanAndUnsupported.itemFalsePositiveRate, 0.5),
    `exact=1/3, language=2/3, reading=2/3, clean/unsupported unexpected=1/2.`,
  );

  const baseCorpus = {
    schemaVersion: 1,
    corpusId: 'stub-corpus',
    title: 'Stub',
    provenance: 'Written inside evaluator self-test only.',
    license: 'MIT',
    annotator: 'self-test',
    createdAt: '2026-12-24T00:00:00.000Z',
    annotationFrozenAt: '2026-12-24T00:00:00.000Z',
    independenceAttestation: {
      writtenWithoutEngineOutput: true,
      notDerivedFromSyntheticFixtures: true,
    },
    samplingNotes: '',
    items: [
      {
        id: 'stub-1',
        text: 'We dont need to bring the printed slides.',
        category: 'spelling',
        expectedLanguage: 'en',
        expectedRuleIds: ['spelling.missing-apostrophe'],
        expectReading: true,
      },
    ],
  };
  const valid = validateCorpus(structuredClone(baseCorpus));
  assert(
    'validation-accepts-valid',
    valid.issues.length === 0,
    valid.issues.join('; ') || 'no issues',
  );

  const duplicate = structuredClone(baseCorpus);
  duplicate.items.push({ ...duplicate.items[0] });
  assert(
    'validation-rejects-duplicate-id',
    validateCorpus(duplicate).issues.some((issue) => issue.includes('duplicates')),
    'duplicate id reported.',
  );
  const unknownRule = structuredClone(baseCorpus);
  unknownRule.items[0].expectedRuleIds = ['fake.rule'];
  assert(
    'validation-rejects-unknown-rule',
    validateCorpus(unknownRule).issues.some((issue) => issue.includes('unknown rule id')),
    'unknown rule reported.',
  );
  const cleanWithRule = structuredClone(baseCorpus);
  cleanWithRule.items[0].category = 'clean';
  assert(
    'validation-rejects-clean-with-rule',
    validateCorpus(cleanWithRule).issues.some((issue) => issue.includes('clean items')),
    'clean item with rule reported.',
  );
  const unattested = structuredClone(baseCorpus);
  unattested.independenceAttestation.writtenWithoutEngineOutput = false;
  assert(
    'validation-requires-independence-attestation',
    validateCorpus(unattested).issues.some((issue) => issue.includes('independenceAttestation')),
    'false attestation reported.',
  );
  const empty = structuredClone(baseCorpus);
  empty.items = [];
  assert(
    'validation-rejects-empty-for-evaluation',
    validateCorpus(empty).issues.some((issue) => issue.includes('at least one')),
    'empty corpus rejected for scoring.',
  );
  assert(
    'validation-allows-empty-template',
    validateCorpus(empty, { allowEmpty: true }).issues.length === 0,
    'allowEmpty accepts empty template structure.',
  );
  const templateIssues = validateTemplateFiles();
  assert(
    'frozen-templates-valid',
    templateIssues.length === 0,
    templateIssues.join('; ') || 'templates and catalog valid.',
  );

  let engine = null;
  let engineError = null;
  try {
    engine = await loadLanguageEngine();
  } catch (error) {
    engineError = error instanceof Error ? error.message : String(error);
  }
  assert(
    'engine-loaded',
    engine !== null,
    engineError ?? 'Vite SSR loaded @lexion/language-engine.',
  );
  if (engine) {
    const clean = engine.analyzeText('The library opens at nine every morning.');
    assert(
      'engine-smoke-clean',
      clean.language.code === 'en' && clean.reading !== null && clean.findings.length === 0,
      `clean: language=${clean.language.code}, findings=${clean.findings.length}, reading=${clean.reading !== null}.`,
    );
    const contraction = engine.analyzeText(
      'We dont need to bring the printed slides to the workshop.',
    );
    const contractionIds = contraction.findings.map((finding) => finding.ruleId);
    assert(
      'engine-smoke-finding',
      contractionIds.includes('spelling.missing-apostrophe'),
      `contraction rule ids=${contractionIds.join(', ')}.`,
    );
    const french = engine.analyzeText(
      'Les \u00e9tudiants r\u00e9visent leurs notes chaque soir avant le cours.',
    );
    assert(
      'engine-smoke-unknown-language',
      french.language.code === 'unknown' && french.findings.length === 0 && french.reading === null,
      `unknown-language sample: language=${french.language.code}.`,
    );
    const unknownFindings = contraction.findings
      .map((finding) => finding.ruleId)
      .filter((ruleId) => !RULE_ID_SET.has(ruleId));
    assert(
      'engine-findings-in-catalog',
      unknownFindings.length === 0,
      `findings outside catalog=${unknownFindings.length}.`,
    );
  }

  const failed = assertions.filter((item) => !item.passed);
  const record = {
    generatedAt: new Date().toISOString(),
    command: process.argv.slice(1).join(' '),
    status: failed.length === 0 ? 'passed' : 'failed',
    evaluationExecuted: false,
    note: 'Self-test only: validates scoring math, corpus validation, frozen templates and engine smoke. No independent corpus was evaluated; LEX-D002 remains open.',
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    assertions,
    passed: assertions.length - failed.length,
    total: assertions.length,
  };
  writeJson(resolve(outPath), record);
  console.log(
    `evaluator self-test ${record.status}: ${record.passed}/${record.total} assertions passed.`,
  );
  for (const item of assertions) {
    console.log(`  [${item.passed ? 'pass' : 'FAIL'}] ${item.id}: ${item.detail}`);
  }
  console.log(`record: ${resolve(outPath)}`);
  if (failed.length > 0) process.exitCode = 1;
}

async function runEvaluation(corpusPath, outPath) {
  const resolvedCorpus = resolve(corpusPath);
  if (!existsSync(resolvedCorpus)) {
    console.error(`Corpus file not found: ${resolvedCorpus}`);
    process.exitCode = 1;
    return;
  }
  const raw = readFileSync(resolvedCorpus);
  let parsed;
  try {
    parsed = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    console.error(
      `Corpus is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
    return;
  }
  const { issues, normalized } = validateCorpus(parsed);
  if (issues.length > 0) {
    console.error(`Corpus failed validation (${issues.length} issue(s)):`);
    for (const issue of issues.slice(0, 50)) console.error(`  - ${issue}`);
    process.exitCode = 1;
    return;
  }
  const engine = await loadLanguageEngine();
  const enginePackage = JSON.parse(
    readFileSync(resolve(root, 'packages', 'language-engine', 'package.json'), 'utf8'),
  );
  const { rows, metrics, qualification } = evaluateCorpus(normalized, engineAnalyzer(engine));
  const record = {
    generatedAt: new Date().toISOString(),
    command: process.argv.slice(1).join(' '),
    status: 'evaluated',
    engine: {
      package: enginePackage.name,
      version: enginePackage.version,
      loader: 'vite SSR module loader (local source, no network)',
    },
    corpus: {
      sourcePath: resolvedCorpus,
      sha256: sha256(raw),
      bytes: raw.length,
      schemaVersion: normalized.schemaVersion,
      corpusId: normalized.corpusId,
      title: normalized.title,
      provenance: normalized.provenance,
      license: normalized.license,
      annotator: normalized.annotator,
      createdAt: normalized.createdAt,
      annotationFrozenAt: normalized.annotationFrozenAt,
      samplingNotes: normalized.samplingNotes,
      independenceAttestation: normalized.independenceAttestation,
      items: normalized.items.length,
    },
    metrics,
    qualification,
    items: rows,
    limitations: [
      'Metrics describe only this corpus; they are not general-world accuracy claims.',
      'Wilson intervals quantify binomial sampling uncertainty only and do not correct annotation error or selection bias.',
      'Independent qualification is confirmed by supervisory review, not by this script.',
    ],
  };
  const target = resolve(outPath);
  writeJson(target, record);
  console.log(`Independent evaluation scored ${normalized.items.length} item(s).`);
  console.log(
    `  finding-level: TP=${metrics.findingLevel.truePositives} FP=${metrics.findingLevel.falsePositives} FN=${metrics.findingLevel.falseNegatives} precision=${metrics.findingLevel.precision} recall=${metrics.findingLevel.recall} F1=${metrics.findingLevel.f1}`,
  );
  console.log(
    `  item exact-set match rate=${metrics.itemLevel.exactRuleSetMatchRate} language agreement=${metrics.classification.languageAgreement}`,
  );
  console.log(
    `  kit minimum requirements met=${qualification.meetsKitMinimumRequirements}; supervisory review still required.`,
  );
  console.log(`record: ${target}`);
}

if (hasFlag('--help') || hasFlag('-h')) {
  console.log(
    [
      'Usage: node scripts/evaluate-independent-corpus.mjs [options]',
      '',
      'Options:',
      '  --check-template         Validate frozen templates and rule catalog only.',
      '  --self-test [--out p]    Run metric/validation/engine smoke self-test.',
      '  --corpus <file.json>     Score a completed independent corpus.',
      '  --out <file.json>        Output path for the result/self-test record.',
      '  --help                   Show this help.',
    ].join('\n'),
  );
} else if (hasFlag('--check-template')) {
  const issues = validateTemplateFiles();
  if (issues.length > 0) {
    console.error(`Template check failed (${issues.length} issue(s)):`);
    for (const issue of issues) console.error(`  - ${issue}`);
    process.exitCode = 1;
  } else {
    console.log('Independent evaluation kit templates and rule catalog are valid (0 items).');
  }
} else if (hasFlag('--self-test')) {
  await runSelfTest(argValue('--out', defaultSelfTestOut));
} else if (argValue('--corpus')) {
  await runEvaluation(argValue('--corpus'), argValue('--out', defaultResultOut));
} else {
  console.error(
    'Nothing requested. Use --help, --check-template, --self-test or --corpus <file.json>.',
  );
  process.exitCode = 1;
}
