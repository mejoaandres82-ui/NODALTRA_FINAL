import test from "node:test";
import assert from "node:assert/strict";
import { resolveWorkspaceTab, workspaceTabUrl, workspaceHistoryState } from "../src/workspace-navigation.mjs";

test("a permitted URL tab can be restored", () => {
  assert.equal(resolveWorkspaceTab({ requestedTab: "agro-costs", currentTab: "overview", allowedTabs: ["overview", "agro-costs"] }), "agro-costs");
});

test("an unpermitted URL tab falls back to the permitted current tab", () => {
  assert.equal(resolveWorkspaceTab({ requestedTab: "security-audit", currentTab: "guide", allowedTabs: ["overview", "guide"] }), "guide");
});

test("a removed current tab falls back to Inicio", () => {
  assert.equal(resolveWorkspaceTab({ currentTab: "agro-costs", allowedTabs: ["overview", "guide"] }), "overview");
});

test("tab URLs preserve unrelated query parameters", () => {
  assert.equal(workspaceTabUrl("https://example.test/?org=abc&tab=overview", "agro-network"), "https://example.test/?org=abc&tab=agro-network");
});

test("the home tab removes only the tab query parameter", () => {
  assert.equal(workspaceTabUrl("https://example.test/?org=abc&tab=guide", "overview"), "https://example.test/?org=abc");
});

test("history state preserves prior fields and normalizes depth", () => {
  assert.deepEqual(workspaceHistoryState("guide", -3, { marker: "keep" }), {
    marker: "keep",
    nodaltraWorkspace: true,
    nodaltraTab: "guide",
    nodaltraDepth: 0
  });
});
