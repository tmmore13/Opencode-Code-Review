import { Plugin } from '@opencode-ai/plugin/gui';
import { SettingsPage } from '@opencode-ai/plugin/gui';

export default Plugin.define({
  setup(ctx: any) {
    ctx.add(SettingsPage, {
      id: 'code-review',
      title: 'Code Review Agent',
      icon: 'git-pull-request',
      description: 'AI-powered code review with automated validation and quality gates.',
      get entries() {
        return [
          { id: 'enabled', title: 'Enable Code Review' },
          { id: 'automaticReview', title: 'Auto-review changes' },
          { id: 'reviewDepth', title: 'Review depth' },
          { id: 'models.reviewer', title: 'Code review model' },
        ];
      },
      render: (input: any) => {
        return 'Code Review Settings';
      }
    });
  }
});
