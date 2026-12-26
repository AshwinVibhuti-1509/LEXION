import { describe, expect, it } from 'vitest';
import { LIMITS } from '@lexion/contracts';
import { analyzeText, lookupVocabulary } from '@lexion/language-engine';

describe('language engine — core behaviour', () => {
  it('returns no findings for clean English prose and builds a reading report', () => {
    const report = analyzeText(
      'The library opens at nine every morning. Visitors are welcome to read quietly in the main room.',
    );
    expect(report.language.code).toBe('en');
    expect(report.findings).toEqual([]);
    expect(report.reading).not.toBeNull();
    expect(report.reading?.summary.length).toBeGreaterThan(0);
    expect(report.summary.words).toBeGreaterThan(10);
  });

  it('reports findings with the full evidence contract', () => {
    const report = analyzeText('we dont have the notes, and she hasnt finished the reading.');
    expect(report.language.code).toBe('en');
    expect(report.findings.length).toBeGreaterThan(0);
    for (const finding of report.findings) {
      expect(finding.fragment.text.length).toBeGreaterThan(0);
      expect(finding.observation.length).toBeGreaterThan(0);
      expect(finding.explanation.length).toBeGreaterThan(0);
      expect(finding.rule.length).toBeGreaterThan(0);
      expect(finding.evidence.length).toBeGreaterThan(0);
      expect(['high', 'medium', 'low']).toContain(finding.confidence);
      expect(Array.isArray(finding.limitations)).toBe(true);
      expect(finding.fragment.end).toBeGreaterThanOrEqual(finding.fragment.start);
      expect(finding.id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('finds agreement, word-choice, punctuation and repeated-comma problems', () => {
    const ids = (text: string) => analyzeText(text).findings.map((finding) => finding.ruleId);
    expect(ids('She go to the library every Saturday morning.')).toContain(
      'grammar.subject-verb.pronoun-base',
    );
    expect(ids('Their are many reasons to review the evidence carefully.')).toContain(
      'word-choice.their-there',
    );
    expect(ids('The lesson ended early , so we reviewed our notes.')).toContain(
      'punctuation.space-before',
    );
    expect(ids('We packed our books,, notebooks and pens for the seminar.')).toContain(
      'punctuation.repeated-comma',
    );
    expect(ids('We have finished the assignment yesterday.')).toContain(
      'grammar.tense.present-perfect-finished-time',
    );
  });

  it('skips grammar and reading for text that is not recognised as English', () => {
    const report = analyzeText(
      'Les étudiants révisent leurs notes chaque soir avant le cours de linguistique.',
    );
    expect(report.language.code).toBe('unknown');
    expect(report.findings).toEqual([]);
    expect(report.reading).toBeNull();
    expect(report.limitations.join(' ')).toMatch(/English/i);
  });

  it('handles empty, whitespace and non-linguistic input explicitly', () => {
    for (const input of ['', '   \n\t  ', '🙂🙂🙂 12345 !!!', 'null\u0000\u0000']) {
      const report = analyzeText(input);
      expect(report.findings).toEqual([]);
      expect(report.summary.findingCount).toBe(0);
    }
    const empty = analyzeText('   ');
    expect(empty.language.code).toBe('unknown');
    expect(empty.limitations.length).toBeGreaterThan(0);
  });

  it('truncates oversized input at a boundary and flags it', () => {
    const paragraph = 'The students review their notes carefully before the seminar each week. ';
    const longText = paragraph.repeat(600);
    const report = analyzeText(longText, { maxChars: 1_500 });
    expect(report.summary.truncated).toBe(true);
    expect(report.summary.characters).toBeLessThanOrEqual(1_500);
    expect(report.limitations.join(' ')).toMatch(/truncat|limit/i);
    expect(report.findings.length).toBeLessThanOrEqual(LIMITS.maxFindings);
  });

  it('is deterministic across repeated runs', () => {
    const text =
      'Each of the participants have a different reason for joining, and they should of started earlier.';
    expect(analyzeText(text)).toEqual(analyzeText(text));
  });

  it('caps findings at maxFindings', () => {
    const noisy = 'She go to the library every day, and she dont bring her notes. '.repeat(30);
    const report = analyzeText(noisy, { maxFindings: 5 });
    expect(report.findings.length).toBeLessThanOrEqual(5);
  });
});

describe('vocabulary lookup', () => {
  it('returns an original lexicon entry with template examples for a known word', () => {
    const lookup = lookupVocabulary('accurate');
    expect(lookup.status).toBe('found');
    expect(lookup.entries.length).toBeGreaterThan(0);
    expect(lookup.entries[0]?.definition.length).toBeGreaterThan(5);
    expect(lookup.templateExamples.length).toBeGreaterThan(0);
    expect(lookup.limitations.length).toBeGreaterThan(0);
  });

  it('resolves simple inflections to a lemma candidate', () => {
    const lookup = lookupVocabulary('mitigated');
    expect(lookup.normalized).toBe('mitigated');
    expect(['found', 'unknown']).toContain(lookup.status);
    if (lookup.status === 'found') {
      expect(lookup.entries.some((entry) => entry.word === 'mitigate')).toBe(true);
    }
  });

  it('reports unknown words explicitly and never fabricates a definition', () => {
    const lookup = lookupVocabulary('zzqxwv');
    expect(lookup.status).toBe('unknown');
    expect(lookup.entries).toEqual([]);
    expect(lookup.templateExamples).toEqual([]);
    expect(lookup.limitations.join(' ')).toMatch(/not in the built-in/i);
  });

  it('offers a context-based part-of-speech hint without claiming certainty', () => {
    const inSentence = lookupVocabulary('careful', {
      context: 'The summary is careful and clear.',
    });
    expect(inSentence.partOfSpeechHint).toBe('likely-adjective');
    expect(inSentence.contextNote).toMatch(/context/i);
    const afterDeterminer = lookupVocabulary('careful', { context: 'The careful mattered.' });
    expect(afterDeterminer.partOfSpeechHint).toBe('likely-noun');
    expect(afterDeterminer.status).toBe('found');
    const noContext = lookupVocabulary('careful');
    expect(noContext.partOfSpeechHint).toBe('likely-adjective');
    expect(noContext.contextNote).toMatch(/no context/i);
  });
});
