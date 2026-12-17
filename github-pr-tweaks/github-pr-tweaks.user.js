// ==UserScript==
// @name         GitHub PR Tweaks
// @namespace    https://github.com/TransientError
// @version      1.3.3
// @description  Optionally defaults PRs to Changes and adds one-click Approve in the shared header.
// @author       TransientError
// @homepageURL  https://github.com/TransientError/userscripts/tree/main/github-pr-tweaks
// @downloadURL  https://raw.githubusercontent.com/TransientError/userscripts/main/github-pr-tweaks/github-pr-tweaks.user.js
// @updateURL    https://raw.githubusercontent.com/TransientError/userscripts/main/github-pr-tweaks/github-pr-tweaks.user.js
// @match        https://*.ghe.com/*/*/pull/*
// @match        https://github.com/*/*/pull/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  "use strict";

  const BUTTON_ID = "github-quick-approve";
  const MESSAGE_ID = "github-quick-approve-message";
  const TAB_PARAMETER = "quick-approve-tab";
  const NAVIGATION_ID = "github-pr-auto-navigation";
  const NAVIGATION_KEY = "github-pr-tweaks-auto-navigation";
  let autoNavigation = localStorage.getItem(NAVIGATION_KEY) !== "off";
  let busy = false;
  let scheduled = false;
  let redirectTimer = null;
  let redirectFrom = "";
  let suppressedLocation = "";
  let conversationIntent = null;

  function pullRequest() {
    const match = location.pathname.match(
      /^\/([^/]+)\/([^/]+)\/pull\/([1-9]\d*)(?:\/(commits|checks|files|changes))?\/?$/,
    );
    if (!match) return null;
    return {
      path: `/${match[1]}/${match[2]}/pull/${match[3]}`,
      origin: location.origin,
      tab: match[4] || "conversation",
    };
  }

  function changesPath(pr) {
    const tab = ["files", "changes"].includes(pr.tab)
      ? pr.tab
      : location.hostname === "github.com"
        ? "files"
        : "changes";
    return `${pr.path}/${tab}`;
  }

  function cancelDefaultNavigation() {
    clearTimeout(redirectTimer);
    redirectTimer = null;
    redirectFrom = "";
  }

  function rememberNavigation(event) {
    if (!autoNavigation) return;
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target.closest?.("a[href]");
    if (
      !link ||
      link.hasAttribute("download") ||
      (link.target && link.target !== "_self")
    )
      return;
    const target = new URL(link.href, location.href);
    const pr = pullRequest();
    cancelDefaultNavigation();
    suppressedLocation = location.href;
    if (
      pr &&
      target.origin === pr.origin &&
      target.pathname.replace(/\/$/, "") === pr.path
    ) {
      conversationIntent = {
        path: pr.path,
        visited: pr.tab === "conversation",
      };
      target.searchParams.set(TAB_PARAMETER, "conversation");
      link.href = target.href;
    }
  }

  function findChangesLink(pr) {
    return [...document.querySelectorAll("a[href]")].find((link) => {
      const target = new URL(link.href, location.href);
      return (
        target.origin === pr.origin &&
        target.pathname.replace(/\/$/, "") === changesPath(pr)
      );
    });
  }

  function defaultToChanges(pr) {
    if (!autoNavigation) {
      cancelDefaultNavigation();
      return;
    }
    if (suppressedLocation !== location.href) suppressedLocation = "";
    if (conversationIntent) {
      if (
        conversationIntent.path !== pr.path ||
        (pr.tab !== "conversation" && conversationIntent.visited)
      ) {
        conversationIntent = null;
      } else if (pr.tab === "conversation") {
        conversationIntent.visited = true;
      }
    }
    for (const link of document.querySelectorAll("a[href]")) {
      if (
        !/^Conversation\b/i.test(link.textContent.trim().replace(/\s+/g, " "))
      )
        continue;
      const target = new URL(link.href, location.href);
      if (
        target.origin !== pr.origin ||
        target.pathname.replace(/\/$/, "") !== pr.path
      )
        continue;
      if (target.searchParams.get(TAB_PARAMETER) !== "conversation") {
        target.searchParams.set(TAB_PARAMETER, "conversation");
        link.href = target.href;
      }
    }

    const target = new URL(location.href);
    if (
      busy ||
      pr.tab !== "conversation" ||
      target.hash ||
      target.searchParams.get(TAB_PARAMETER) === "conversation" ||
      conversationIntent?.path === pr.path ||
      suppressedLocation === location.href
    ) {
      cancelDefaultNavigation();
      return;
    }
    if (!findChangesLink(pr)) return;
    if (redirectTimer !== null && redirectFrom === location.href) return;
    cancelDefaultNavigation();
    target.pathname = changesPath(pr);
    target.searchParams.delete(TAB_PARAMETER);
    const from = location.href;
    redirectFrom = from;
    redirectTimer = setTimeout(() => {
      redirectTimer = null;
      redirectFrom = "";
      const current = pullRequest();
      if (
        !autoNavigation ||
        !current ||
        location.href !== from ||
        suppressedLocation === from ||
        conversationIntent?.path === pr.path ||
        busy
      )
        return;
      const link = findChangesLink(current);
      if (!link?.isConnected) return;
      // Let GitHub's router own cancellation instead of starting a separate page load.
      suppressedLocation = from;
      link.href = target.href;
      link.click();
    }, 200);
  }

  function message(text) {
    let element = document.getElementById(MESSAGE_ID);
    if (!element) {
      element = document.createElement("div");
      element.id = MESSAGE_ID;
      element.setAttribute("role", "alert");
      Object.assign(element.style, {
        position: "fixed",
        top: "16px",
        right: "16px",
        zIndex: "2147483647",
        maxWidth: "430px",
        padding: "12px 16px",
        border: "1px solid var(--borderColor-danger-emphasis, #f85149)",
        borderRadius: "8px",
        background: "var(--bgColor-default, #0d1117)",
        color: "var(--fgColor-default, #f0f6fc)",
        boxShadow: "0 4px 16px #0005",
        font: "14px/1.5 -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
        cursor: "pointer",
      });
      element.title = "Click to dismiss";
      element.addEventListener("click", () => element.remove());
      document.body.append(element);
    }
    element.textContent = text;
  }

  function nativeReviewForms(page, pr) {
    return [...page.forms].filter((form) => {
      const action = new URL(form.getAttribute("action") || "", pr.origin);
      return (
        action.origin === pr.origin &&
        action.pathname === `${pr.path}/reviews` &&
        !action.search &&
        !action.hash &&
        form.method.toLowerCase() === "post"
      );
    });
  }

  function approvalForm(page, pr) {
    const matches = nativeReviewForms(page, pr).filter((form) =>
      form.querySelector(
        'input[type="radio"][name="pull_request_review[event]"][value="approve" i], ' +
          'button[type="submit"][name="pull_request_review[event]"][value="approve" i]',
      ),
    );
    if (matches.length !== 1) {
      throw new Error(
        "Cannot identify GitHub's approval form. Use Files changed > Review changes.",
      );
    }

    const form = matches[0];
    const approve = form.querySelector(
      'input[type="radio"][name="pull_request_review[event]"][value="approve" i], ' +
        'button[type="submit"][name="pull_request_review[event]"][value="approve" i]',
    );
    if (approve.matches(":disabled")) {
      throw new Error(
        "GitHub has disabled approval for this PR. Use Review changes to see why.",
      );
    }
    const token = form.querySelector('input[name="authenticity_token"]');
    const commit = form.querySelector(
      'input[name="pull_request_review[commit_id]"]',
    );
    if (!token?.value || !/^[a-f0-9]{40}$/i.test(commit?.value || "")) {
      throw new Error(
        "GitHub's approval token or commit is unavailable. No approval was sent.",
      );
    }
    const pending = form.querySelector('input[name="pull_request_review[id]"]');
    const hasBody = [
      ...form.querySelectorAll('textarea[name="pull_request_review[body]"]'),
    ].some((field) => field.value.trim());
    if (pending?.value || hasBody) {
      throw new Error(
        "You have an unfinished review. Finish it with Review changes instead.",
      );
    }

    if (approve instanceof HTMLInputElement) approve.checked = true;
    const submitter =
      approve instanceof HTMLButtonElement
        ? approve
        : form.querySelector(
            'button[type="submit"]:not([disabled]), input[type="submit"]:not([disabled])',
          );
    const data = submitter ? new FormData(form, submitter) : new FormData(form);
    if (
      data.getAll("pull_request_review[event]").length !== 1 ||
      String(data.get("pull_request_review[event]")).toLowerCase() !== "approve"
    ) {
      throw new Error("Unexpected native review action. No approval was sent.");
    }

    const submission = document.createElement("form");
    submission.method = "post";
    submission.action = `${pr.origin}${pr.path}/reviews`;
    submission.acceptCharset = "UTF-8";
    submission.hidden = true;
    for (const [name, value] of data) {
      if (typeof value !== "string") {
        throw new Error(
          "Unexpected attachment in review form. No approval was sent.",
        );
      }
      if (name === "_method" && value.toLowerCase() !== "post") {
        throw new Error(
          "Unexpected native review method. No approval was sent.",
        );
      }
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      submission.append(input);
    }
    return submission;
  }

  function assertCurrentPr(pr) {
    if (pullRequest()?.path !== pr.path || location.origin !== pr.origin) {
      throw new Error("You navigated to a different PR. No approval was sent.");
    }
  }

  function modernReviewDialog() {
    const dialogs = [
      ...document.querySelectorAll('[role="dialog"], dialog'),
    ].filter(
      (element) =>
        element.getClientRects().length > 0 &&
        element.querySelector(
          'input[type="radio"][name="reviewEvent"][value="approve"]',
        ),
    );
    if (dialogs.length > 1)
      throw new Error(
        "Multiple review dialogs are open. No approval was sent.",
      );
    return dialogs[0] || null;
  }

  function waitForReviewUi(read, signal, timeoutMessage) {
    const deadline = Date.now() + 8000;
    return new Promise((resolve, reject) => {
      const poll = () => {
        try {
          if (signal.aborted)
            throw new DOMException("Review operation cancelled.", "AbortError");
          const value = read();
          if (value) {
            resolve(value);
            return;
          }
          if (Date.now() >= deadline) throw new Error(timeoutMessage);
          setTimeout(poll, 40);
        } catch (error) {
          reject(error);
        }
      };
      poll();
    });
  }

  async function approveModernReview(pr, signal, beforeSubmit) {
    let dialog = modernReviewDialog();
    const trigger = [...document.querySelectorAll("button")].find(
      (element) =>
        element.id !== BUTTON_ID &&
        !element.closest('[role="dialog"], dialog') &&
        !element.form &&
        element.getClientRects().length > 0 &&
        /^Submit\s+review/i.test(
          (element.innerText || element.textContent).trim(),
        ),
    );
    if (!dialog && !trigger) return false;
    assertCurrentPr(pr);
    if (!dialog) {
      if (
        trigger.matches(":disabled") ||
        trigger.getAttribute("aria-disabled") === "true"
      ) {
        throw new Error(
          "GitHub has disabled review submission. No approval was sent.",
        );
      }
      trigger.click();
      dialog = await waitForReviewUi(
        () => {
          assertCurrentPr(pr);
          return modernReviewDialog();
        },
        signal,
        "GitHub's native review dialog did not open. No approval was sent.",
      );
    }
    const hasDraft = [
      ...dialog.querySelectorAll("textarea, [contenteditable=true]"),
    ].some((field) => (field.value ?? field.textContent ?? "").trim());
    if (
      hasDraft ||
      /\b[1-9]\d*\s+pending\s+(?:review\s+)?comments?\b/i.test(
        dialog.textContent,
      )
    ) {
      throw new Error(
        "You have an unfinished review. Finish it in GitHub's native dialog instead.",
      );
    }
    const approve = dialog.querySelector(
      'input[type="radio"][name="reviewEvent"][value="approve"]',
    );
    if (
      approve.matches(":disabled") ||
      approve.getAttribute("aria-disabled") === "true"
    ) {
      throw new Error(
        "GitHub has disabled approval for this PR. No approval was sent.",
      );
    }
    assertCurrentPr(pr);
    // Click the controlled input so React receives the review-type change.
    approve.click();
    const submit = await waitForReviewUi(
      () => {
        assertCurrentPr(pr);
        dialog = modernReviewDialog();
        const selected = dialog?.querySelector(
          'input[type="radio"][name="reviewEvent"][value="approve"]',
        );
        if (!selected?.checked) return null;
        return [...dialog.querySelectorAll("button")].find(
          (element) =>
            element.getClientRects().length > 0 &&
            !element.matches(":disabled") &&
            element.getAttribute("aria-disabled") !== "true" &&
            /^Submit\s+review/i.test(
              (element.innerText || element.textContent).trim(),
            ),
        );
      },
      signal,
      "GitHub's native Approve option was not ready. No approval was sent.",
    );
    assertCurrentPr(pr);
    beforeSubmit();
    submit.click();
    await waitForReviewUi(
      () => {
        const current = modernReviewDialog();
        if (!current) return true;
        if (current.querySelector('[role="alert"], .flash-error')) {
          throw new Error(
            "GitHub reported a review submission error. Check the native dialog before retrying.",
          );
        }
        return false;
      },
      signal,
      "Review submission is not confirmed. Check GitHub's review status before retrying.",
    );
    return true;
  }

  async function approve(event) {
    event.preventDefault();
    const pr = pullRequest();
    if (busy || !pr) return;
    const button = event.currentTarget;
    cancelDefaultNavigation();
    suppressedLocation = location.href;
    busy = true;
    button.disabled = true;
    button.textContent = "Approving...";
    document.getElementById(MESSAGE_ID)?.remove();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let submissionStarted = false;
    try {
      if (
        await approveModernReview(pr, controller.signal, () => {
          submissionStarted = true;
        })
      ) {
        const currentButton = document.getElementById(BUTTON_ID) || button;
        currentButton.textContent = "Review submitted";
        return;
      }
      let page = document;
      if (
        !["files", "changes"].includes(pr.tab) ||
        nativeReviewForms(document, pr).length === 0
      ) {
        const response = await fetch(changesPath(pr), {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "text/html" },
          signal: controller.signal,
        });
        if (!response.ok)
          throw new Error(
            `GitHub returned HTTP ${response.status}. No approval was sent.`,
          );
        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("text/html")) {
          throw new Error(
            "GitHub did not return its review page. No approval was sent.",
          );
        }
        page = new DOMParser().parseFromString(
          await response.text(),
          "text/html",
        );
      }
      const form = approvalForm(page, pr);
      assertCurrentPr(pr);
      document.body.append(form);
      // Use native navigation so GitHub displays the real result or validation error.
      HTMLFormElement.prototype.submit.call(form);
      setTimeout(() => {
        message(
          "Approval was submitted, but navigation was not observed. Check the PR before retrying.",
        );
      }, 15000);
    } catch (error) {
      message(
        error.name === "AbortError"
          ? submissionStarted
            ? "Review submission is not confirmed. Check GitHub's review status before retrying."
            : "Loading the review controls timed out. No approval was sent."
          : error.message ||
              "Could not load GitHub's approval form. No approval was sent.",
      );
      busy = submissionStarted;
      const currentButton = document.getElementById(BUTTON_ID) || button;
      currentButton.disabled = submissionStarted;
      currentButton.textContent = submissionStarted
        ? "Check review"
        : "Approve";
    } finally {
      clearTimeout(timeout);
    }
  }

  function install() {
    const existing = document.getElementById(BUTTON_ID);
    const pr = pullRequest();
    if (pr) defaultToChanges(pr);
    else {
      cancelDefaultNavigation();
      conversationIntent = null;
    }
    const closed = document.querySelector(
      ".gh-header-meta .State--closed, .gh-header-meta .State--merged",
    );
    if (!pr || closed) {
      existing?.remove();
      document.getElementById(NAVIGATION_ID)?.remove();
      return;
    }
    const controls = [
      ...document.querySelectorAll('a, button, summary, [role="button"]'),
    ].filter((element) => element.getClientRects().length > 0);
    const mergeStatus = controls.find((element) =>
      /\bMerge\s+status\b/i.test(
        [
          element.getAttribute("aria-label"),
          element.getAttribute("title"),
          element.innerText,
          element.textContent,
        ]
          .filter(Boolean)
          .join(" "),
      ),
    );
    let anchor = mergeStatus;
    const summary = anchor?.closest("summary");
    if (summary?.parentElement?.tagName === "DETAILS")
      anchor = summary.parentElement;
    const fallback = document.querySelector(
      "#partial-discussion-header .gh-header-actions, .gh-header-actions",
    );
    const parent = anchor?.parentElement || fallback;
    if (!parent) return;
    let navigation = document.getElementById(NAVIGATION_ID);
    if (!navigation) {
      navigation = document.createElement("button");
      navigation.id = NAVIGATION_ID;
      navigation.type = "button";
      navigation.className = "btn btn-sm";
      navigation.style.marginRight = "8px";
      navigation.addEventListener("click", () => {
        const enabled = !autoNavigation;
        try {
          localStorage.setItem(NAVIGATION_KEY, enabled ? "on" : "off");
        } catch (error) {
          message(
            `Could not save auto-navigation preference: ${error.message}`,
          );
          return;
        }
        autoNavigation = enabled;
        cancelDefaultNavigation();
        conversationIntent = null;
        suppressedLocation = "";
        schedule();
      });
    }
    const navigationText = `Auto-navigation: ${autoNavigation ? "On" : "Off"}`;
    if (navigation.textContent !== navigationText)
      navigation.textContent = navigationText;
    navigation.setAttribute("aria-pressed", String(autoNavigation));
    navigation.title =
      "Automatically open the Changes tab when landing on a PR";
    const nextControl = existing || anchor;
    if (nextControl) {
      if (navigation.nextElementSibling !== nextControl)
        nextControl.before(navigation);
    } else if (navigation.parentElement !== parent) parent.prepend(navigation);
    if (existing) {
      if (anchor && existing.nextElementSibling !== anchor)
        anchor.before(existing);
      else if (!anchor && existing.parentElement !== parent)
        parent.prepend(existing);
      return;
    }

    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.className = "btn btn-sm btn-primary";
    button.textContent = busy ? "Approving..." : "Approve";
    button.disabled = busy;
    button.title = "Submit an approving review immediately";
    button.setAttribute("aria-label", "Approve this pull request");
    Object.assign(button.style, {
      borderRadius: "999px",
      background:
        "var(--bgColor-open-emphasis, var(--color-open-emphasis, #238636))",
      borderColor: "transparent",
      color: "#fff",
      fontWeight: "600",
      marginRight: "8px",
      whiteSpace: "nowrap",
    });
    button.addEventListener("click", approve);
    if (anchor) anchor.before(button);
    else parent.prepend(button);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      install();
    }, 0);
  }

  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  document.addEventListener("click", rememberNavigation, true);
  window.addEventListener("popstate", () => {
    cancelDefaultNavigation();
    const pr = pullRequest();
    conversationIntent =
      pr?.tab === "conversation" ? { path: pr.path, visited: true } : null;
    suppressedLocation = location.href;
    schedule();
  });
  window.addEventListener("pagehide", cancelDefaultNavigation);
  window.addEventListener("turbo:before-visit", cancelDefaultNavigation);
  for (const name of ["turbo:load", "turbo:render", "pjax:end"]) {
    window.addEventListener(name, schedule);
  }
  install();
})();
