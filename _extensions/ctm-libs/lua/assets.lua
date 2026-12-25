-- The only URL switch for CTM assets. Versions come from assets.json, the
-- runtime's Pyodide constant, and the assessment hook's filled pin values.
return function(ctm)
  local M = {}
  local config, manifest, registered = nil, nil, false
  local warnRemoteMath = false
  local INSTALL = "CTM Assessment's installer has no local-asset option yet: local assets are prepared with its offline tooling (docs/offline-install-preparation.md)."
  local function readJSON(path, message)
    local file = io.open(path, "r")
    if not file then ctm.fail(message .. " " .. INSTALL) end
    local text = file:read("*a"); file:close()
    local ok, value = pcall(quarto.json.decode, text)
    if not ok or type(value) ~= "table" then ctm.fail(message .. " " .. INSTALL) end
    return value
  end
  local function root()
    return quarto.project.directory or pandoc.path.directory(quarto.doc.input_file)
  end
  local function offset()
    return (quarto.project and quarto.project.offset ~= nil and quarto.project.offset ~= "") and quarto.project.offset or "."
  end
  function M.mode()
    return ctm.settings.choice("ctm-assessment", "assets", {"cdn", "local"}, {default = "cdn"})
  end
  local function packageBase(url)
    local git, revision = url:match("^(https://cdn%.jsdelivr%.net/gh/[%w_.-]+/[%w_.-]+@([a-f0-9]+)/)")
    if git and #revision == 40 then return git end
    return url:match("^(https://cdn%.jsdelivr%.net/npm/[^@/]+@[^/]+/)")
      or url:match("^(https://cdn%.jsdelivr%.net/npm/@[^/]+/[^@/]+@[^/]+/)")
  end
  local function setup()
    if config then return config end
    local mode = M.mode()
    local table = readJSON(ctm.path("assets.json"), "ctm-libs: assets.json is missing or invalid.")
    if table.v ~= 1 or type(table.assets) ~= "table" then ctm.fail("ctm-libs: unsupported assets.json schema.") end
    config = {v = 1, mode = mode, bases = {}}
    local expected = {}
    local function add(name, version, cdn, localPath)
      expected[name] = version
      config.bases[name] = mode == "local" and (offset() .. "/_ctm-assets/" .. localPath) or cdn
    end
    for name, entry in pairs(table.assets) do
      add(name, entry.version, entry.cdn:gsub("{version}", entry.version), entry["local"]:gsub("{version}", entry.version))
    end
    local pyodide = ctm.runtime.defaultIndexURL()
    local pyVersion = pyodide:match("/v([^/]+)/full/$")
    if not pyVersion then ctm.fail("ctm-libs: cannot read the Pyodide version from its runtime constant.") end
    add("pyodide", pyVersion, pyodide, "pyodide/" .. pyVersion .. "/")
    -- The hook overwrites this private mapping; author-set URLs never acquire
    -- default provenance. Use pins as the source, without another version table.
    local meta = ctm.settings.meta() or {}
    local defaults = meta["_ctm-assessment-pin-defaults"] or {}
    local pins = {}
    local assessment = ctm.deps.folder("ctm-assessment")
    local pinFile = assessment and io.open(pandoc.path.join({assessment, "jsxgraph-pins.yml"}), "r")
    if pinFile then
      local yaml = pinFile:read("*a"); pinFile:close()
      pins = pandoc.read("---\n" .. yaml .. "\n---\n", "markdown").meta.jsxgraph or {}
    end
    local names = {src_jxg = "jsxgraph", src_css = "jsxgraph", src_mjx = "mathjax4", mjx_fonts = "mathjax-newcm-font"}
    for key, value in pairs(pins) do
      local url = pandoc.utils.stringify(value)
      local base = packageBase(url)
      local name = names[key]
      if name and base then
        local localPath = base:gsub("^https://cdn%.jsdelivr%.net/", "")
        local version = base:match("@([^/]+)/$")
        add(name, version, base, localPath)
        if mode == "local" and defaults[key] ~= nil and meta.jsxgraph
          and pandoc.utils.stringify(defaults[key]) == url and pandoc.utils.stringify(meta.jsxgraph[key]) == url then
          meta.jsxgraph[key] = pandoc.MetaString(offset() .. "/_ctm-assets/" .. url:gsub("^https://cdn%.jsdelivr%.net/", ""))
        end
      end
    end
    if mode == "local" then
      manifest = readJSON(pandoc.path.join({root(), "_ctm-assets", "manifest.json"}), "ctm-assessment: the local asset manifest is missing or invalid.")
      if manifest.v ~= 1 or type(manifest.versions) ~= "table" or type(manifest.files) ~= "table" then
        ctm.fail("ctm-assessment: unsupported local asset manifest. " .. INSTALL)
      end
      for name, version in pairs(expected) do
        if manifest.versions[name] ~= version then
          ctm.fail("ctm-assessment: local asset version mismatch for " .. name .. ". " .. INSTALL)
        end
      end
      local packages = ctm.settings.list("pyodide", "packages")
      if #packages > 0 then
        local lock = readJSON(pandoc.path.join({root(), "_ctm-assets", "pyodide", pyVersion, "pyodide-lock.json"}),
          "ctm-assessment: the local Pyodide subset lock is missing or invalid.")
        local available = {}
        for name in pairs(lock.packages or {}) do available[name:lower():gsub("[-_.]+", "-")] = true end
        for _, name in ipairs(packages) do
          if not available[name:lower():gsub("[-_.]+", "-")] then
            ctm.fail("ctm-assessment: pyodide.packages names a package outside the local subset: " .. name .. ". " .. INSTALL)
          end
        end
      end
      -- An exam build (ctm-assessment: exam, read-settings.ts) is local and
      -- without AI feedback (lua/feedback.lua); the render says so per page.
      local exam = ctm.settings.entry("ctm-assessment", "exam")
      if exam and exam.value == true then
        quarto.log.warning("ctm-assessment: exam build (exam: true in " .. tostring(exam.origin) .. "): "
          .. ctm.source.pageName() .. " has no AI feedback or similar problems and uses local assets only.")
      elseif ctm.settings.bool("ai-feedback", "enabled", {default = true}) then
        quarto.log.warning("ctm-assessment: AI feedback needs an internet connection even when assets are local.")
      end
    end
    return config
  end
  -- The origin (scheme://host[:port]) of an absolute http(s) URL; nil for a
  -- path on the site or anything else.
  function M.origin(url)
    if type(url) ~= "string" then return nil end
    local origin = url:match("^(https?://[%w.-]+)[/?#]") or url:match("^(https?://[%w.-]+:%d+)[/?#]")
      or url:match("^(https?://[%w.-]+)$") or url:match("^(https?://[%w.-]+:%d+)$")
    return origin and origin:lower() or nil
  end
  -- The origins outside the site that the selected assets load from (sorted;
  -- none with assets: local). ctm.csp lists them in the page's policy.
  function M.origins()
    local list, seen = {}, {}
    for _, base in pairs(setup().bases) do
      local origin = M.origin(base)
      if origin and not seen[origin] then
        seen[origin] = true
        list[#list + 1] = origin
      end
    end
    table.sort(list)
    return list
  end
  function M.url(name, path)
    local base = setup().bases[name]
    if not base then ctm.fail("ctm-libs: unknown asset " .. tostring(name)) end
    path = path or ""
    if type(path) ~= "string" then ctm.fail("ctm-libs: asset paths must be strings.") end
    if path:match("[%z\1-\31\127]") then
      ctm.fail("ctm-libs: asset paths must not contain ASCII controls.")
    end
    local encoded = path:lower()
    if encoded:find("%%2e") or encoded:find("%%2f") or encoded:find("%%5c") then
      ctm.fail("ctm-libs: asset paths must stay inside the selected asset.")
    end
    if path:match("^[%a][%w+.-]*:") or path:match("^[/\\]") or path:match("[?#\\]") then
      ctm.fail("ctm-libs: asset paths must stay inside the selected asset.")
    end
    for part in path:gmatch("[^/]+") do
      if part == ".." then ctm.fail("ctm-libs: asset paths must stay inside the selected asset.") end
    end
    return base .. path
  end
  function M.use()
    if not quarto.doc.is_format("html") then return end
    local current = setup()
    if registered then return end
    registered = true
    local json = quarto.json.encode(current):gsub("<", "\\u003c")
    quarto.doc.include_text("in-header", "<script>globalThis.CTM_ASSETS=" .. json .. ";</script>")
    ctm.deps.html({name = "ctm-assets", scripts = {"assets.js"}})
  end
  -- JSXGraph boards are data: frames: inside one, the board's local MathJax
  -- path has no base and never loads. Until the boards can load local files
  -- (consolidation step 5b), a local build of a page with boards stops instead
  -- of publishing boards without their math. STACK questions grade with
  -- Maxima or SymPy, which the offline bundle does not contain: a local
  -- build of a page with STACK questions stops likewise.
  local ONLINE = {
    jsxgraph = function()
      return "ctm-assessment: local assets do not support JSXGraph boards yet (`.jsxgraph` blocks, "
        .. ctm.source.pageName() .. "): a board cannot load the local MathJax. Build this page with CDN assets, or remove its boards."
    end,
    stack = function()
      return "ctm-assessment: local assets do not support STACK questions (`.stack-question` blocks, "
        .. ctm.source.pageName() .. "): they need the online build, because Maxima and SymPy are not in the offline bundle. "
        .. "Build this page with CDN assets, or remove its STACK questions."
    end,
  }
  -- Stops a local build of a page that uses `feature` ("jsxgraph", "stack").
  -- check(doc) calls it for the page's source in ctm-libs' own pass;
  -- ctm.checkers.use("stack") calls it when ctm-stack renders a card, which
  -- may happen before that pass, or on a page without it.
  function M.requireOnline(feature)
    if not quarto.doc.is_format("html") or M.mode() ~= "local" then return end
    ctm.fail(ONLINE[feature]())
  end
  function M.check(doc)
    if not quarto.doc.is_format("html") or M.mode() ~= "local" then return end
    local used = ctm.deps.uses(doc)
    if used.jsxgraph then M.requireOnline("jsxgraph") end
    if used.stack then M.requireOnline("stack") end
    if warnRemoteMath then
      local math = false
      doc:walk({Math = function() math = true end})
      if math then
        quarto.log.warning("ctm-libs: formulas in this file need the network. With embed-resources, Quarto loads MathJax from the web unless you also set self-contained-math: true.")
      end
    end
  end
  -- Whether Quarto makes one file of the page and loads MathJax from the web all the same. The page's metadata does not
  -- say so; Quarto's record of the render does.
  local function remoteMath()
    local file = io.open(os.getenv("QUARTO_EXECUTE_INFO") or "", "r")
    if not file then return false end
    local read, info = pcall(quarto.json.decode, file:read("a"))
    file:close()
    local format = read and type(info) == "table" and info.format or {}
    local output, render = format.pandoc or {}, format.render or {}
    return (output["embed-resources"] == true or output["self-contained"] == true) and render["self-contained-math"] ~= true
  end
  function M.prepare(meta)
    if not quarto.doc.is_format("html") then return meta end
    M.use()
    local method = PANDOC_WRITER_OPTIONS.html_math_method
    local url = type(method) == "table" and method.url or ""
    method = tostring(type(method) == "table" and method.method or method):lower()
    -- Quarto already supplies the actual MathJax loader through math metadata.
    -- Its legacy template flag only adds an ES6 polyfill without CORS support, and on slides
    -- the MathJax 2 of reveal.js: slides use the same MathJax as pages, loaded below.
    if tostring(method):lower() == "mathjax" then meta.mathjax = false end
    -- Keep explicit course URLs in online builds. Replace Quarto's floating defaults.
    if method == "katex" and (M.mode() == "local" or url == "" or url:find("katex@latest", 1, true)) then
      -- Quarto's template would otherwise add a floating URL after the filters run.
      -- Keep the global renderer available for Quarto's typesetMath and restore Monaco's AMD loader.
      local js, css = M.url("katex", "dist/katex.min.js"), M.url("katex", "dist/katex.min.css")
      meta.math = pandoc.MetaBlocks({pandoc.RawBlock("html", ([[
<link rel="stylesheet" href="%s" integrity="sha384-nH0MfJ44wi1dd7w6jinlyBgljjS8EJAh2JBoRad8a3VDw2K69vfaaqm4WnR+gXtA" crossorigin="anonymous">
<script>window.ctmSavedDefine = window.define; window.define = undefined;</script>
<script src="%s" integrity="sha384-CwjPRVHTvLiMBFjEoij+QZViMV5rhTOIp7CJzl24JEqpRDA1sJFHVXXLURktbYYp" crossorigin="anonymous"></script>
<script>
window.define = window.ctmSavedDefine;
delete window.ctmSavedDefine;
// Keep the renderer loaded by the integrity-checked script for later feedback.
if (window.katex?.version === "0.16.47") window.ctmPageKatex = window.katex;
document.addEventListener("DOMContentLoaded", function () {
  const macros = {};
  for (const node of document.querySelectorAll("span.math")) {
    if (node.firstChild?.nodeType === Node.TEXT_NODE && !node.closest(".ai-feedback")) {
      katex.render(node.textContent, node, {displayMode: node.classList.contains("display"), throwOnError: false, trust: false, macros});
    }
  }
});
</script>]]):format(css, js))})
    end
    local slides = quarto.format.isRevealJsOutput()
    -- On slides Quarto names a MathJax 2 on jsDelivr. One without ?config= only starts through the plugin of reveal.js.
    local old = slides and (url:find("//cdn.jsdelivr.net/npm/mathjax@2", 1, true) or url:lower():find("/mathjax%.js$"))
    local default = url == "" or url:find("mathjax@3/", 1, true) or old
    if method == "mathjax" and (M.mode() == "local" or default or slides) then
      local source = (M.mode() == "local" or default) and M.url("mathjax3", "es5/tex-chtml-full.js") or url
      local loader = '<script src="' .. source:gsub("&", "&amp;"):gsub('"', "&quot;") .. '" id="MathJax-script" async type="text/javascript"></script>'
      warnRemoteMath = M.mode() == "local" and remoteMath()
      -- Formulas change the height of a slide, so reveal.js places its content again.
      if slides then
        loader = loader .. '\n<script>window.addEventListener("load", function () {\n'
          .. '  const layout = function () { window.Reveal?.layout?.(); };\n'
          .. '  if (window.MathJax?.Hub) window.MathJax.Hub.Queue(layout); else window.MathJax?.startup?.promise?.then(layout);\n});</script>'
      end
      meta.math = pandoc.MetaBlocks({pandoc.RawBlock("html", loader)})
    end
    return meta
  end
  return M
end
