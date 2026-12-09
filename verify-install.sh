#!/bin/bash
echo "=== OpenCode Code Review Agent Verification ==="
echo ""

PLUGIN_PATH="/home/timothy/.config/opencode/plugins/code-review.js"
GUI_PATH="/home/timothy/.config/opencode/plugins/code-review-gui.js"
CONFIG_PATH="/home/timothy/.config/opencode/opencode.json"

echo "1. Plugin file exists:"
[ -f "$PLUGIN_PATH" ] && echo "   ✓ code-review.js" || echo "   ✗ code-review.js MISSING"
[ -f "$GUI_PATH" ] && echo "   ✓ code-review-gui.js" || echo "   ✗ code-review-gui.js MISSING"

echo ""
echo "2. Plugin registered in OpenCode config:"
if command -v python3 &> /dev/null; then
  PLUGINS=$(python3 -c "import json; c=json.load(open('$CONFIG_PATH')); print(len([p for p in c.get('plugins',[]) if p.get('id')=='code-review']))" 2>/dev/null)
  [ "$PLUGINS" = "1" ] && echo "   ✓ Plugin registered" || echo "   ✗ Plugin not registered"
else
  grep -q "code-review" "$CONFIG_PATH" && echo "   ✓ Plugin registered" || echo "   ✗ Plugin not registered"
fi

echo ""
echo "3. Commands installed:"
COMMAND_DIR="/home/timothy/.config/opencode/commands"
if [ -d "$COMMAND_DIR" ]; then
  COUNT=$(ls "$COMMAND_DIR"/review*.md 2>/dev/null | wc -l)
  echo "   ✓ $COUNT review commands installed"
else
  echo "   ✗ Commands directory missing"
fi

echo ""
echo "4. Testing plugin load:"
node -e "import('$PLUGIN_PATH').then(m => { console.log('   ✓ Plugin loads successfully'); console.log('   Available exports:', Object.keys(m).join(', ')); }).catch(e => { console.log('   ✗ Plugin failed to load:', e.message); })" 2>&1

echo ""
echo "=== Ready to restart OpenCode ==="
