# GitHub PR Tweaks

[Install userscript](https://raw.githubusercontent.com/TransientError/userscripts/main/github-pr-tweaks/github-pr-tweaks.user.js)
using Tampermonkey or Violentmonkey. Disable any older copy before installing.

## Features

- One-click **Approve** beside **Merge status** in the shared pull-request header.
  The script uses GitHub's native review controls, including React-based dialogs,
  rather than requiring an API token.
- Changes-first landing: bare PR URLs open `/changes` on `*.ghe.com`, or `/files`
  on `github.com`. Click **Auto-navigation: On** beside **Approve** to turn this
  off (and click again to re-enable it). The choice persists across page loads
  for that GitHub host; one-click approval remains available either way.
- Deliberate **Conversation** clicks, browser back navigation, and direct comment
  links remain accessible. Pending default navigation is cancelled when leaving
  the PR.
- Draft text, disabled approval, changed PR identity, and submission errors stop
  the quick path. GitHub's normal review flow remains available.

Matches only pull-request pages on `github.com` and `*.ghe.com`. Install and
update links point to this public repository; no organization-specific hosts
are embedded.

## Tests

```powershell
node --test github-pr-tweaks\github-pr-tweaks.test.cjs
```

Requires Node.js 22+ and a Chromium browser. Fixtures use an isolated headless
Edge profile on Windows by default. To use another executable:

```powershell
$env:USERSCRIPT_BROWSER = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node --test github-pr-tweaks\github-pr-tweaks.test.cjs
```

Fixtures serve local pages and never submit real GitHub reviews.
