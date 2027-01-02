import React from "react";
import { createRoot } from "react-dom/client";
import ProcessAtlas from "./ProcessAtlas.jsx";

export function mountProcessAtlas(container, props = {}) {
  const root = createRoot(container);
  root.render(<ProcessAtlas {...props} />);
  let mounted = true;
  return () => {
    if (!mounted) return;
    mounted = false;
    root.unmount();
  };
}
