import { CodeReviewSettings } from './settings.js';
import { CodeReviewAgent } from './reviewAgent.js';
import { ValidationEngine } from './validationEngine.js';
import { GateEvaluation, evaluateGates } from './qualityGates.js';
import { redactSecretValues, scanForSecrets } from './secretScanner.js';
import { ModelProvider } from './modelProvider.js';
import { isBlockingFinding } from './severity.js';
import { ReviewReport, ValidationResult } from './types.js';

export interface ReviewCycleResult {
  validation: ValidationResult[];
  report: ReviewReport;
  blocked: boolean;
  reasons: string[];
  gate: GateEvaluation;
}

export interface ReviewProgressUpdate {
  percent: number;
  stage: string;
  detail?: string;
}

export type ReviewProgressCallback = (update: ReviewProgressUpdate) => void;

export class WorkflowOrchestrator {
  private readonly reviewAgent: CodeReviewAgent;
  private readonly validator = new ValidationEngine();

  constructor(
    private readonly settings: CodeReviewSettings,
    provider: ModelProvider,
  ) {
    this.reviewAgent = new CodeReviewAgent(provider, settings);
  }

  async runReviewCycle(
    projectRoot: string,
    diff: string,
    modelRef: string,
    signal?: AbortSignal,
    context = '',
    onProgress?: ReviewProgressCallback,
  ): Promise<ReviewCycleResult> {
    onProgress?.({ percent: 25, stage: 'Running validation', detail: 'Tests, build, lint, type-check and security checks' });
    const validation = await this.validator.runAll(projectRoot, this.settings);

    // Scan first, then redact, so a credential is never sent to the model.
    const secretFindings = scanForSecrets(diff);
    const safeDiff = redactSecretValues(diff);

    // The built-in scanner always runs. Record it as a real check so the
    // security gate is meaningful and never appears "unconfigured" when the
    // project has no external scanner.
    validation.push({
      passed: secretFindings.length === 0,
      tool: 'secret-scan',
      configured: true,
      output:
        secretFindings.length === 0
          ? 'No credential-like values found on added lines'
          : `${secretFindings.length} credential-like value(s) found on added lines (values redacted)`,
    });

    onProgress?.({ percent: 55, stage: 'Reviewing changes', detail: `Sending the diff to ${modelRef}` });
    const report = await this.reviewAgent.review(safeDiff, context, modelRef, signal);
    report.findings.push(...secretFindings);
    report.securityFindings = secretFindings;
    report.testResults = validation;

    if (report.findings.some(isBlockingFinding)) {
      report.verdict = 'CHANGES REQUIRED';
    }

    onProgress?.({ percent: 90, stage: 'Evaluating quality gates' });
    const gate = evaluateGates(report, validation, this.settings);
    if (!gate.approved && report.verdict === 'APPROVED') {
      report.verdict = 'VALIDATION FAILED';
    }

    return { validation, report, blocked: !gate.approved, reasons: gate.reasons, gate };
  }
}
