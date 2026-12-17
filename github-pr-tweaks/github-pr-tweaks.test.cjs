const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");
const { promisify } = require("node:util");

const run = promisify(execFile);
const fixture = path.join(__dirname, "github-pr-tweaks.browser.cjs");
const scenarios = [
  ["conversation", "approval from Conversation and shared-header navigation"],
  ["files", "approval from Changes without opening the native dropdown"],
  ["redirect", "bare PR landing defaults to Changes"],
  [
    "navigation-toggle",
    "auto-navigation can be disabled persistently and re-enabled",
  ],
  ["redirect-trailing", "trailing-slash landing preserves query parameters"],
  [
    "conversation-navigation",
    "explicit Conversation navigation stays accessible",
  ],
  ["comment-link", "direct conversation comment links stay accessible"],
  [
    "spa-conversation",
    "Conversation survives SPA routing that ignores rewritten hrefs",
  ],
  ["rapid-navigation", "leaving a PR cancels pending default navigation"],
  [
    "decorated-header",
    "header matching tolerates hidden status text and accessible labels",
  ],
  ["role-header", "header matching supports accessible button-role controls"],
  [
    "native-review",
    "React review uses hidden reviewEvent inputs without a form",
  ],
  ["native-delayed", "React review waits for a lazily rendered dialog"],
  ["native-disabled", "React review respects disabled approval"],
  ["native-draft", "React review preserves existing draft text"],
  ["native-error", "React review exposes rejection without retrying"],
  [
    "native-navigation",
    "React review stops when navigation changes PR identity",
  ],
];

for (const [scenario, description] of scenarios) {
  test(description, { timeout: 45000 }, async (context) => {
    const { stdout } = await run(process.execPath, [fixture, scenario], {
      windowsHide: true,
      timeout: 40000,
    });
    assert.match(stdout, /^PASS:/m);
    context.diagnostic(stdout.trim());
  });
}
