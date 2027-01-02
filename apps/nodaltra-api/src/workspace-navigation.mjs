export function resolveWorkspaceTab({ requestedTab = null, currentTab = "overview", allowedTabs = [] } = {}) {
  const allowed = new Set(Array.isArray(allowedTabs) ? allowedTabs : []);
  if (requestedTab && allowed.has(requestedTab)) return requestedTab;
  if (currentTab && allowed.has(currentTab)) return currentTab;
  return allowed.has("overview") ? "overview" : (allowedTabs[0] || "overview");
}

export function workspaceTabUrl(currentHref, tab, overviewTab = "overview") {
  const url = new URL(currentHref);
  if (tab === overviewTab) url.searchParams.delete("tab");
  else url.searchParams.set("tab", tab);
  return url.toString();
}

export function workspaceHistoryState(tab, depth = 0, previousState = {}) {
  const numericDepth = Number(depth);
  const safeDepth = Number.isFinite(numericDepth) ? Math.max(0, Math.floor(numericDepth)) : 0;
  const prior = previousState && typeof previousState === "object" ? previousState : {};
  return { ...prior, nodaltraWorkspace: true, nodaltraTab: tab, nodaltraDepth: safeDepth };
}
