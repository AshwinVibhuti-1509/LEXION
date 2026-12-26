import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeText } from '@lexion/language-engine';
import { LANGUAGE_FIXTURES, READING_BENCHMARK_TEXT } from '@lexion/test-fixtures';

interface FixtureOutcome {
  id: string;
  category: string;
  expectedRuleIds: string[];
  detectedRuleIds: string[];
  falsePositives: string[];
  falseNegatives: string[];
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor(fraction * sorted.length));
  return sorted[index]!;
}

function measure(
  text: string,
  runs: number,
): { runs: number; minMs: number; medianMs: number; p95Ms: number; maxMs: number } {
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    analyzeText(text);
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    runs,
    minMs: Number(sorted[0]!.toFixed(3)),
    medianMs: Number(percentile(sorted, 0.5).toFixed(3)),
    p95Ms: Number(percentile(sorted, 0.95).toFixed(3)),
    maxMs: Number(sorted.at(-1)!.toFixed(3)),
  };
}

describe('language engine benchmark (synthetic fixtures, measured)', () => {
  it('measures false positives and false negatives across the fixture registry', () => {
    const outcomes: FixtureOutcome[] = [];
    let truePositives = 0;
    let falsePositives = 0;
    let falseNegatives = 0;
    let unsupportedHandled = 0;

    for (const fixture of LANGUAGE_FIXTURES) {
      const report = analyzeText(fixture.text);
      const detected = [...new Set(report.findings.map((finding) => finding.ruleId))].sort();
      const expected = [...fixture.expectedRuleIds].sort();
      const expectedSet = new Set(expected);
      const detectedSet = new Set(detected);
      const fp = detected.filter((ruleId) => !expectedSet.has(ruleId));
      const fn = expected.filter((ruleId) => !detectedSet.has(ruleId));
      truePositives += detected.filter((ruleId) => expectedSet.has(ruleId)).length;
      falsePositives += fp.length;
      falseNegatives += fn.length;
      outcomes.push({
        id: fixture.id,
        category: fixture.category,
        expectedRuleIds: expected,
        detectedRuleIds: detected,
        falsePositives: fp,
        falseNegatives: fn,
      });
      expect(report.language.code).toBe(fixture.expectedLanguage);
      if (fixture.category === 'language-unsupported') {
        unsupportedHandled += 1;
        expect(report.findings).toEqual([]);
        expect(report.limitations.length).toBeGreaterThan(0);
      } else {
        expect(Boolean(report.reading)).toBe(fixture.expectReading);
      }
    }

    const totalExpected = truePositives + falseNegatives;
    const precision =
      truePositives + falsePositives === 0 ? 1 : truePositives / (truePositives + falsePositives);
    const recall = totalExpected === 0 ? 1 : truePositives / totalExpected;
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

    const result = {
      generatedAt: new Date().toISOString(),
      fixtureCount: LANGUAGE_FIXTURES.length,
      unsupportedFixtures: unsupportedHandled,
      truePositives,
      falsePositives,
      falseNegatives,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      mismatches: outcomes.filter(
        (outcome) => outcome.falsePositives.length > 0 || outcome.falseNegatives.length > 0,
      ),
      perFixture: outcomes,
    };

    const outputDir = resolve(process.cwd(), 'evidence', 'm09', 'benchmarks');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(
      resolve(outputDir, 'language-fp-fn.json'),
      `${JSON.stringify(result, null, 2)}\n`,
      'utf8',
    );

    // The benchmark asserts what the curated rule set promises: no false positives,
    // no false negatives, and at least 40 fixtures exercising every rule family.
    expect(result.fixtureCount).toBeGreaterThanOrEqual(40);
    expect(result.falsePositives, JSON.stringify(result.mismatches)).toBe(0);
    expect(result.falseNegatives, JSON.stringify(result.mismatches)).toBe(0);
    expect(result.precision).toBe(1);
    expect(result.recall).toBe(1);
  });

  it('measures analysis latency on the reading benchmark text and records reading output', () => {
    const report = analyzeText(READING_BENCHMARK_TEXT);
    expect(report.reading).not.toBeNull();
    const reading = report.reading!;
    expect(reading.summary.length).toBeGreaterThan(40);
    expect(report.summary.words).toBeGreaterThan(100);
    expect(reading.paragraphs.length).toBeGreaterThanOrEqual(3);
    expect(reading.sentences.length).toBeGreaterThan(8);
    expect(reading.keywords.length).toBeGreaterThan(3);

    const timing = measure(READING_BENCHMARK_TEXT, 25);
    const largeText = Array.from({ length: 40 }, () => READING_BENCHMARK_TEXT).join('\n\n');
    const largeTiming = measure(largeText, 5);

    const result = {
      generatedAt: new Date().toISOString(),
      textCharacters: READING_BENCHMARK_TEXT.length,
      summary: report.summary,
      reading: {
        paragraphCount: reading.paragraphs.length,
        sentenceCount: reading.sentences.length,
        keywordCount: reading.keywords.length,
        topKeywords: reading.keywords.slice(0, 8),
        readability: reading.readability,
        summary: reading.summary,
        summaryMethod: reading.summaryMethod,
        mainIdea: reading.mainIdea,
        evidence: reading.evidence,
      },
      timing,
      largeInput: {
        characters: largeText.length,
        ...largeTiming,
      },
      environment: { node: process.version, platform: process.platform, arch: process.arch },
    };
    const outputDir = resolve(process.cwd(), 'evidence', 'm09', 'benchmarks');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(
      resolve(outputDir, 'language-reading.json'),
      `${JSON.stringify(result, null, 2)}\n`,
      'utf8',
    );

    expect(timing.runs).toBe(25);
    expect(timing.medianMs).toBeGreaterThan(0);
    expect(largeTiming.maxMs).toBeLessThan(30_000);
  });
});
