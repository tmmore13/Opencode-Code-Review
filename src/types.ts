export type Severity = 'Critical'|'High'|'Medium'|'Low'|'Informational';
export type Verdict = 'APPROVED'|'CHANGES REQUIRED'|'MANUAL REVIEW REQUIRED'|'VALIDATION FAILED';
export type ReviewDepth = 'quick'|'standard'|'deep'|'security'|'full project';

export interface ReviewFinding {
  severity: Severity;
  category: string;
  filePath: string;
  lineNumber?: number;
  problemDescription: string;
  supportingEvidence?: string;
  potentialConsequences?: string;
  recommendedCorrection: string;
  confidenceLevel: number;
  resolutionStatus: 'open'|'resolved'|'false-positive';
}

export interface ReviewReport {
  verdict: Verdict;
  findings: ReviewFinding[];
  testResults?: any;
  securityFindings?: ReviewFinding[];
  modelUsed: string;
  commitHash?: string;
  timestamp: string;
}
