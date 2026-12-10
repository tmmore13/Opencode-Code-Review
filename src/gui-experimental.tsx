import { createSignal, onCleanup, onMount } from 'solid-js';
import { Plugin, SettingsPage, Slot, Store } from '@opencode/plugin/gui';
import { CodeReviewRpc, type ReviewProgressEvent } from './contract.js';
import { PrefsSchema, defaultPrefs, type Prefs } from './prefs.js';
import { REVIEW_DEPTHS, type ReviewDepth } from './settings.js';

type MutablePrefs = { -readonly [K in keyof Prefs]: Prefs[K] };

const DEPTH_LABELS: Record<ReviewDepth, string> = {
  quick: 'Quick — changed lines only',
  standard: 'Standard — changes, context and tests',
  deep: 'Deep — dependencies, architecture and edge cases',
  security: 'Security — vulnerabilities and data exposure',
  'full project': 'Full project — review every module',
};

function clonePrefs(prefs: Prefs): MutablePrefs {
  return JSON.parse(JSON.stringify(prefs)) as MutablePrefs;
}

export default Plugin.define({
  i18n: {
    en: {
      title: 'Code Review',
      description: 'AI-powered code review with deterministic validation, secret detection and quality gates.',
      'entry.enabled': 'Enable Code Review',
      'entry.automaticReview': 'Auto-review changes',
      'entry.automaticTesting': 'Run tests automatically',
      'entry.securityScanning': 'Run security checks',
      'entry.reviewerModel': 'Code review model',
      'entry.reviewerModelCustom': 'Custom model reference',
      'entry.reviewDepth': 'Review depth',
      'entry.localOnly': 'Local-only inference',
      'settings.general': 'General',
      'settings.enable': 'Enable Code Review',
      'settings.enable.description': 'Allow reviews, commands and the review panel to run.',
      'settings.automatic': 'Auto-review changes',
      'settings.automatic.description': 'After a session becomes idle, review its working-tree changes once.',
      'settings.automaticTesting': 'Run tests automatically',
      'settings.automaticTesting.description': 'Detect and run the project test command during a review.',
      'settings.securityScanning': 'Run security checks',
      'settings.securityScanning.description':
        'Run available secret and vulnerability scanners. The built-in secret scan always runs.',
      'settings.model.section': 'Model',
      'settings.model': 'Code review model',
      'settings.model.description':
        'Model used for reviews. Leave on the default to use the current OpenCode default model.',
      'settings.model.inherit': 'OpenCode default model',
      'settings.model.unavailable': 'Unavailable model',
      'settings.model.custom': 'Custom model reference',
      'settings.model.custom.description':
        'Enter providerID/modelID to use a model that OpenCode does not list. Leave empty to inherit the default model.',
      'settings.model.custom.placeholder': 'providerID/modelID',
      'settings.localOnly': 'Local-only inference',
      'settings.localOnly.description': 'Refuse to send code to cloud providers.',
      'settings.review.section': 'Review',
      'settings.review.depth': 'Review depth',
      'settings.review.depth.description': 'How much context the reviewer receives.',
      'settings.gates.section': 'Quality gates',
      'settings.gates.tests': 'Require passing tests',
      'settings.gates.tests.description': 'Block approval when tests fail or no test command is detected.',
      'settings.gates.build': 'Require successful build',
      'settings.gates.build.description': 'Block approval when the build fails or no build command is detected.',
      'settings.gates.critical': 'Block critical findings',
      'settings.gates.critical.description': 'Block approval while any critical finding is open.',
      'settings.gates.high': 'Block high severity findings',
      'settings.gates.high.description': 'Block approval while any high severity finding is open.',
      'settings.gates.security': 'Require security scan',
      'settings.gates.security.description':
        'Block approval when the secret scan or a configured security scanner fails.',
      'settings.loading': 'Loading settings from OpenCode…',
      'settings.saving': 'Saving…',
      'settings.saved': 'Settings saved.',
      'settings.retry': 'Retry',
    },
  },
  stores: { prefs: Store.global(PrefsSchema, defaultPrefs) },
  setup(ctx) {
    const ui = ctx.ui as any;
    const store = ctx.stores.prefs;
    const rpc = () => ctx.client.rpc(CodeReviewRpc);

    const [models, setModels] = createSignal<Array<{ value: string; label: string }>>([]);
    const [modelDraft, setModelDraft] = createSignal('');
    const [ready, setReady] = createSignal(false);
    const [saving, setSaving] = createSignal(false);
    const [error, setError] = createSignal<string>();
    const [progress, setProgress] = createSignal<ReviewProgressEvent>();
    let progressTimer: ReturnType<typeof setTimeout> | undefined;

    const describeError = (err: unknown) => (err instanceof Error ? err.message : String(err));

    const showProgress = (event: ReviewProgressEvent) => {
      if (progressTimer) clearTimeout(progressTimer);
      setProgress(event);
      if (event.status !== 'running') {
        progressTimer = setTimeout(
          () => setProgress(undefined),
          event.status === 'error' ? 8000 : 2500,
        );
      }
    };

    const save = async (next: Prefs) => {
      const previous = store.value;
      store.set(next);
      setSaving(true);
      setError(undefined);
      try {
        await rpc().setPrefs({ prefs: next });
      } catch (err) {
        store.set(previous);
        setModelDraft(previous.reviewerModel ?? '');
        setError(`Could not save settings: ${describeError(err)}`);
      } finally {
        setSaving(false);
      }
    };

    const update = (mutate: (draft: MutablePrefs) => void) => {
      const next = clonePrefs(store.value);
      mutate(next);
      void save(next);
    };

    const load = async () => {
      setReady(false);
      setError(undefined);
      try {
        const loaded = await rpc().getPrefs({});
        if (loaded) {
          store.set(loaded);
        } else {
          // First run after upgrading from the old GUI-only store: push the
          // local value to the server so both sides agree.
          await rpc().setPrefs({ prefs: store.value });
        }
        setModelDraft(store.value.reviewerModel ?? '');
        setReady(true);
        void loadModels();
      } catch (err) {
        setError(`Could not load settings from OpenCode: ${describeError(err)}`);
      }
    };

    const loadModels = async () => {
      try {
        const result = await ctx.client.model.list();
        const options = result.data
          .filter(model => model.enabled !== false)
          .map(model => ({
            value: `${model.providerID}/${model.modelID}`,
            label: `${model.name} — ${model.providerID}`,
          }))
          .sort((a, b) => a.label.localeCompare(b.label));
        const selected = store.value.reviewerModel;
        if (selected && !options.some(option => option.value === selected)) {
          options.unshift({
            value: selected,
            label: `${ctx.t('settings.model.unavailable')}: ${selected}`,
          });
        }
        setModels(options);
      } catch {
        setModels([]);
      }
    };

    onMount(() => {
      void load();
      void loadModels();
    });

    onMount(() => {
      const controller = new AbortController();
      void (async () => {
        try {
          for await (const event of rpc().events.subscribe('progress', { signal: controller.signal })) {
            showProgress(event.data);
          }
        } catch {
          // Progress events are best-effort; command results still arrive in the session.
        }
      })();
      onCleanup(() => {
        controller.abort();
        if (progressTimer) clearTimeout(progressTimer);
      });
    });

    const depthOptions = REVIEW_DEPTHS.map(depth => ({
      value: depth,
      label: DEPTH_LABELS[depth],
    }));

    function CodeReviewSettings() {
      const footer = () => {
        if (error()) {
          return (
            <>
              <ui.Markdown text={`**Error:** ${error()}`} />
              <ui.Button variant="neutral" onClick={() => void load()}>
                {ctx.t('settings.retry')}
              </ui.Button>
            </>
          );
        }
        if (saving()) return <ui.Markdown text={ctx.t('settings.saving')} />;
        if (!ready()) return <ui.Markdown text={ctx.t('settings.loading')} />;
        return undefined;
      };

      return (
        <ui.SettingsLayout title={ctx.t('title')} description={ctx.t('description')}>
          <ui.SettingsSection title={ctx.t('settings.general')} footer={footer()}>
            <ui.SettingsRow id="enabled" title={ctx.t('settings.enable')} description={ctx.t('settings.enable.description')}>
              <ui.Switch
                label={ctx.t('settings.enable')}
                hideLabel
                checked={store.value.enabled}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.enabled = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="automaticReview"
              title={ctx.t('settings.automatic')}
              description={ctx.t('settings.automatic.description')}
            >
              <ui.Switch
                label={ctx.t('settings.automatic')}
                hideLabel
                checked={store.value.automaticReview}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.automaticReview = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="automaticTesting"
              title={ctx.t('settings.automaticTesting')}
              description={ctx.t('settings.automaticTesting.description')}
            >
              <ui.Switch
                label={ctx.t('settings.automaticTesting')}
                hideLabel
                checked={store.value.automaticTesting}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.automaticTesting = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="securityScanning"
              title={ctx.t('settings.securityScanning')}
              description={ctx.t('settings.securityScanning.description')}
            >
              <ui.Switch
                label={ctx.t('settings.securityScanning')}
                hideLabel
                checked={store.value.securityScanning}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.securityScanning = checked; })}
              />
            </ui.SettingsRow>
          </ui.SettingsSection>

          <ui.SettingsSection title={ctx.t('settings.model.section')}>
            <ui.SettingsRow
              id="reviewerModel"
              title={ctx.t('settings.model')}
              description={ctx.t('settings.model.description')}
            >
              <ui.Select
                label={ctx.t('settings.model')}
                options={[{ value: '', label: ctx.t('settings.model.inherit') }, ...models()]}
                value={store.value.reviewerModel ?? ''}
                disabled={!ready()}
                onChange={(value: string) => {
                  update(draft => {
                    if (value) draft.reviewerModel = value;
                    else delete draft.reviewerModel;
                  });
                  setModelDraft(value);
                }}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="reviewerModelCustom"
              title={ctx.t('settings.model.custom')}
              description={ctx.t('settings.model.custom.description')}
            >
              <ui.TextInput
                label={ctx.t('settings.model.custom')}
                placeholder={ctx.t('settings.model.custom.placeholder')}
                value={modelDraft()}
                disabled={!ready()}
                onInput={(value: string) => setModelDraft(value)}
                onSubmit={(value: string) => {
                  const next = value.trim();
                  update(draft => {
                    if (next) draft.reviewerModel = next;
                    else delete draft.reviewerModel;
                  });
                  setModelDraft(next);
                  void loadModels();
                }}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="localOnly"
              title={ctx.t('settings.localOnly')}
              description={ctx.t('settings.localOnly.description')}
            >
              <ui.Switch
                label={ctx.t('settings.localOnly')}
                hideLabel
                checked={store.value.localOnly}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.localOnly = checked; })}
              />
            </ui.SettingsRow>
          </ui.SettingsSection>

          <ui.SettingsSection title={ctx.t('settings.review.section')}>
            <ui.SettingsRow
              id="reviewDepth"
              title={ctx.t('settings.review.depth')}
              description={ctx.t('settings.review.depth.description')}
            >
              <ui.Select
                label={ctx.t('settings.review.depth')}
                options={depthOptions}
                value={store.value.reviewDepth}
                disabled={!ready()}
                onChange={(value: string) =>
                  update(draft => {
                    draft.reviewDepth = value as ReviewDepth;
                  })
                }
              />
            </ui.SettingsRow>
          </ui.SettingsSection>

          <ui.SettingsSection title={ctx.t('settings.gates.section')}>
            <ui.SettingsRow
              id="requirePassingTests"
              title={ctx.t('settings.gates.tests')}
              description={ctx.t('settings.gates.tests.description')}
            >
              <ui.Switch
                label={ctx.t('settings.gates.tests')}
                hideLabel
                checked={store.value.requirePassingTests}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.requirePassingTests = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="requireSuccessfulBuild"
              title={ctx.t('settings.gates.build')}
              description={ctx.t('settings.gates.build.description')}
            >
              <ui.Switch
                label={ctx.t('settings.gates.build')}
                hideLabel
                checked={store.value.requireSuccessfulBuild}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.requireSuccessfulBuild = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="blockCriticalFindings"
              title={ctx.t('settings.gates.critical')}
              description={ctx.t('settings.gates.critical.description')}
            >
              <ui.Switch
                label={ctx.t('settings.gates.critical')}
                hideLabel
                checked={store.value.blockCriticalFindings}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.blockCriticalFindings = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="blockHighSeverityFindings"
              title={ctx.t('settings.gates.high')}
              description={ctx.t('settings.gates.high.description')}
            >
              <ui.Switch
                label={ctx.t('settings.gates.high')}
                hideLabel
                checked={store.value.blockHighSeverityFindings}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.blockHighSeverityFindings = checked; })}
              />
            </ui.SettingsRow>
            <ui.SettingsRow
              id="requireSecurityScan"
              title={ctx.t('settings.gates.security')}
              description={ctx.t('settings.gates.security.description')}
            >
              <ui.Switch
                label={ctx.t('settings.gates.security')}
                hideLabel
                checked={store.value.requireSecurityScan}
                disabled={!ready()}
                onChange={(checked: boolean) => update(draft => { draft.requireSecurityScan = checked; })}
              />
            </ui.SettingsRow>
          </ui.SettingsSection>

        </ui.SettingsLayout>
      );
    }

    ctx.add(SettingsPage, {
      id: 'code-review',
      icon: 'server',
      get title() {
        return ctx.t('title');
      },
      get entries() {
        return [
          { id: 'enabled', title: ctx.t('entry.enabled') },
          { id: 'automaticReview', title: ctx.t('entry.automaticReview') },
          { id: 'automaticTesting', title: ctx.t('entry.automaticTesting') },
          { id: 'securityScanning', title: ctx.t('entry.securityScanning') },
          { id: 'reviewerModel', title: ctx.t('entry.reviewerModel') },
          { id: 'reviewerModelCustom', title: ctx.t('entry.reviewerModelCustom') },
          { id: 'reviewDepth', title: ctx.t('entry.reviewDepth') },
          { id: 'localOnly', title: ctx.t('entry.localOnly') },
        ];
      },
      render: () => <CodeReviewSettings />,
    });

    const progressText = () => {
      const event = progress();
      if (!event) return '';
      const filled = Math.max(0, Math.min(10, Math.round(event.percent / 10)));
      const bar = `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
      const detail = event.detail ? ` · ${event.detail}` : '';
      return `**Code review — ${event.stage}** \`${bar}\` ${Math.round(event.percent)}%${detail}`;
    };

    ctx.add(Slot, {
      at: 'window.bottom',
      render: () => <ui.Markdown text={progressText()} />,
    });
  },
});
