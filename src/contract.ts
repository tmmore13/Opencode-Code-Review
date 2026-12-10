import { Schema } from 'effect';
import { Rpc } from '@opencode/plugin/rpc';
import { PrefsSchema } from './prefs.js';
import { REVIEW_DEPTHS } from './settings.js';

const ReviewOutput = Schema.Struct({
  markdown: Schema.String,
  json: Schema.String,
  sarif: Schema.String,
  blocked: Schema.Boolean,
  reasons: Schema.Array(Schema.String),
});

const ValidationOutput = Schema.Struct({
  markdown: Schema.String,
  results: Schema.Array(
    Schema.Struct({
      passed: Schema.Boolean,
      tool: Schema.String,
      configured: Schema.Boolean,
      output: Schema.String,
    }),
  ),
});

const ReviewInput = Schema.Struct({
  diff: Schema.optional(Schema.String),
  projectRoot: Schema.optional(Schema.String),
  /** Override the saved review depth for a single command, e.g. `/review-security`. */
  depth: Schema.optional(Schema.Literals([...REVIEW_DEPTHS])),
  /** Review every tracked source file instead of only the working-tree diff. */
  full: Schema.optional(Schema.Boolean),
});

const ReviewProgress = Schema.Struct({
  sessionID: Schema.String,
  runID: Schema.String,
  status: Schema.Literals(['running', 'done', 'error']),
  /** Completion percentage from 0 to 100. */
  percent: Schema.Number,
  /** Short stage name, for example "Reviewing changes". */
  stage: Schema.String,
  /** Optional extra detail shown beside the progress bar. */
  detail: Schema.optional(Schema.String),
});

/**
 * The bridge between the GUI and the server part of the plugin. The GUI writes
 * preferences here; the server persists them and uses them for every review.
 * A single shared definition keeps both sides in sync.
 */
export const CodeReviewRpc = Rpc.define({
  id: 'code-review',
  methods: {
    getPrefs: {
      input: Schema.toStandardSchemaV1(Schema.Struct({})),
      output: Schema.toStandardSchemaV1(Schema.NullOr(PrefsSchema)),
    },
    setPrefs: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ prefs: PrefsSchema })),
      output: Schema.toStandardSchemaV1(Schema.Struct({ ok: Schema.Boolean })),
    },
    runReview: {
      input: Schema.toStandardSchemaV1(ReviewInput),
      output: Schema.toStandardSchemaV1(ReviewOutput),
    },
    validate: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ projectRoot: Schema.optional(Schema.String) })),
      output: Schema.toStandardSchemaV1(ValidationOutput),
    },
    status: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ projectRoot: Schema.optional(Schema.String) })),
      output: Schema.toStandardSchemaV1(Schema.Struct({ text: Schema.String })),
    },
  },
  events: {
    progress: { schema: Schema.toStandardSchemaV1(ReviewProgress) },
  },
});

export type ReviewOutput = typeof ReviewOutput.Type;
export type ValidationOutput = typeof ValidationOutput.Type;
export type ReviewProgressEvent = typeof ReviewProgress.Type;
