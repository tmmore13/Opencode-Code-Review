import { Schema } from 'effect';
import { CodeReviewSettings, REVIEW_DEPTHS, defaultSettings, mergeSettings } from './settings.js';

/**
 * The flat preference shape shared by the GUI store, the RPC contract and the
 * server. It intentionally contains only JSON primitives so it can travel over
 * the plugin RPC and be persisted with `ctx.storage`.
 */
export const PrefsSchema = Schema.Struct({
  enabled: Schema.Boolean,
  automaticReview: Schema.Boolean,
  automaticRepair: Schema.Boolean,
  automaticTesting: Schema.Boolean,
  securityScanning: Schema.Boolean,
  maximumRepairAttempts: Schema.Number,
  reviewDepth: Schema.Literals([...REVIEW_DEPTHS]),
  localOnly: Schema.Boolean,
  sequentialModelLoading: Schema.Boolean,
  reviewerModel: Schema.optional(Schema.String),
  requirePassingTests: Schema.Boolean,
  requireSuccessfulBuild: Schema.Boolean,
  blockCriticalFindings: Schema.Boolean,
  blockHighSeverityFindings: Schema.Boolean,
  requireSecurityScan: Schema.Boolean,
});

export type Prefs = typeof PrefsSchema.Type;

export const defaultPrefs: Prefs = {
  enabled: defaultSettings.enabled,
  automaticReview: defaultSettings.automaticReview,
  automaticRepair: defaultSettings.automaticRepair,
  automaticTesting: defaultSettings.automaticTesting,
  securityScanning: defaultSettings.securityScanning,
  maximumRepairAttempts: defaultSettings.maximumRepairAttempts,
  reviewDepth: defaultSettings.reviewDepth,
  localOnly: defaultSettings.localOnly,
  sequentialModelLoading: defaultSettings.sequentialModelLoading,
  requirePassingTests: defaultSettings.qualityGates.requirePassingTests,
  requireSuccessfulBuild: defaultSettings.qualityGates.requireSuccessfulBuild,
  blockCriticalFindings: defaultSettings.qualityGates.blockCriticalFindings,
  blockHighSeverityFindings: defaultSettings.qualityGates.blockHighSeverityFindings,
  requireSecurityScan: defaultSettings.qualityGates.requireSecurityScan,
};

/** Convert the flat UI/RPC preferences into the full engine settings. */
export function prefsToSettings(prefs: Partial<Prefs> | null | undefined): CodeReviewSettings {
  const p = { ...defaultPrefs, ...(prefs ?? {}) };
  return mergeSettings({
    enabled: p.enabled,
    automaticReview: p.automaticReview,
    automaticRepair: p.automaticRepair,
    automaticTesting: p.automaticTesting,
    securityScanning: p.securityScanning,
    maximumRepairAttempts: p.maximumRepairAttempts,
    reviewDepth: p.reviewDepth,
    localOnly: p.localOnly,
    sequentialModelLoading: p.sequentialModelLoading,
    models: { reviewer: p.reviewerModel ?? null },
    qualityGates: {
      requirePassingTests: p.requirePassingTests,
      requireSuccessfulBuild: p.requireSuccessfulBuild,
      blockCriticalFindings: p.blockCriticalFindings,
      blockHighSeverityFindings: p.blockHighSeverityFindings,
      requireSecurityScan: p.requireSecurityScan,
    },
  });
}

/** Convert the full engine settings into the flat preferences shape. */
export function settingsToPrefs(settings: CodeReviewSettings): Prefs {
  const prefs: Prefs = {
    enabled: settings.enabled,
    automaticReview: settings.automaticReview,
    automaticRepair: settings.automaticRepair,
    automaticTesting: settings.automaticTesting,
    securityScanning: settings.securityScanning,
    maximumRepairAttempts: settings.maximumRepairAttempts,
    reviewDepth: settings.reviewDepth,
    localOnly: settings.localOnly,
    sequentialModelLoading: settings.sequentialModelLoading,
    requirePassingTests: settings.qualityGates.requirePassingTests,
    requireSuccessfulBuild: settings.qualityGates.requireSuccessfulBuild,
    blockCriticalFindings: settings.qualityGates.blockCriticalFindings,
    blockHighSeverityFindings: settings.qualityGates.blockHighSeverityFindings,
    requireSecurityScan: settings.qualityGates.requireSecurityScan,
  };
  return settings.models.reviewer ? { ...prefs, reviewerModel: settings.models.reviewer } : prefs;
}
