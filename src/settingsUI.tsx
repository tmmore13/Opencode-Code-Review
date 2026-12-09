// Settings panel component for Code Review integration
// OpenCode will render this in its native settings interface

export interface CodeReviewSettings {
  enabled: boolean;
  automaticReview: boolean;
  automaticRepair: boolean;
  automaticTesting: boolean;
  securityScanning: boolean;
  maximumRepairAttempts: number;
  reviewDepth: 'quick'|'standard'|'deep'|'security'|'full project';
  localOnly: boolean;
  sequentialModelLoading: boolean;
  models: {
    planner?: string | null;
    coder?: string | null;
    reviewer?: string | null;
    tester?: string | null;
    repair?: string | null;
    fallback?: string | null;
  };
  qualityGates: {
    requirePassingTests: boolean;
    requireSuccessfulBuild: boolean;
    blockCriticalFindings: boolean;
    blockHighSeverityFindings: boolean;
    requireSecurityScan: boolean;
  };
}

export function CodeReviewSettingsPanel() {
  // The actual rendering is handled by OpenCode's settings framework.
  // We export this as a placeholder that can be extended if needed.
  return null;
}
