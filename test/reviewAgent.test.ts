import test from 'node:test';
import assert from 'node:assert/strict';
import { CodeReviewAgent } from '../src/reviewAgent.js';
import { mergeSettings } from '../src/settings.js';
import type { ModelProvider } from '../src/modelProvider.js';
import type { GenerateTextInput } from '../src/modelProvider.js';

function providerReturning(text: string): ModelProvider {
  return {
    async call() {
      return text;
    },
  };
}

const settings = mergeSettings({ reviewDepth: 'standard' });

test('parses findings, normalises severity and blocks on critical findings', async () => {
  const agent = new CodeReviewAgent(
    providerReturning(
      JSON.stringify({
        findings: [
          {
            severity: 'CRITICAL',
            category: 'Security',
            filePath: 'src/a.ts',
            lineNumber: '12',
            problemDescription: 'Injection',
            recommendedCorrection: 'Use a parameterised query',
            confidence: '0.9',
            resolutionStatus: 'open',
          },
        ],
      }),
    ),
    settings,
  );
  const report = await agent.review('diff', '', 'ollama/qwen');
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].severity, 'Critical');
  assert.equal(report.findings[0].lineNumber, 12);
  assert.equal(report.findings[0].confidenceLevel, 0.9);
  assert.equal(report.verdict, 'CHANGES REQUIRED');
});

test('accepts fenced JSON and maps medium findings to manual review', async () => {
  const agent = new CodeReviewAgent(
    providerReturning(
      '```json\n{"findings":[{"severity":"medium","category":"Quality","description":"Slow","recommendation":"Cache"}]}\n```',
    ),
    settings,
  );
  const report = await agent.review('diff', '', 'ollama/qwen');
  assert.equal(report.findings[0].severity, 'Medium');
  assert.equal(report.findings[0].problemDescription, 'Slow');
  assert.equal(report.verdict, 'MANUAL REVIEW REQUIRED');
});

test('an empty findings array approves', async () => {
  const agent = new CodeReviewAgent(providerReturning('{"findings":[]}'), settings);
  const report = await agent.review('diff', '', 'ollama/qwen');
  assert.equal(report.verdict, 'APPROVED');
});

test('malformed output withholds approval', async () => {
  const agent = new CodeReviewAgent(providerReturning('not json at all'), settings);
  await assert.rejects(agent.review('diff', '', 'ollama/qwen'), /invalid structured output|approval withheld/i);
});

test('JSON without a findings array withholds approval', async () => {
  const agent = new CodeReviewAgent(providerReturning('{"verdict":"APPROVED"}'), settings);
  await assert.rejects(agent.review('diff', '', 'ollama/qwen'), /no findings array/i);
});

test('prompt contains depth instructions and the untrusted-input warning', async () => {
  let prompt = '';
  const provider: ModelProvider = {
    async call(_model, value) {
      prompt = value;
      return '{"findings":[]}';
    },
  };
  const agent = new CodeReviewAgent(provider, mergeSettings({ reviewDepth: 'security' }));
  await agent.review('+const x = 1;', 'context', 'ollama/qwen');
  assert.match(prompt, /security vulnerabilities/i);
  assert.match(prompt, /untrusted input/i);
  assert.match(prompt, /DIFF:/);
});

test('provider waits for slow responses instead of timing out', async () => {
  const { OpenCodeProviderAdapter } = await import('../src/modelProvider.js');
  const adapter = new OpenCodeProviderAdapter(async () => {
    return await new Promise<string>(resolve => setTimeout(() => resolve('completed'), 100));
  });

  assert.equal(await adapter.call('ollama/qwen', 'prompt'), 'completed');
});

test('provider still supports cooperative cancellation', async () => {
  const { OpenCodeProviderAdapter, ModelProviderError } = await import('../src/modelProvider.js');
  const adapter = new OpenCodeProviderAdapter(async ({ signal }: GenerateTextInput) => {
    return await new Promise<string>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  });
  const controller = new AbortController();
  const pending = adapter.call('ollama/qwen', 'prompt', controller.signal);
  controller.abort(new Error('cancelled by test'));

  await assert.rejects(
    pending,
    (error: unknown) =>
      error instanceof ModelProviderError &&
      /cancelled by test/.test(error.message) &&
      /ollama\/qwen/.test(error.message),
  );
});
