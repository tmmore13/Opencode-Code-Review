export interface CodeReviewModels {
  planner?: string | null;
  coder?: string | null;
  reviewer?: string | null;
  tester?: string | null;
  repair?: string | null;
  fallback?: string | null;
}

export interface QualityGates {
  requirePassingTests: boolean;
  requireSuccessfulBuild: boolean;
  blockCriticalFindings: boolean;
  blockHighSeverityFindings: boolean;
  requireSecurityScan: boolean;
}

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
  models: CodeReviewModels;
  qualityGates: QualityGates;
}

export const defaultSettings: CodeReviewSettings = {
  enabled: false,
  automaticReview: false,
  automaticRepair: true,
  automaticTesting: true,
  securityScanning: true,
  maximumRepairAttempts: 3,
  reviewDepth: 'standard',
  localOnly: true,
  sequentialModelLoading: true,
  models: {
    planner: null,
    coder: null,
    reviewer: null,
    tester: 'inherit-reviewer',
    repair: 'inherit-coder',
    fallback: null
  },
  qualityGates: {
    requirePassingTests: true,
    requireSuccessfulBuild: true,
    blockCriticalFindings: true,
    blockHighSeverityFindings: true,
    requireSecurityScan: true
  }
};
