import { ReviewReport } from './types.js';

export function toMarkdown(report: ReviewReport): string {
  let md = `# Review Report\n\n`;
  md += `Verdict: **${report.verdict}**\n\n`;
  md += `Model: ${report.modelUsed}\n`;
  md += `Timestamp: ${report.timestamp}\n\n`;
  md += `## Findings\n\n`;
  for (const f of report.findings) {
    md += `### ${f.severity} - ${f.category}\n`;
    md += `- File: ${f.filePath}${f.lineNumber ? `:${f.lineNumber}` : ''}\n`;
    md += `- Problem: ${f.problemDescription}\n`;
    md += `- Recommendation: ${f.recommendedCorrection}\n\n`;
  }
  return md;
}

export function toJSON(report: ReviewReport): string {
  return JSON.stringify(report, null, 2);
}

export function toSARIF(report: ReviewReport): string {
  const sarif = {
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'OpenCode Code Review' } },
      results: report.findings.map(f => ({
        ruleId: f.category,
        level: mapSeverity(f.severity),
        message: { text: f.problemDescription },
        locations: [{ physicalLocation: { artifactLocation: { uri: f.filePath }, region: { startLine: f.lineNumber || 1 } } }]
      }))
    }]
  };
  return JSON.stringify(sarif, null, 2);
}

function mapSeverity(s: string) {
  switch(s) {
    case 'Critical': return 'error';
    case 'High': return 'error';
    case 'Medium': return 'warning';
    case 'Low': return 'note';
    default: return 'note';
  }
}
