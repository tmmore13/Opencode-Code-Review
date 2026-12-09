import { createHash } from 'crypto';
import { Plugin } from '@opencode/plugin';
import { Schema } from 'effect';
import { CodeReviewRpc } from './contract.js';
import { PrefsSchema, defaultPrefs, prefsToSettings, settingsToPrefs, type Prefs } from './prefs.js';
import { isLocalProvider, mergeSettings, type ReviewDepth } from './settings.js';
import { OpenCodeProviderAdapter, formatModelRef, parseModelRef } from './modelProvider.js';
import { WorkflowOrchestrator } from './workflowOrchestrator.js';
import { ValidationEngine } from './validationEngine.js';
import { getCommitHash, getDiff, getFullProjectDiff, getStatus } from './gitIntegration.js';
import { toJSON, toMarkdown, toSARIF, toValidationMarkdown } from './reviewReport.js';
import { redactSecretValues, scanForSecrets } from './secretScanner.js';

const STORAGE_KEY = 'prefs';
const PROVIDER_TIMEOUT_MS = 300_000;

function decodePrefs(value: unknown): Prefs | null {
  if (value === undefined) return null;
  try {
    // Round-trip through the merger so old, partial or malformed stored values
    // (including `null` model fields) can never disable a quality gate.
    const settings = mergeSettings(prefsToSettings(value as Partial<Prefs>));
    return schemaPrefs(settingsToPrefs(settings));
  } catch {
    return null;
  }
}

function schemaPrefs(prefs: Prefs): Prefs {
  // Validate the exact shape that travels over RPC and into the window store.
  return Schema.decodeUnknownSync(PrefsSchema)(prefs);
}

