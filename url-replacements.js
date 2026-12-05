/* Repository-maintained URL corrections; links stay inert until initialization. */
(() => {
  'use strict';
  const script = document.currentScript;
  const attr = 'data-wurm-pending-url';
  const links = Array.from(document.querySelectorAll('a[' + attr + '], area[' + attr + ']'));
  const panel = document.getElementById('wurm-url-gate');
  if (!links.length) { if (panel) panel.hidden = true; return; }
  if (!panel) return; // Fail closed if the required UI is absent.
  const message = document.getElementById('wurm-url-message');
  const retry = document.getElementById('wurm-url-retry');
  const originals = document.getElementById('wurm-url-originals');
  let running = false, finished = false;
  function external(value) {
    if (typeof value !== 'string' || !/^(?:https?:\/\/|\/\/)/i.test(value.trim())) return null;
    try {
      const url = new URL(value, location.href);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password ||
          url.origin === location.origin || url.hostname === 'wiki.wurm-unlimited.net') return null;
      return url.href;
    } catch (_) { return null; }
  }
  function unlock(replacements) {
    // Compute every destination before restoring any href. No asynchronous gap.
    const resolved = links.map(link => {
      const original = link.getAttribute(attr);
      return [link, replacements.get(external(original)) || original];
    });
    for (const [link, href] of resolved) {
      link.setAttribute('href', href);
      link.removeAttribute(attr);
    }
    finished = true;
    panel.hidden = true;
  }
  function failure(text) {
    message.textContent = text;
    panel.setAttribute('data-state', 'error');
    retry.hidden = false;
    originals.hidden = false;
  }
  async function initialize() {
    if (running || finished) return;
    if (!script || !/^https?:$/.test(location.protocol)) {
      failure('URL replacements require an HTTP(S) site. External links are still locked.');
      retry.hidden = true;
      return;
    }
    running = true;
    panel.setAttribute('data-state', 'loading');
    message.textContent = 'Loading the latest URL replacements. External links are temporarily disabled.';
    retry.hidden = originals.hidden = true;
    let timer;
    const controller = new AbortController();
    try {
      const mappingURL = new URL('url-replacements.json', script.src);
      if (mappingURL.origin !== location.origin) throw new Error('Wrong origin');
      const request = (async () => {
        const response = await fetch(mappingURL.href, {cache: 'no-cache', mode: 'same-origin', credentials: 'omit', redirect: 'error', signal: controller.signal});
        if (!response.ok) throw new Error('Replacement mapping unavailable');
        return await response.json();
      })();
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => { reject(new Error('Mapping timed out')); controller.abort(); }, 10000);
      });
      const data = await Promise.race([request, timeout]);
      if (!data || typeof data !== 'object' || Array.isArray(data) ||
          !Object.values(data).every(value => typeof value === 'string')) throw new Error('Invalid mapping');
      const replacements = new Map();
      for (const [source, destination] of Object.entries(data)) {
        // Only absolute HTTP(S) map entries; relative links are not replaced.
        if (!/^https?:\/\//i.test(source) || !/^https?:\/\//i.test(destination)) continue;
        const oldURL = external(source), newURL = external(destination);
        if (oldURL && newURL && oldURL !== newURL) replacements.set(oldURL, newURL);
      }
      unlock(replacements);
    } catch (_) {
      failure('URL replacements could not be loaded. External links are still locked. Retry, or explicitly use the original archived URLs.');
    } finally {
      clearTimeout(timer);
      running = false;
    }
  }
  retry.addEventListener('click', initialize);
  originals.addEventListener('click', () => { if (!running && !finished) unlock(new Map()); });
  initialize();
})();
