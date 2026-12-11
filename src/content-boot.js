/**
 * Classic-script boot shim.
 *
 * MV3 injects classic scripts, so the real picker (an ES module with exports the
 * test suite can import) is loaded dynamically. The module has to be listed in
 * `web_accessible_resources` for this to work from a page context.
 */
(async () => {
  try {
    const module = await import(chrome.runtime.getURL('content.js'));
    module.start();
  } catch (error) {
    console.warn('[nudge] picker failed to boot', error);
  }
})();
