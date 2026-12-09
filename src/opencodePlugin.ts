import { ConfigManager, CodeReviewSettings } from './configManager.js';
import { WorkflowOrchestrator } from './workflowOrchestrator.js';
import { getDiff, getCommitHash } from './gitIntegration.js';
import { toMarkdown, toJSON, toSARIF } from './reviewReport.js';

export function server() {
  const config = new ConfigManager();
  let orchestrator: WorkflowOrchestrator | null = null;

  return {
    async config(input: any) {
      // Load existing global settings if any (OpenCode may store them elsewhere)
      try {
        const data = await config.load();
        input.config.codeReview = data;
      } catch {}
    },
    getSettings: async () => {
      return config.load();
    },
    setSettings: async (settings: CodeReviewSettings) => {
      await config.save(settings);
      orchestrator = new WorkflowOrchestrator(settings);
      return { success: true };
    },
    reviewCurrent: async () => {
      const diff = getDiff();
      if (!orchestrator) throw new Error('Plugin not initialized; run /review-settings first.');
      const result = await orchestrator.runReviewCycle(process.cwd(), diff);
      const report = result.report;
      report.commitHash = getCommitHash();
      return { markdown: toMarkdown(report), json: toJSON(report), sarif: toSARIF(report) };
    },
    reviewFull: async () => {
      if (!orchestrator) throw new Error('Plugin not initialized');
      // For full project, we'd need a module-based approach; here we just run on current dir.
      return server().reviewCurrent();
    }
  };
}

export function tui() {
  const config = new ConfigManager();
  let orchestrator: WorkflowOrchestrator | null = null;

  async function init() {
    await config.load();
    orchestrator = new WorkflowOrchestrator(await config.load());
  }

  return {
    name: 'Code Review',
    description: 'AI-powered code review agent with automated validation and quality gates.',
    component: () => `
      <div class="opencode-plugin-panel">
        <h3>Settings → Code Review</h3>
        <p><strong>Status:</strong> ${orchestrator ? 'Active' : 'Not initialized'}</p>
        <button onclick="${config.load().then(s => JSON.stringify({section:'Code Review',settingsPath:'codeReview'}))}">Open Settings Panel</button>
        <div id="review-output" style="margin-top:1em;white-space:pre-wrap;"></div>
      </div>
    `,
    onMount: async () => {
      await init();
    },
    onAction: (action: any) => {
      if (action.name === 'run-review') {
        config.load().then(s => {
          orchestrator = new WorkflowOrchestrator(s);
          const result = orchestrator.runReviewCycle(process.cwd(), getDiff());
          result.then(r => {
            const el = document.getElementById('review-output');
            if (el) el.innerHTML = r.report ? toMarkdown(r.report) : 'No report';
          });
        });
      }
    },
    tools: {
      runReview: async () => {
        if (!orchestrator) throw new Error('Not initialized');
        const result = await orchestrator.runReviewCycle(process.cwd(), getDiff());
        return { markdown: toMarkdown(result.report), json: toJSON(result.report), sarif: toSARIF(result.report) };
      }
    }
  };
}