function storageValue(prefs: Prefs): Schema.Json {
  const payload: Record<string, unknown> = { ...prefs };
  if (payload.reviewerModel === undefined) delete payload.reviewerModel;
  return payload as Schema.Json;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default Plugin.define({
  id: 'code-review',
  async setup(ctx) {
    const abort = new AbortController();

    const readPrefs = async (): Promise<Prefs | null> => {
      try {
        return decodePrefs(await ctx.storage.get(STORAGE_KEY));
      } catch {
        return null;
      }
    };

    const writePrefs = async (prefs: Prefs): Promise<void> => {
      const canonical = settingsToPrefs(mergeSettings(prefsToSettings(prefs)));
      await ctx.storage.set(STORAGE_KEY, storageValue(canonical));
    };

    const resolveModel = async (settings: ReturnType<typeof prefsToSettings>): Promise<string> => {
      let ref = settings.models.reviewer?.trim() || null;
      const explicit = Boolean(ref);
      if (!ref) {
        const fallback = await ctx.model.default();
        if (!fallback.data) {
          throw new Error(
            'No default model is configured in OpenCode. Select a code review model in Settings > Code Review.',
          );
        }
        ref = formatModelRef({
          providerID: String(fallback.data.providerID),
          modelID: String(fallback.data.modelID),
        });
      }

      const parsed = parseModelRef(ref);
      if (settings.localOnly && !isLocalProvider(parsed.providerID)) {
        throw new Error(
          `Local-only inference is enabled, but "${parsed.providerID}" is not a known local provider. ` +
            'Select a local model, or turn off local-only inference in Settings > Code Review.',
        );
      }

      if (explicit) {
        const response = await ctx.model.list();
        const match = response.data.find(
          model =>
            String(model.providerID) === parsed.providerID && String(model.modelID) === parsed.modelID,
        );
        if (!match) {
          throw new Error(
            `Model "${formatModelRef(parsed)}" is not available in OpenCode. ` +
              'Refresh the model list or choose another model in Settings > Code Review.',
          );
        }
        if (match.enabled === false) {
          throw new Error(
            `Model "${formatModelRef(parsed)}" is disabled. Enable it in OpenCode model settings or choose another model.`,
          );
        }
      }

      return formatModelRef(parsed);
    };

    const runReview = async (input: {
      diff?: string;
      projectRoot?: string;
      depth?: ReviewDepth;
      full?: boolean;
    }) => {
      const prefs = (await readPrefs()) ?? defaultPrefs;
      const settings = prefsToSettings(prefs);
      if (!settings.enabled) {
        throw new Error('Code Review is disabled. Enable it in Settings > Code Review.');
      }

      const projectRoot = input.projectRoot ?? ctx.location.directory;
      let diff: string;
      let context = '';
      if (input.full) {
        diff = await getFullProjectDiff(projectRoot);
        context =
          'This is a full-project snapshot, not an ordinary diff: every file is shown with all lines marked as added. ' +
          'Review the repository module by module and prioritise correctness, security and test gaps.';
      } else {
        diff = input.diff ?? getDiff({ projectRoot });
      }
      if (!diff.trim()) {
        throw new Error('No changes to review. Stage or modify files, or use the full-project review.');
      }

      const effective = {
        ...settings,
        reviewDepth: input.depth ?? (input.full ? ('full project' as const) : settings.reviewDepth),
      };
      const modelRef = await resolveModel(effective);

      const provider = new OpenCodeProviderAdapter(async ({ model, prompt, signal }) => {
        const result = await ctx.experimental.generate.text(
          { prompt, model: { providerID: model.providerID, id: model.modelID } },
          { signal },
        );
        return result.text;
      }, PROVIDER_TIMEOUT_MS);

      const orchestrator = new WorkflowOrchestrator(effective, provider);
      const result = await orchestrator.runReviewCycle(projectRoot, diff, modelRef, abort.signal, context);
      result.report.commitHash = getCommitHash(projectRoot);

      return {
        markdown: toMarkdown(result.report),
        json: toJSON(result.report),
        sarif: toSARIF(result.report),
        blocked: result.blocked,
        reasons: result.reasons,
      };
    };

    const runValidation = async (input: { projectRoot?: string }) => {
      const prefs = (await readPrefs()) ?? defaultPrefs;
      const settings = prefsToSettings(prefs);
      const projectRoot = input.projectRoot ?? ctx.location.directory;
      const validator = new ValidationEngine();
      const results = await validator.runAll(projectRoot, settings);

      let diff = '';
      try {
        diff = getDiff({ projectRoot });
      } catch {
        // A non-git directory can still be validated.
      }
      const secretFindings = diff ? scanForSecrets(diff) : [];
      results.push({
        passed: secretFindings.length === 0,
        tool: 'secret-scan',
        configured: true,
        output: diff
          ? secretFindings.length === 0
            ? 'No credential-like values found on added lines'
            : `${secretFindings.length} credential-like value(s) found on added lines (values redacted)`
          : 'No git diff available to scan',
      });

      return {
        markdown: toValidationMarkdown(results),
        results: results.map(result => ({
          passed: result.passed,
          tool: result.tool,
          configured: result.configured,
          output: redactSecretValues(result.output),
        })),
      };
    };

    const status = async (input: { projectRoot?: string }) => {
      const prefs = (await readPrefs()) ?? defaultPrefs;
      const projectRoot = input.projectRoot ?? ctx.location.directory;
      const workingTree = redactSecretValues(getStatus(projectRoot)).replace(/```/g, '`\u200b``');
      const text = [
        '## Code Review status',
        '',
        `- Enabled: ${prefs.enabled ? 'yes' : 'no'}`,
        `- Automatic review: ${prefs.automaticReview ? 'yes' : 'no'}`,
        `- Review depth: ${prefs.reviewDepth}`,
        `- Model: ${prefs.reviewerModel ?? 'OpenCode default model'}`,
        `- Local-only inference: ${prefs.localOnly ? 'yes' : 'no'}`,
        '',
        '### Working tree',
        '',
        '```text',
        workingTree || 'Clean',
        '```',
      ].join('\n');
      return { text };
    };

    const rpcRegistration = await ctx.rpc.register(CodeReviewRpc, {
      getPrefs: async () => readPrefs(),
      setPrefs: async input => {
        await writePrefs(input.prefs);
        return { ok: true };
      },
      runReview: async input => runReview(input),
      validate: async input => runValidation(input),
      status: async input => status(input),
    });

    const respond = async (sessionID: string, text: string) => {
      try {
        await ctx.session.synthetic({ sessionID, text });
      } catch (error) {
        console.error(`[code-review] unable to post result to session: ${errorMessage(error)}`);
      }
    };

    const runCommand = async (sessionID: string, action: () => Promise<string>) => {
      try {
        await respond(sessionID, await action());
      } catch (error) {
        await respond(sessionID, `**Code Review could not complete:** ${errorMessage(error)}`);
      }
    };

    let commandRegistration: Awaited<ReturnType<typeof ctx.command.transform>> | undefined;
    try {
      commandRegistration = await ctx.command.transform(editor => {
        editor.add({
          name: 'review',
          description: 'Review current changes with deterministic validation and quality gates',
          execute: async ({ sessionID }) =>
            runCommand(sessionID, async () => (await runReview({})).markdown),
        });
        editor.add({
          name: 'review-full',
          description: 'Review every tracked source file in the project',
          execute: async ({ sessionID }) =>
            runCommand(sessionID, async () => (await runReview({ full: true })).markdown),
        });
        editor.add({
          name: 'review-security',
          description: 'Run a security-focused review of current changes',
          execute: async ({ sessionID }) =>
            runCommand(sessionID, async () => (await runReview({ depth: 'security' })).markdown),
        });
        editor.add({
          name: 'validate',
          description: 'Run detected test, build, lint, type-check and security checks',
          execute: async ({ sessionID }) =>
            runCommand(sessionID, async () => (await runValidation({})).markdown),
        });
        editor.add({
          name: 'review-status',
          description: 'Show Code Review settings and the current working tree status',
          execute: async ({ sessionID }) =>
            runCommand(sessionID, async () => (await status({})).text),
        });
        editor.add({
          name: 'review-settings',
          description: 'Explain how to configure Code Review',
          execute: async ({ sessionID }) =>
            respond(
              sessionID,
              '## Code Review settings\n\nOpen **Settings → Code Review** to enable the agent, choose a model, set review depth and configure quality gates. Settings are saved in OpenCode and used by every command.',
            ),
        });
      });
    } catch (error) {
      console.warn(`[code-review] could not register commands: ${errorMessage(error)}`);
    }

    // Automatic review runs after a session becomes idle, at most once per
    // distinct working-tree diff. Results are posted as a synthetic message.
    const lastReviewed = new Map<string, string>();
    const autoReview = (async () => {
      for await (const event of ctx.event.subscribe({ types: ['session.idle'], signal: abort.signal })) {
        if (abort.signal.aborted) break;
        const prefs = await readPrefs();
        if (!prefs?.enabled || !prefs.automaticReview) continue;

        const projectRoot = ctx.location.directory;
        let diff: string;
        try {
          diff = getDiff({ projectRoot });
        } catch {
          continue;
        }
        if (!diff.trim()) continue;

        const hash = createHash('sha256').update(diff).digest('hex');
        const sessionID = event.data.sessionID;
        if (lastReviewed.get(sessionID) === hash) continue;
        lastReviewed.set(sessionID, hash);

        try {
          const result = await runReview({ projectRoot });
          await respond(sessionID, result.markdown);
        } catch (error) {
          await respond(sessionID, `**Automatic Code Review could not complete:** ${errorMessage(error)}`);
        }
      }
    })().catch(error => {
      if (!abort.signal.aborted) console.error(`[code-review] automatic review failed: ${errorMessage(error)}`);
    });

    return async () => {
      abort.abort();
      await autoReview.catch(() => undefined);
      if (commandRegistration) await commandRegistration.dispose().catch(() => undefined);
      await rpcRegistration.dispose();
    };
  },
});
