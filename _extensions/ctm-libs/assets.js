// URL resolution for assets selected by Lua. Consumers in blob workers receive
// these already absolute URLs from the page; a blob URL is never their base.
(function (root) {
  'use strict';
  var katexPromise;
  // A remote module can read the same storage as the page. Check the release
  // bytes before importing them. The standalone ES module has no imports of its own.
  const katexCDN = 'https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/';
  const moduleIntegrity = 'sha384-7P2cqEHJR2IlPITv70b7D/BOl8yOGOe/LHzf5acWjXiVJl0HVGb0aGUG8Jc8FA+2';
  const styleIntegrity = 'sha384-nH0MfJ44wi1dd7w6jinlyBgljjS8EJAh2JBoRad8a3VDw2K69vfaaqm4WnR+gXtA';
  function katexAsset() {
    const mode = window.CTM_ASSETS?.mode;
    const unavailable = 'KaTeX requires verified CDN files or same-origin local assets.';
    if (!window.CTMAssets || !['local', 'cdn'].includes(mode)) throw new Error(unavailable);
    const module = window.CTMAssets.url('katex', 'dist/katex.mjs');
    const stylesheet = window.CTMAssets.url('katex', 'dist/katex.min.css');
    const remote = mode === 'cdn';
    if (remote ? module !== katexCDN + 'katex.mjs' || stylesheet !== katexCDN + 'katex.min.css'
               : [module, stylesheet].some(url => new URL(url).origin !== window.location.origin)) throw new Error(unavailable);
    return {module, stylesheet, remote};
  }
  async function loadKatex(module, remote) {
    if (window.ctmPageKatex?.version === '0.16.47' && typeof window.ctmPageKatex.render === 'function') {
      return window.ctmPageKatex;
    }
    if (!remote) return (await import(module)).default;
    const response = await fetch(module, {integrity: moduleIntegrity, credentials: 'omit', redirect: 'error'});
    if (!response.ok) throw new Error('Could not load KaTeX.');
    const url = URL.createObjectURL(new Blob([await response.arrayBuffer()], {type: 'text/javascript'}));
    try { return (await import(url)).default; }
    finally { URL.revokeObjectURL(url); }
  }
  async function typeset(nodes) {
    if (!nodes.length) return;
    if (!katexPromise) {
      const {module, stylesheet, remote} = katexAsset();
      if (![...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === stylesheet)) {
        const style = document.createElement('link');
        if (remote) { style.integrity = styleIntegrity; style.crossOrigin = 'anonymous'; }
        style.rel = 'stylesheet'; style.href = stylesheet; document.head.append(style);
      }
      // ES modules avoid collisions with Monaco's AMD loader.
      katexPromise = loadKatex(module, remote).catch(error => { katexPromise = null; throw error; });
    }
    const katex = await katexPromise;
    for (const el of nodes) {
      if (!el.isConnected) continue;
      katex.render(el.dataset.tex, el, {displayMode: el.dataset.display === 'true', throwOnError: false, trust: false, maxExpand: 1000, maxSize: 10, macros: {}});
    }
  }

  root.CTMAssets = {
    typeset,
    url: function (name, path) {
      var config = root.CTM_ASSETS;
      if (!config || config.v !== 1 || !config.bases || typeof config.bases[name] !== 'string') {
        throw new Error('CTM assets: unknown asset ' + name);
      }
      path = path == null ? '' : path;
      if (typeof path !== 'string' || /^(?:[a-z][a-z0-9+.-]*:|\/|\\)/i.test(path) ||
          /(?:^|[\/\\])\.\.(?:[\/\\]|$)/.test(path) || /[?#\\\x00-\x1f\x7f]/.test(path) || /%(?:2e|2f|5c)/i.test(path)) {
        throw new Error('CTM assets: path must stay inside the selected asset');
      }
      var base = new URL(config.bases[name], document.baseURI).href;
      var resolved = new URL(path, base).href;
      if (!resolved.startsWith(base)) throw new Error('CTM assets: path must stay inside the selected asset');
      return resolved;
    }
  };
})(globalThis);
