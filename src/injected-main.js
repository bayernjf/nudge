/**
 * MAIN-world React probe.
 *
 * Content scripts run in an isolated world, so `el.__reactFiber$…` — an expando
 * property set by the page's own bundle — is invisible there. This file is
 * injected with `world: 'MAIN'` and answers one question over postMessage:
 * "which React components produced this element, and where are they in source?"
 *
 * `_debugSource` only exists in development builds; production bundles drop it.
 * That is expected, and the answer degrades to the component stack alone.
 */
(() => {
  // executeScript re-runs this file on every pick, and each run would add
  // another message listener answering the same request. One probe per page
  // is enough; after an extension reload the page needs a refresh anyway.
  if (window.__nudgeProbe) return;
  window.__nudgeProbe = true;

  const FIBER_PREFIXES = ['__reactFiber$', '__reactInternalInstance$'];
  const MAX_STACK = 12;
  const MAX_FIBER_WALK = 30;

  function readFiber(node) {
    const keys = Object.keys(node);
    for (const key of keys) {
      for (const prefix of FIBER_PREFIXES) {
        if (key.startsWith(prefix)) return node[key];
      }
    }
    return null;
  }

  function componentName(fiber) {
    const type = fiber && fiber.type;
    if (!type) return null;
    if (typeof type === 'string') return null; // host element, not a component
    if (typeof type.displayName === 'string' && type.displayName) return type.displayName;
    if (typeof type.name === 'string' && type.name) return type.name;
    if (type.render) {
      if (typeof type.render.displayName === 'string' && type.render.displayName) return type.render.displayName;
      if (typeof type.render.name === 'string' && type.render.name) return type.render.name;
    }
    return null;
  }

  function readComponentInfo(node) {
    const fiber = readFiber(node);
    if (!fiber) return null;

    const stack = [];
    let source = null;
    let current = fiber;
    let walked = 0;

    while (current && walked < MAX_FIBER_WALK && stack.length < MAX_STACK) {
      const name = componentName(current);
      if (name) stack.push(name);
      if (!source && current._debugSource && current._debugSource.fileName) {
        source = {
          fileName: String(current._debugSource.fileName),
          lineNumber: Number(current._debugSource.lineNumber) || 0,
        };
      }
      current = current.return;
      walked += 1;
    }

    return { stack, source };
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__nudge !== 'request' || typeof data.selector !== 'string') return;

    let info = null;
    try {
      const element = document.querySelector(data.selector);
      info = element ? readComponentInfo(element) : null;
    } catch {
      info = null;
    }

    window.postMessage({ __nudge: 'component-info', requestId: data.requestId, info }, '*');
  });
})();
