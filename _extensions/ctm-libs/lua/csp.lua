-- ctm-assessment: csp: true (off by default) gives every HTML page a Content
-- Security Policy, written as a <meta http-equiv="Content-Security-Policy">
-- tag in the head: hosts such as GitHub Pages cannot send it as a header.
--
-- The policy allows what CTM pages need and nothing outside it for plugins,
-- <base>, form targets, scripts and workers:
--   object-src 'none'; base-uri 'self'; form-action 'self'
--   script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data: <origins>
--     Quarto and the components write inline scripts; Pyodide compiles
--     WebAssembly and runs generated code (unsafe-eval); the STACK engine and
--     Pyodide's modules run from blob: URLs; JSXGraph boards are data: frames,
--     which take the page's policy, and load their MathJax set-up as a data:
--     script. <origins>: ctm.assets.origins() (the CDN of assets.json,
--     Pyodide and the pinned JSXGraph and MathJax), the page's own MathJax
--     or KaTeX (html-math-method; not when ctm-libs serves MathJax locally),
--     and the addresses an author gives for Pyodide (pyodide: base-url) and
--     for JSXGraph and its MathJax (jsxgraph: src_jxg, src_mjx,
--     src_mjx_preload).
--   worker-src 'self' blob: data:
--     Python workers start from the site or a blob: URL; a board's MathJax
--     speech worker from a data: URL.
--   connect-src * blob: data:
--     Students choose their AI provider, so any address may be asked; the
--     stop probe of a Python worker in Safari reads a blob: URL.
-- Directives the policy does not name (styles, fonts, images, frames) stay
-- open. A site that loads scripts from other origins (web analytics, a
-- comment service) needs csp: false.
return function(ctm)
  local M = {}
  local written = false

  local function attribute(text)
    return (text:gsub("&", "&amp;"):gsub('"', "&quot;"):gsub("<", "&lt;"):gsub(">", "&gt;"))
  end

  function M.enabled()
    return quarto.doc.is_format("html") and ctm.settings.bool("ctm-assessment", "csp", {default = false}) == true
  end

  -- Settings whose value is the address of a script that the page loads.
  local SCRIPT_URLS = {{"pyodide", "base-url"}, {"jsxgraph", "src_jxg"}, {"jsxgraph", "src_mjx"}, {"jsxgraph", "src_mjx_preload"}}

  -- The origins outside the site that the page's scripts load from (sorted).
  function M.origins()
    local list, seen = {}, {}
    local function add(url)
      local origin = ctm.assets.origin(url)
      if origin and not seen[origin] then
        seen[origin] = true
        list[#list + 1] = origin
      end
    end
    for _, origin in ipairs(ctm.assets.origins()) do add(origin) end
    local method = PANDOC_WRITER_OPTIONS.html_math_method
    if type(method) == "table" and not (ctm.assets.mode() == "local" and (method.method == "mathjax" or method.method == "katex")) then
      add(method.url)
    end
    local meta = ctm.settings.meta() or {}
    for _, setting in ipairs(SCRIPT_URLS) do
      local section = meta[setting[1]]
      local value = type(section) == "table" and section[setting[2]] or nil
      if setting[1] == "pyodide" then value = ctm.settings.get("pyodide", "base-url") end
      if value ~= nil then add(pandoc.utils.stringify(value)) end
    end
    table.sort(list)
    return list
  end

  -- The policy, as the content of the meta tag.
  function M.policy()
    local origins = M.origins()
    return table.concat({
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:" .. (#origins > 0 and (" " .. table.concat(origins, " ")) or ""),
      "worker-src 'self' blob: data:",
      "connect-src * blob: data:",
    }, "; ")
  end

  -- Writes the tag once per page when csp is true (HTML only). ctm-libs'
  -- first pass calls it, before CTM's other head includes. Quarto writes the
  -- page's library scripts (the site's own files) above the head includes,
  -- so the policy holds for everything the page loads after them.
  function M.use()
    if written or not M.enabled() then return end
    written = true
    quarto.doc.include_text("in-header", '<meta http-equiv="Content-Security-Policy" content="' .. attribute(M.policy()) .. '">')
  end

  return M
end
