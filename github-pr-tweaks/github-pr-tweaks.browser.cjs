const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const source = fs.readFileSync(
  path.join(__dirname, "github-pr-tweaks.user.js"),
  "utf8",
);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tweaks-edge-"));
const browser =
  process.env.USERSCRIPT_BROWSER ||
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const scenario = process.argv[2] || "conversation";
const fixture = `<!doctype html><html><body>
<div id="partial-discussion-header">
  <div class="gh-header-actions"><button id="merge-status">Merge status</button><button>Code</button></div>
  <div class="gh-header-meta"><span class="State State--open">Open</span></div>
</div>
<nav><a id="conversation-tab" href="/org/repo/pull/42">Conversation 7</a><a href="/org/repo/pull/42/changes">Files changed 1</a><a id="leave-pr" href="/org/repo/issues">Issues</a></nav>
<pre id="result">RUNNING</pre>
<script>
window.fixture = {mode:"valid", fetches:0, posts:[], wait: false};
const scenario = ${JSON.stringify(scenario)};
const sha = "a".repeat(40);
const nativeForm = () => {
  const action = fixture.mode === "foreign" ? "/org/other/pull/42/reviews" : "/org/repo/pull/42/reviews";
  return '<form method="post" action="' + action + '">' +
    '<input name="authenticity_token" value="' + (fixture.mode === "token" ? "" : "fixture-token") + '">' +
    '<input name="pull_request_review[commit_id]" value="' + sha + '">' +
    (fixture.mode === "pending" ? '<input name="pull_request_review[id]" value="123">' : '') +
    '<textarea name="pull_request_review[body]">' + (fixture.mode === "body" ? 'Draft prose' : '') + '</textarea>' +
    '<input type="radio" name="pull_request_review[event]" value="comment" checked>' +
    '<input type="radio" name="pull_request_review[event]" value="approve" ' +
      (fixture.mode === "disabled" ? "disabled" : "") + '>' +
    '<button type="submit">Submit review</button></form>';
};
window.fetch = async (url, options) => {
  fixture.fetches++;
  if (scenario.startsWith("native-")) throw new Error("Native review must not use legacy HTML fetch.");
  if (url !== "/org/repo/pull/42/changes" || options.method !== "GET" || options.credentials !== "same-origin") {
    throw new Error("Unexpected request");
  }
  if (fixture.wait) await new Promise(resolve => fixture.release = resolve);
  if (fixture.mode === "network") throw new Error("Fixture transport failed");
  return new Response(nativeForm(), {headers: {"content-type": "text/html"}});
};
HTMLFormElement.prototype.submit = function () {
  fixture.posts.push({action:this.action, method:this.method, entries:[...new FormData(this)]});
};
// A submitted form normally navigates; keep the fixture's document alive instead.
const actualSetTimeout = window.setTimeout.bind(window);
window.setTimeout = (callback, delay, ...args) =>
  actualSetTimeout(callback, delay === 15000 ? 999999 : delay, ...args);
if (scenario === "spa-conversation") {
  const link = document.getElementById("conversation-tab");
  const originalPath = new URL(link.href).pathname;
  link.addEventListener("click", event => {
    event.preventDefault();
    history.pushState({}, "", originalPath);
    document.body.append(document.createElement("span"));
    window.dispatchEvent(new Event("turbo:load"));
  });
}
document.getElementById("leave-pr").addEventListener("click", event => {
  event.preventDefault();
  history.pushState({}, "", "/org/repo/issues");
  document.body.append(document.createElement("span"));
  window.dispatchEvent(new Event("turbo:load"));
});
if (["decorated-header", "role-header"].includes(scenario)) {
  document.querySelector(".gh-header-actions").className = "react-header-actions";
  const control = document.getElementById("merge-status");
  if (scenario === "decorated-header") {
    control.innerHTML = "<span hidden>Checks pending: </span><span>Merge status</span>";
    control.setAttribute("aria-label", "View merge status");
  } else {
    const replacement = document.createElement("div");
    replacement.id = control.id;
    replacement.setAttribute("role", "button");
    replacement.textContent = "Merge status";
    control.replaceWith(replacement);
  }
}
if (scenario.startsWith("native-")) {
  fixture.nativeRequests = [];
  fixture.nativeSelection = "comment";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.textContent = "Submit review";
  document.body.append(trigger);
  trigger.addEventListener("click", () => {
    const render = () => {
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      dialog.innerHTML = '<textarea aria-label="Review text"></textarea>' +
        '<input hidden type="radio" name="reviewEvent" id="native-comment" value="comment" checked><label for="native-comment">Comment</label>' +
        '<input hidden type="radio" name="reviewEvent" id="native-approve" value="approve"><label for="native-approve">Approve</label>' +
        '<input hidden type="radio" name="reviewEvent" id="native-changes" value="request changes"><label for="native-changes">Request changes</label>' +
        '<button type="button">Submit review<kbd>control enter</kbd></button>';
      if (scenario === "native-disabled") dialog.querySelector("#native-approve").disabled = true;
      if (scenario === "native-draft") dialog.querySelector("textarea").value = "Existing review prose";
      for (const input of dialog.querySelectorAll("input")) {
        input.addEventListener("change", () => {
          fixture.nativeSelection = input.value;
          if (scenario === "native-navigation") {
            history.pushState({}, "", "/org/other/pull/99/changes");
          }
        });
      }
      dialog.querySelector("button").addEventListener("click", () => {
        fixture.nativeRequests.push(fixture.nativeSelection);
        if (scenario === "native-error" || fixture.nativeSelection !== "approve") {
          const error = document.createElement("div");
          error.setAttribute("role", "alert");
          error.textContent = "Fixture review rejected";
          dialog.append(error);
          return;
        }
        fixture.posts.push({ source: "react", event: fixture.nativeSelection });
        dialog.remove();
      });
      document.body.append(dialog);
    };
    if (scenario === "native-delayed") actualSetTimeout(render, 80);
    else render();
  });
}
</script>
<script>${source}</script>
<script>
(async () => {
  const pause = (delay = 40) => new Promise(resolve => actualSetTimeout(resolve, delay));
  const check = (condition, text) => { if (!condition) throw new Error(text); };
  const click = async () => { document.getElementById("github-quick-approve").click(); await pause(); };
  const results = [];
  try {
    await pause();
    if (scenario === "navigation-toggle") {
      const key = "github-pr-tweaks-auto-navigation";
      const toggle = () => document.getElementById("github-pr-auto-navigation");
      if (!sessionStorage.getItem("navigation-disabled")) {
        check(toggle()?.getAttribute("aria-pressed") === "true", "Auto-navigation should start enabled");
        history.replaceState({}, "", "/org/repo/pull/42");
        window.dispatchEvent(new Event("turbo:load"));
        await pause();
        toggle().click();
        await pause(500);
        check(location.pathname === "/org/repo/pull/42", "Disabling did not cancel pending navigation");
        check(toggle().textContent === "Auto-navigation: Off", "Disabled state not shown");
        check(localStorage.getItem(key) === "off", "Disabled preference not saved");
        sessionStorage.setItem("navigation-disabled", "1");
        location.reload();
        return;
      }
      if (!location.pathname.endsWith("/changes")) {
        await pause(400);
        check(toggle()?.getAttribute("aria-pressed") === "false", "Disabled choice did not survive reload");
        check(location.pathname === "/org/repo/pull/42", "Disabled navigation redirected after reload");
        check(document.getElementById("github-quick-approve"), "Disabling navigation removed approval");
        const conversation = document.getElementById("conversation-tab");
        check(!new URL(conversation.href).search, "Disabled navigation rewrote Conversation");
        conversation.addEventListener("click", event => event.preventDefault(), {once:true});
        conversation.click();
        check(!new URL(conversation.href).search, "Disabled navigation rewrote a Conversation click");
        toggle().click();
        await pause();
        check(toggle().getAttribute("aria-pressed") === "true", "Enabled state not shown");
        check(localStorage.getItem(key) === "on", "Enabled preference not saved");
        return;
      }
      check(toggle()?.getAttribute("aria-pressed") === "true", "Enabled choice did not survive navigation");
      check(document.getElementById("github-quick-approve")?.nextElementSibling?.id === "merge-status", "Toggle disturbed approval placement");
      check(fixture.fetches === 0 && fixture.posts.length === 0, "Toggle caused an approval");
      document.getElementById("result").textContent = "PASS: auto-navigation toggles off, cancels pending navigation, persists on reload, and toggles back on";
      document.body.dataset.testResult = "passed";
      return;
    }
    if (scenario === "spa-conversation") {
      check(!sessionStorage.getItem("spa-conversation-attempted"), "Default navigation overrode the explicit SPA Conversation click");
      sessionStorage.setItem("spa-conversation-attempted", "1");
      document.getElementById("conversation-tab").click();
      await pause(600);
      check(location.pathname === "/org/repo/pull/42", "SPA Conversation did not stay selected");
      document.body.append(document.createElement("span"));
      await pause(200);
      check(location.pathname === "/org/repo/pull/42", "DOM update overrode SPA Conversation");
      document.getElementById("result").textContent = "PASS: explicit Conversation survives SPA routing and later DOM updates";
      document.body.dataset.testResult = "passed";
      return;
    }
    if (scenario === "rapid-navigation") {
      check(!sessionStorage.getItem("rapid-navigation-attempted"), "A queued default navigation returned to the PR after leaving");
      sessionStorage.setItem("rapid-navigation-attempted", "1");
      history.pushState({}, "", "/org/repo/pull/42");
      document.body.append(document.createElement("span"));
      window.dispatchEvent(new Event("turbo:load"));
      actualSetTimeout(() => document.getElementById("leave-pr").click(), 10);
      await pause(900);
      check(location.pathname === "/org/repo/issues", "Default navigation hijacked the destination after leaving the PR");
      check(!document.getElementById("github-quick-approve"), "PR control remained on Issues");
      document.getElementById("result").textContent = "PASS: leaving the PR cancels pending default navigation";
      document.body.dataset.testResult = "passed";
      return;
    }
    if (scenario.startsWith("redirect")) {
      if (!location.pathname.endsWith("/changes")) return;
      check(location.pathname === "/org/repo/pull/42/changes", "Wrong default Changes destination");
      check(location.search === "?fixture-query=preserved", "Redirect lost query parameters");
      check(document.getElementById("github-quick-approve")?.nextElementSibling?.id === "merge-status", "Approve missing after default redirect");
      check(fixture.fetches === 0 && fixture.posts.length === 0, "Redirect caused an approval");
      document.getElementById("result").textContent = "PASS: bare PR redirects to /changes, preserves query, and keeps header approval";
      document.body.dataset.testResult = "passed";
      return;
    }
    if (scenario === "conversation-navigation") {
      if (location.pathname.endsWith("/changes")) {
        document.getElementById("conversation-tab").click();
        return;
      }
      check(location.pathname === "/org/repo/pull/42", "Conversation click changed PR identity");
      check(new URL(location.href).searchParams.get("quick-approve-tab") === "conversation", "Conversation opt-out missing");
      document.body.append(document.createElement("span"));
      await pause();
      check(location.pathname === "/org/repo/pull/42", "Conversation click entered a redirect loop");
      check(fixture.fetches === 0 && fixture.posts.length === 0, "Conversation click caused an approval");
      document.getElementById("result").textContent = "PASS: explicit Conversation click survives full navigation and DOM updates";
      document.body.dataset.testResult = "passed";
      return;
    }
    if (scenario === "comment-link") {
      check(location.hash === "#issuecomment-7" && location.pathname === "/org/repo/pull/42", "Direct comment link was redirected");
    }
    if (scenario.startsWith("native-")) {
      await click();
      await pause(180);
      check(fixture.fetches === 0, "React review attempted legacy form scraping");
      if (["native-review", "native-delayed"].includes(scenario)) {
        check(fixture.nativeRequests.length === 1 && fixture.nativeRequests[0] === "approve", "React selection was not updated by a native input event");
        check(fixture.posts.length === 1 && fixture.posts[0].event === "approve", "Native review was not submitted");
        document.getElementById("github-quick-approve").dispatchEvent(new MouseEvent("click", {bubbles:true}));
        await pause();
        check(fixture.nativeRequests.length === 1, "Native review was submitted twice");
      } else {
        check(fixture.posts.length === 0, "A rejected or unsafe native review was posted");
        const error = document.getElementById("github-quick-approve-message")?.textContent || "";
        check(error.length > 0, "Native review error was not surfaced");
        if (scenario === "native-disabled") check(/disabled/i.test(error), "Disabled approval not explained");
        if (scenario === "native-draft") check(/unfinished|draft/i.test(error), "Draft review not preserved");
        if (scenario === "native-navigation") check(/different PR|navigat/i.test(error), "Changed PR did not abort review");
        if (scenario === "native-error") {
          check(fixture.nativeRequests.length === 1, "Native error fixture did not attempt submission");
          check(document.getElementById("github-quick-approve").disabled, "Uncertain submission allowed a blind retry");
        } else check(fixture.nativeRequests.length === 0, "Rejected native review reached submission");
      }
      document.getElementById("result").textContent = "PASS: " + scenario + " through hidden reviewEvent controls with no HTML form";
      document.body.dataset.testResult = "passed";
      return;
    }
    const button = document.getElementById("github-quick-approve");
    check(button?.nextElementSibling?.id === "merge-status", "Button placement");
    check(button.style.borderRadius === "999px" && button.classList.contains("btn-primary"), "Green pill styling");
    check(fixture.fetches === 0 && fixture.posts.length === 0, "No automatic approval or fetch");
    results.push("header placement and no automatic actions");
    for (const mode of ["foreign", "disabled", "token", "pending", "body", "network"]) {
      fixture.mode = mode;
      await click();
      check(fixture.posts.length === 0, mode + ": unexpected approval");
      check(document.getElementById("github-quick-approve-message")?.textContent.length > 0, mode + ": no visible error");
      check(!button.disabled && button.textContent === "Approve", mode + ": button did not recover");
    }
    results.push("foreign PR, disabled approval, missing token, draft review, and transport failures");
    for (const suffix of ["/commits", "/checks?check_run_id=7", "/files", "/changes", "?quick-approve-tab=conversation"]) {
      history.pushState({}, "", "/org/repo/pull/42" + suffix);
      window.dispatchEvent(new PopStateEvent("popstate"));
      await pause();
      check(document.querySelectorAll("#github-quick-approve").length === 1, "Missing or duplicate button on " + suffix);
      check(document.getElementById("github-quick-approve").nextElementSibling?.id === "merge-status", "Button left shared header on " + suffix);
    }
    history.pushState({}, "", "/org/repo/issues/42");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await pause();
    check(!document.getElementById("github-quick-approve"), "Button remained on an unsupported tab");
    history.pushState({}, "", "/org/repo/pull/42?quick-approve-tab=conversation");
    window.dispatchEvent(new Event("turbo:load"));
    await pause();
    check(document.querySelectorAll("#github-quick-approve").length === 1, "SPA reinstallation");
    document.getElementById("partial-discussion-header").append(document.createElement("span"));
    await pause();
    check(document.querySelectorAll("#github-quick-approve").length === 1, "Duplicate button after DOM mutation");
    results.push("shared-header placement on all four PR tabs, SPA navigation, and single-button installation");
    fixture.mode = "valid";
    if (scenario === "files") {
      history.pushState({}, "", "/org/repo/pull/42/changes");
      window.dispatchEvent(new Event("turbo:load"));
      await pause();
      const toolbar = document.createElement("div");
      toolbar.innerHTML = '<details id="native-review"><summary>Review changes <span>2</span></summary><div>Native review dropdown</div></details>';
      document.body.append(toolbar);
      await pause();
      check(document.getElementById("github-quick-approve").nextElementSibling?.id === "merge-status", "Files button left shared header");
      check(!toolbar.querySelector("#github-quick-approve"), "Unexpected duplicate in Files toolbar");
      check(!document.getElementById("native-review").open, "Native dropdown opened");
      const slot = document.createElement("div");
      fixture.mode = "body";
      slot.innerHTML = nativeForm();
      document.body.append(slot);
      const fetchesBefore = fixture.fetches;
      await click();
      check(fixture.posts.length === 0 && fixture.fetches === fetchesBefore, "Files tab ignored a live draft review");
      fixture.mode = "valid";
      slot.innerHTML = nativeForm();
      await click();
      check(fixture.fetches === fetchesBefore, "Files approval unnecessarily fetched another page");
      check(!document.getElementById("native-review").open, "Approval opened the dropdown");
      document.getElementById("github-quick-approve").dispatchEvent(new MouseEvent("click", {bubbles:true}));
      await pause();
      results.push("Files changed shared header, live form/draft handling, and no dropdown");
    } else {
      fixture.wait = true;
      await click();
      const inFlight = document.getElementById("github-quick-approve");
      check(inFlight.disabled, "Button not disabled in flight");
      inFlight.dispatchEvent(new MouseEvent("click", {bubbles:true}));
      await pause();
      check(fixture.posts.length === 0, "Posted before read completed");
      fixture.release();
      await pause();
    }
    check(fixture.posts.length === 1, "Approval not submitted exactly once");
    const post = fixture.posts[0];
    check(post.action === location.origin + "/org/repo/pull/42/reviews", "Wrong native POST target");
    check(post.method === "post", "Wrong native method");
    const fields = new Map(post.entries);
    check(fields.get("pull_request_review[event]") === "approve", "Not an approving review");
    check(fields.get("pull_request_review[commit_id]") === sha, "Commit binding lost");
    check(fields.get("authenticity_token") === "fixture-token", "Native CSRF token lost");
    check(fields.get("pull_request_review[body]") === "", "Unexpected review text");
    results.push("exact native action, approval event, commit and token preservation, double-click guard");
    document.getElementById("result").textContent = "PASS: " + results.join("; ");
    document.body.dataset.testResult = "passed";
  } catch (error) {
    document.getElementById("result").textContent = "FAIL: " + error.stack;
    document.body.dataset.testResult = "failed";
  }
})();
</script></body></html>`;

