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
  function updateLabel(link, original, href) {
    // Only rewrite the old URL itself, never a descriptive label or a longer URL.
    // Work on text nodes, not innerHTML, to retain markup and avoid HTML injection.
    const label = link.textContent;
    if (!label || typeof original !== 'string') return;
    const old = original.trim();
    if (!old) return;
    const ranges = [];
    if (external(label.trim()) === external(old)) {
      const start = label.length - label.trimStart().length;
      ranges.push([start, start + label.trim().length]);
    } else {
      // Also allow a literal URL token embedded in a longer label. Do not
      // match prefixes of paths, queries, fragments or other longer URLs.
      for (let start = label.indexOf(old); start !== -1; start = label.indexOf(old, start + old.length)) {
        const end = start + old.length;
        if ((start === 0 || /[\s(\[{"']/.test(label[start - 1])) &&
            (end === label.length || /[\s)\]}"']/.test(label[end]))) ranges.push([start, end]);
      }
    }
    if (!ranges.length) return;
    const nodes = [];
    let offset = 0;
    function collect(node) {
      if (node.nodeType === 3) {
        const end = offset + node.data.length;
        nodes.push({node, start: offset, end});
        offset = end;
      } else {
        for (const child of node.childNodes) collect(child);
      }
    }
    collect(link);
    // Reverse order keeps the offsets for earlier matches valid. For a URL
    // split across text nodes, insert the replacement at its original start.
    for (const [start, end] of ranges.reverse()) {
      let inserted = false;
      for (const item of nodes) {
        if (item.end <= start || item.start >= end) continue;
        const from = Math.max(0, start - item.start);
        const to = Math.min(item.end, end) - item.start;
        item.node.data = item.node.data.slice(0, from) + (inserted ? '' : href) + item.node.data.slice(to);
        inserted = true;
      }
    }
  }
  function unlock(replacements) {
    // Compute every destination before restoring any href. No asynchronous gap.
    const resolved = links.map(link => {
      const original = link.getAttribute(attr);
      return [link, original, replacements.get(external(original)) || original];
    });
    for (const [link, original, href] of resolved) {
      if (href !== original) updateLabel(link, original, href);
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
