import { describe, expect, it } from 'vitest';
import {
  AutomationPlanSchema,
  ExtensionRequestSchema,
  ExtensionSettingsPatchSchema,
  ExtensionSettingsSchema,
  LIMITS,
  LanguageReportSchema,
  MESSAGE_PROTOCOL_VERSION,
  createDefaultSettings,
} from '@lexion/contracts';
import { analyzeText } from '@lexion/language-engine';

describe('message protocol contracts', () => {
  it('accepts a well-formed ping request and rejects protocol drift', () => {
    const valid = ExtensionRequestSchema.safeParse({
      protocolVersion: MESSAGE_PROTOCOL_VERSION,
      id: 'req-12345678',
      type: 'lexion.ping',
      payload: {},
    });
    expect(valid.success).toBe(true);

    const wrongVersion = ExtensionRequestSchema.safeParse({
      protocolVersion: 2,
      id: 'req-12345678',
      type: 'lexion.ping',
      payload: {},
    });
    expect(wrongVersion.success).toBe(false);
  });

  it('rejects unknown keys, short ids and malformed payloads', () => {
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: 1,
        id: 'short',
        type: 'lexion.ping',
        payload: {},
      }).success,
    ).toBe(false);
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: 1,
        id: 'req-12345678',
        type: 'lexion.ping',
        payload: {},
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: 1,
        id: 'req-12345678',
        type: 'lexion.language.analyze',
        payload: { text: '' },
      }).success,
    ).toBe(false);
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: 1,
        id: 'req-12345678',
        type: 'lexion.page.analyze',
        payload: { scope: 'page', tabId: -1 },
      }).success,
    ).toBe(false);
  });

  it('validates settings patches strictly', () => {
    expect(ExtensionSettingsPatchSchema.safeParse({ theme: 'dark' }).success).toBe(true);
    expect(ExtensionSettingsPatchSchema.safeParse({}).success).toBe(false);
    expect(ExtensionSettingsPatchSchema.safeParse({ theme: 'midnight' }).success).toBe(false);
    expect(
      ExtensionSettingsPatchSchema.safeParse({ historyEnabled: false, maxHistoryEntries: 10 })
        .success,
    ).toBe(false);
    expect(ExtensionSettingsPatchSchema.safeParse({ processingCharLimit: 1 }).success).toBe(false);
    expect(ExtensionSettingsSchema.parse(createDefaultSettings()).theme).toBe('system');
  });

  it('validates loopback-only Ollama settings and inference timeout bounds', () => {
    const defaults = ExtensionSettingsSchema.parse(createDefaultSettings());
    expect(defaults).toMatchObject({
      inferenceMode: 'deterministic-local',
      ollamaEndpoint: 'http://127.0.0.1:11434',
      ollamaModel: 'qwen3.5:9b',
      inferenceTimeoutMs: 30_000,
      speechRecognitionEnabled: false,
    });
    for (const endpoint of [
      'http://localhost:11434',
      'http://127.0.0.1:11434',
      'http://[::1]:11434',
      'https://localhost:11434/',
      '  http://127.0.0.1:11434  ',
    ]) {
      expect(
        ExtensionSettingsPatchSchema.safeParse({ ollamaEndpoint: endpoint }).success,
        endpoint,
      ).toBe(true);
    }
    for (const endpoint of [
      'https://api.example.com',
      'http://192.168.1.20:11434',
      'http://localhost.evil.test:11434',
      'http://localhost:11434/api/chat',
      'http://localhost:11434/?x=1',
      'http://localhost:11434/#frag',
      'http://user:pass@localhost:11434',
      'ftp://localhost:11434',
      'http://127.0.0.2:11434',
      'not a url',
    ]) {
      expect(
        ExtensionSettingsPatchSchema.safeParse({ ollamaEndpoint: endpoint }).success,
        endpoint,
      ).toBe(false);
    }
    expect(ExtensionSettingsPatchSchema.safeParse({ ollamaModel: 'qwen3.5:9b' }).success).toBe(
      true,
    );
    expect(
      ExtensionSettingsPatchSchema.safeParse({ ollamaModel: 'library/llama3.1:8b-instruct-q4_K_M' })
        .success,
    ).toBe(true);
    for (const model of ['', '   ', 'has space', '../evil', 'model;rm -rf', 'x'.repeat(121)]) {
      expect(ExtensionSettingsPatchSchema.safeParse({ ollamaModel: model }).success, model).toBe(
        false,
      );
    }
    expect(ExtensionSettingsPatchSchema.safeParse({ inferenceTimeoutMs: 1_000 }).success).toBe(
      true,
    );
    expect(ExtensionSettingsPatchSchema.safeParse({ inferenceTimeoutMs: 120_000 }).success).toBe(
      true,
    );
    for (const timeout of [999, 120_001, 1_000.5, -1, Number.NaN]) {
      expect(
        ExtensionSettingsPatchSchema.safeParse({ inferenceTimeoutMs: timeout }).success,
        String(timeout),
      ).toBe(false);
    }
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: MESSAGE_PROTOCOL_VERSION,
        id: 'req-12345678',
        type: 'lexion.inference.test',
        payload: { endpoint: 'https://api.example.com', model: 'qwen3.5:9b' },
      }).success,
    ).toBe(false);
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: MESSAGE_PROTOCOL_VERSION,
        id: 'req-12345678',
        type: 'lexion.inference.cancel',
        payload: { runId: 'run-12345678' },
      }).success,
    ).toBe(true);
    expect(
      ExtensionRequestSchema.safeParse({
        protocolVersion: MESSAGE_PROTOCOL_VERSION,
        id: 'req-12345678',
        type: 'lexion.page.cancel',
        payload: { runId: 'run-12345678' },
      }).success,
    ).toBe(true);
  });

  it('bounds automation plans and rejects extra keys', () => {
    const validPlan = {
      exerciseId: 'mcg-01',
      actions: [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['b'] }],
    };
    expect(AutomationPlanSchema.safeParse(validPlan).success).toBe(true);
    expect(AutomationPlanSchema.safeParse({ ...validPlan, actions: [] }).success).toBe(false);
    expect(
      AutomationPlanSchema.safeParse({
        ...validPlan,
        actions: [{ ...validPlan.actions[0], clickSelector: '#anything' }],
      }).success,
    ).toBe(false);
    expect(
      AutomationPlanSchema.safeParse({
        ...validPlan,
        actions: [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['b'] }],
        script: 'alert(1)',
      }).success,
    ).toBe(false);
    const tooMany = Array.from({ length: LIMITS.maxAutomationActions + 1 }, () => ({
      kind: 'advance',
      direction: 'next',
    }));
    expect(AutomationPlanSchema.safeParse({ exerciseId: 'mcg-01', actions: tooMany }).success).toBe(
      false,
    );
  });

  it('produces language reports that satisfy the strict schema', () => {
    const report = analyzeText(
      'The library opens at nine every morning. Visitors are welcome to read quietly.',
    );
    expect(LanguageReportSchema.safeParse(report).success).toBe(true);
    expect(['high', 'medium', 'low']).toContain(report.findings[0]?.confidence ?? 'high');
  });
});
