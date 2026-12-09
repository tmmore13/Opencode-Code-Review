# OpenCode Code Review Agent

AI-powered code review agent with automated validation and quality gates for OpenCode.

## Installation

```bash
npm install
npm run build
npm run install:opencode
```

This will:
- Build the plugin
- Copy to `~/.config/opencode/plugins/`
- Register in OpenCode configuration
- Install commands to `~/.config/opencode/commands/`

## Usage

After restarting OpenCode:

1. **Settings**: Navigate to **Settings → Code Review** to configure:
   - Enable/disable code review agent
   - Configure automatic review
   - Select review depth (quick/standard/deep/security/full project)
   - Set maximum repair attempts
   - Configure model selection for each AI role
   - Adjust quality gates

2. **Commands**:
   - `/review` - Review current changes
   - `/review-full` - Review entire project
   - `/review-security` - Security-focused review
   - `/review-performance` - Performance review
   - `/review-fix` - Fix identified defects
   - `/validate` - Run automated validation
   - `/review-status` - View review status
   - `/review-report` - Generate review report
   - `/review-settings` - Open settings

## Features

- Independent AI code reviews with configurable models
- Automated testing and validation
- Security scanning and secret detection
- Configurable quality gates
- Git integration
- SARIF/JSON/Markdown export
