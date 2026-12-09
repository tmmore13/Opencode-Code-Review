import { CodeReviewSettings } from './settings.js';
import { CodeReviewAgent } from './reviewAgent.js';
import { ValidationEngine } from './validationEngine.js';
import { evaluateGates } from './qualityGates.js';
import { scanForSecrets } from './secretScanner.js';

export class WorkflowOrchestrator {
  private reviewAgent: CodeReviewAgent;
  private validator: ValidationEngine;

  constructor(private settings: CodeReviewSettings) {
    this.reviewAgent = new CodeReviewAgent(settings);
    this.validator = new ValidationEngine();
  }

  async runReviewCycle(projectRoot: string, diff: string): Promise<any> {
    const validation = await this.validator.runTests(projectRoot);
    const model = this.settings.models.reviewer ?? 'default';
    const report = await this.reviewAgent.review(diff, '', model);
    report.findings.push(...scanForSecrets(diff));
    if (report.findings.some(f => f.severity === 'Critical' || f.severity === 'High')) {
      report.verdict = 'CHANGES REQUIRED';
    }
    const validationConfigured = validation.some(v => !v.output.startsWith('No supported test command detected'));
    const validationPassed = validation.every(v => v.passed);
    const gates = evaluateGates(report, validationPassed, this.settings, validationConfigured);
    return { validation, report, blocked: !gates.approved, reasons: gates.reasons };
  }
}
