import React from "react";
import { createRoot } from "react-dom/client";
import FlowExplorer from "./FlowExplorer.jsx";

export function mountFlowExplorer(container, loadEvents) {
  const root = createRoot(container);
  root.render(<FlowExplorer loadEvents={loadEvents} />);
  let mounted = true;
  return () => {
    if (!mounted) return;
    mounted = false;
    root.unmount();
  };
}
