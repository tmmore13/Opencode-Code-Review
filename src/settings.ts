export const REVIEW_DEPTHS = ['quick', 'standard', 'deep', 'security', 'full project'] as const;
export type ReviewDepth = (typeof REVIEW_DEPTHS)[number];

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
  reviewDepth: ReviewDepth;
  localOnly: boolean;
  sequentialModelLoading: boolean;
  models: CodeReviewModels;
  qualityGates: QualityGates;
}

/**
 * Providers that normally run inference locally. OpenCode's provider records do
 * not expose an `isLocal` flag, so local-only enforcement relies on the provider
 * id. Users with a custom local provider can still select it explicitly; the
 * check is intentionally conservative and never silently downgrades to a cloud
 * provider.
 */
export const LOCAL_PROVIDER_IDS = new Set([
  'ollama',
  'lmstudio',
  'lm-studio',
  'local',
  'llama.cpp',
  'llamacpp',
  'llama-cpp',
  'vllm',
  'koboldcpp',
  'text-generation-webui',
  'jan',
  'gpt4all',
  'mlx',
  'llamaedge',
]);

export function isLocalProvider(providerID: string): boolean {
  return LOCAL_PROVIDER_IDS.has(providerID.toLowerCase());
}

export const defaultSettings: CodeReviewSettings = {
  enabled: false,
  automaticReview: false,
  automaticRepair: false,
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function modelValue(value: unknown, fallback: string | null | undefined): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  return fallback;
}

function repairAttempts(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultSettings.maximumRepairAttempts;
  return Math.min(10, Math.max(0, Math.round(value)));
}

/**
 * Merge an untrusted, possibly partial settings object with the defaults.
 * Every nested section is merged, so a partial `qualityGates` object can never
 * leave a gate undefined (which would silently disable it).
 */
export function mergeSettings(input: unknown): CodeReviewSettings {
  const parsed = isRecord(input) ? input : {};
  const models = isRecord(parsed.models) ? parsed.models : {};
  const gates = isRecord(parsed.qualityGates) ? parsed.qualityGates : {};
  const d = defaultSettings;

  return {
    enabled: bool(parsed.enabled, d.enabled),
    automaticReview: bool(parsed.automaticReview, d.automaticReview),
    automaticRepair: bool(parsed.automaticRepair, d.automaticRepair),
    automaticTesting: bool(parsed.automaticTesting, d.automaticTesting),
    securityScanning: bool(parsed.securityScanning, d.securityScanning),
    maximumRepairAttempts: repairAttempts(parsed.maximumRepairAttempts),
    reviewDepth: REVIEW_DEPTHS.includes(parsed.reviewDepth as ReviewDepth)
      ? (parsed.reviewDepth as ReviewDepth)
      : d.reviewDepth,
    localOnly: bool(parsed.localOnly, d.localOnly),
    sequentialModelLoading: bool(parsed.sequentialModelLoading, d.sequentialModelLoading),
    models: {
      planner: modelValue(models.planner, d.models.planner),
      coder: modelValue(models.coder, d.models.coder),
      reviewer: modelValue(models.reviewer, d.models.reviewer),
      tester: modelValue(models.tester, d.models.tester),
      repair: modelValue(models.repair, d.models.repair),
      fallback: modelValue(models.fallback, d.models.fallback),
    },
    qualityGates: {
      requirePassingTests: bool(gates.requirePassingTests, d.qualityGates.requirePassingTests),
      requireSuccessfulBuild: bool(gates.requireSuccessfulBuild, d.qualityGates.requireSuccessfulBuild),
      blockCriticalFindings: bool(gates.blockCriticalFindings, d.qualityGates.blockCriticalFindings),
      blockHighSeverityFindings: bool(gates.blockHighSeverityFindings, d.qualityGates.blockHighSeverityFindings),
      requireSecurityScan: bool(gates.requireSecurityScan, d.qualityGates.requireSecurityScan),
    },
  };
}