let child;
let watchdog;
const server = http.createServer((request, response) => {
  if (
    ![
      "/org/repo/pull/42",
      "/org/repo/pull/42/",
      "/org/repo/pull/42/changes",
    ].includes(new URL(request.url, "http://127.0.0.1").pathname)
  ) {
    response.writeHead(404);
    response.end("Fixture does not serve real API requests.");
    return;
  }
  const send = () => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(fixture);
  };
  if (scenario === "rapid-navigation" && request.url.includes("/changes"))
    setTimeout(send, 400);
  else send();
});

server.listen(0, "127.0.0.1", () => {
  const suffix =
    scenario === "redirect"
      ? "?fixture-query=preserved"
      : scenario === "redirect-trailing"
        ? "/?fixture-query=preserved"
        : ["conversation-navigation", "spa-conversation"].includes(scenario)
          ? "/changes"
          : scenario === "comment-link"
            ? "#issuecomment-7"
            : "?quick-approve-tab=conversation";
  const url = `http://127.0.0.1:${server.address().port}/org/repo/pull/42${suffix}`;
  child = spawn(
    browser,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profile}`,
      "--dump-dom",
      "--virtual-time-budget=3000",
      url,
    ],
    { windowsHide: true },
  );
  let output = "";
  let errors = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (errors += chunk));
  watchdog = setTimeout(() => child.kill(), 30000);
  child.on("error", finish);
  child.on("close", (code) => {
    try {
      assert.equal(code, 0, `Browser exited ${code}: ${errors.slice(-1500)}`);
      const result = output.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
      assert.match(
        output,
        /data-test-result="passed"/,
        result || errors.slice(-1500) || output.slice(-1500),
      );
      console.log(result.replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
      finish();
    } catch (error) {
      finish(error);
    }
  });
});

function finish(error) {
  clearTimeout(watchdog);
  server.close();
  if (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
  try {
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  } catch (cleanupError) {
    console.error(
      `Could not clean isolated profile ${profile}: ${cleanupError.message}`,
    );
    process.exitCode = 1;
  }
}
