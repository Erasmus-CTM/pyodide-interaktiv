-- ctm-libs, the library of CTM Assessment: the one next to this extension,
-- in the CTM Assessment package or in the copy this extension ships
-- (`quarto add Erasmus-CTM/pyodide-interaktiv@release/1.10` installs it; the default
-- branch is still 1.6, without ctm-libs, until step 8). ctm.feedback is
-- touched only inside the filter functions (step-3 design §18.4).
local ctm = dofile(quarto.utils.resolve_path("ctm-bootstrap.lua"))("pyodide-interaktiv",
  {standalone = "quarto add Erasmus-CTM/pyodide-interaktiv@release/1.10", api = 4})
local feedback = nil
local INSTALL = "quarto add https://erasmus-ctm.github.io/ctm-assessment/ctm-assessment.tar.gz"
local STANDALONE = "quarto add Erasmus-CTM/pyodide-interaktiv@release/1.10"
local function requireAssets()
  if type(ctm.runtime.page) ~= "function" then
    ctm.fail("pyodide-interaktiv needs the shared page worker of CTM Assessment. Update CTM Assessment: " .. INSTALL
      .. "; or reinstall the standalone extension: " .. STANDALONE)
  end
  local assets = ctm.assets
  if type(assets) ~= "table" or type(assets.use) ~= "function"
      or type(assets.mode) ~= "function" or type(assets.url) ~= "function" then
    ctm.fail("pyodide-interaktiv needs the shared assets API. Update CTM Assessment: " .. INSTALL
      .. "; or reinstall the standalone extension: " .. STANDALONE)
  end
  local layout = ctm.layout
  if type(layout) ~= "table" or type(layout.use) ~= "function" then
    ctm.fail("pyodide-interaktiv needs the shared layout API. Update CTM Assessment: " .. INSTALL
      .. "; or reinstall the standalone extension: " .. STANDALONE)
  end
end

----
--- qpyodide.lua – Pandoc Lua filter of the `pyodide-interaktiv` extension
---
--- Clean rework of coatless-quarto/pyodide with integrated,
--- provider-neutral AI feedback (OpenAI-compatible APIs).
---
--- The filter collects all `{pyodide-python}` code blocks, replaces them with
--- insertion markers, and adds the extension's files exactly once per
--- document. Everything runs entirely client-side (Pyodide/WebAssembly).
---
--- What a page with cells gets (order matters):
---   head, dependencies (cacheable files; ctm-libs first):
---     ctm-runtime, ctm-worker   ctm-libs' Python runtime and worker (CTMWorker)
---     ctm-locale, ctm-locale-pyodide-interaktiv   the interface strings
---     pyodide-interaktiv        qpyodide-styling.css and the modules below
---     pyodide-interaktiv-feedback   qpyodide-feedback.js (feedback on only)
---   head, inline: coi-serviceworker.js's tag, Monaco's CSS, Font Awesome,
---     qpyodide-document-settings.js (template, placeholders get replaced;
---     a classic script, data only: it runs before every module)
---   modules, in this order: qpyodide-locale.js (QP_L), qpyodide-storage.js,
---     qpyodide-document-status.js,
---     qpyodide-storage-settings.js, qpyodide-worker-plugin.js,
---     qpyodide-document-engine-initialization.js, qpyodide-canvas-plots.js
---   before-body: qpyodide-monaco-editor-init.html
---   after-body : qpyodide-cell-classes.js, qpyodide-cell-initialization.js
---
--- A cell/document can also opt into `*-autoexec` (e.g. `pdf-autoexec`,
--- `html-autoexec`): instead of the interactive editor or a highlighted
--- source-only fallback, the cell is actually run via a local `python3`/
--- `python` interpreter at render time and replaced with its real output.
--- See collectAndRunAutoexecCells() / cellWantsAutoexecHere() below and the
--- README's "Real, executed output" section.
----

----
--- Setup variables for default initialization

-- Define a variable to check if pyodide is present.
local missingPyodideCell = true

-- Define a variable to only include the initialization once
local hasDonePyodideSetup = false

--- Setup default initialization values
-- Default values taken from:
-- https://pyodide.org/en/stable/usage/api/js-api.html#globalThis.loadPyodide

-- Where Pyodide can be found: ctm-libs' one Pyodide constant (E12; checks and
-- cells run on the same version), e.g.
-- https://cdn.jsdelivr.net/pyodide/v0.28.3/full/; `pyodide: base-url:` and
-- `build-variant:` still pin a project's own (e.g. .../v0.28.3/debug/).
local indexURL
local buildVariant = "full/"
local baseUrl

-- Asset URLs depend on this page's loaded settings, never on module loading.
local function initializeIndexURL()
  indexURL = ctm.runtime.indexURL()
  baseUrl = indexURL:sub(-#buildVariant) == buildVariant and indexURL:sub(1, -#buildVariant - 1) or indexURL
end

-- Backend for interactive Matplotlib plots (qpyodide-canvas-plots.js).
-- WebAgg needs the browser patch that Pyodide ships from 0.28 on; without it
-- the backend needs a Tornado server, which Pyodide does not have. A project
-- that pins an older Pyodide via `base-url:` therefore keeps the 1.6/1.7
-- html5_canvas_backend path. "auto": the URL names no version (e.g. a
-- self-hosted copy); the page then decides from the loaded Pyodide's version.
local canvasBackend = "webagg"

-- Major and minor version of the Pyodide release a base URL points to, e.g.
-- https://cdn.jsdelivr.net/pyodide/v0.27.2/ or .../npm/pyodide@0.27.2/.
-- nil if the URL names no version.
local function pyodideVersionFromUrl(url)
  local major, minor = url:match("/v(%d+)%.(%d+)%.%d+")
  if not major then
    major, minor = url:match("pyodide@(%d+)%.(%d+)%.%d+")
  end
  if not major then
    return nil
  end
  return tonumber(major), tonumber(minor)
end

local function canvasBackendForUrl(url)
  local major, minor = pyodideVersionFromUrl(url)
  if major == nil then
    return "auto"
  end
  if major == 0 and minor < 28 then
    return "html5-canvas"
  end
  return "webagg"
end

-- Define user directory
local homeDir = "/home/pyodide"

-- Define whether a startup status message should be displayed
local showStartUpMessage = "true"
-- pyodide: preload-packages, as the JavaScript literal the settings script gets:
-- "auto" (default), true or false.
local preloadPackages = '"auto"'
local examOutput = "false"
local fileMode, filePolicy, needsFilePanel = nil, nil, false
local stopAfter = 20

-- Define an empty string if no packages need to be installed.
local installPythonPackagesList = "''"

----
--- Setup variables for localization (i18n)

-- Active UI language: a code of ctm-libs' catalogue pyodide-interaktiv (en,
-- de, sv, nb, da). Resolved per render pass by resolveLang(). Default: English.
local lang = "en"

----
--- Setup variables for the AI feedback feature

-- Whether the feedback button should be rendered at all
local feedbackEnabled = "true"

-- Default persistence for the feedback configuration: "session" (the tab) or "local"
-- (remembered on the device, an explicit choice)
local feedbackStorage = "session"

-- Whether progressive hints (hint level rises with each click) are active
local feedbackHints = "true"

----
--- Setup variables for non-interactive output formats (PDF, docx, ...)

-- Whether `{pyodide-python}` cells fall back to plain, Python-highlighted
-- source in formats where the Pyodide/WASM runtime never runs. Off by
-- default -- opt in via `pyodide: pdf-fallback: true` document-wide, or
-- `#| pdf-fallback: true` on an individual cell.
local pdfFallback = "false"

----
--- Setup variables for local-storage autosave of editable cell code

-- Whether editable cells autosave their code to the browser's localStorage
-- and restore it (never auto-run) on later visits. Off by default -- opt in
-- via `pyodide: local-storage: true` document-wide, or `#| local-storage:
-- true/false` per cell (overrides the document default).
local localStorageEnabled = "false"

-- Optional "epoch" value baked into every saved-code storage key on this
-- page (see resolveLocalStorageEpoch() below and qpyodide-storage.js).
-- Lets a course re-render its way to a clean slate -- e.g. between two
-- groups sitting the same exam on shared lab PCs -- without relying on
-- every student remembering to clear their own saved code first. Off by
-- default (raw string, resolved by resolveLocalStorageEpoch()):
--   unset/false   -- unchanged behavior: saved code survives re-renders
--   true          -- a fresh value every render (even with zero content
--                    changes), so re-rendering alone retires every
--                    previously saved answer on this page
--   any other text -- used verbatim; the instructor bumps it by hand right
--                    before each new sitting/session, so an unrelated
--                    re-render/redeploy (e.g. a CI rebuild mid-exam)
--                    doesn't also wipe still-wanted student progress
local localStorageEpoch = "false"

----
--- Setup variables for real, executed output in any format (`*-autoexec`)

-- Recognized `<format>-autoexec` targets, in priority order. A render only
-- ever targets a single output format, so at most one of these ever
-- matches during one render pass; the first match becomes the active key
-- (e.g. "pdf-autoexec"). Add another Quarto format name here to support
-- e.g. `revealjs-autoexec` or `pptx-autoexec`.
local autoexecFormats = { "html", "pdf", "docx" }

-- Document-wide defaults, one per `<format>-autoexec` key found under the
-- `pyodide:` YAML block (e.g. `pyodide: { pdf-autoexec: true, html-autoexec:
-- true }`). Off by default; a cell's own `#| <format>-autoexec: ...`
-- overrides its document-wide default, the same way `pdf-fallback` does.
local autoexecDocDefaults = {}

-- Output of running every opted-in cell for this render pass, filled in by
-- collectAndRunAutoexecCells() -- a Pandoc-level pass that runs before
-- enablePyodideCodeCell ever sees a cell. Stays nil if nothing opted in, or
-- if no Python interpreter could be found.
local autoexecResults = nil
local autoexecIndex = 0

----
--- Setup variables for tracking number of code cells

-- Define a counter variable
local qPyodideCounter = 0

-- Initialize a table to store the CodeBlock elements
local qPyodideCapturedCodeBlocks = {}

-- Cells reserved via reservePendingCell() but not yet numbered -- see there
-- for why numbering can't happen at reservation time.
local pendingPyodideCells = {}

-- Initialize a table that contains the default cell-level options
local qPyodideDefaultCellOptions = {
  -- Left unset (rather than "interactive"): enablePyodideCodeCell() needs
  -- to tell "author wrote an explicit `#| context:`" apart from "nothing
  -- set, derive one from echo/include" -- qpyodideCreateCell()'s own
  -- switch already falls back to InteractiveCell for anything else
  -- (including ""), so leaving it unset here changes nothing observable.
  ["context"] = "",
  ["task"] = "",
  ["feedback-context"] = "",
  ["feedback-policy"] = "",
  ["warning"] = "true",
  ["message"] = "true",
  ["results"] = "markup",
  ["read-only"] = "false",
  ["output"] = "true",
  ["comment"] = "",
  ["eval"] = "",
  ["echo"] = "",
  ["include"] = "",
  ["code-fold"] = "",
  ["pdf-fallback"] = "",
  ["local-storage"] = "",
  ["save"] = "",
  ["label"] = "",
  ["autorun"] = "",
  ["classes"] = "",
  ["dpi"] = 72,
  ["fig-cap"] = "",
  ["fig-width"] = 7,
  ["fig-height"] = 5,
  ["out-width"] = "700px",
  ["out-height"] = ""
}

----
--- Process initialization

-- Check if variable missing or an empty string
local function isVariableEmpty(s)
  return s == nil or s == ''
end

-- Check if variable is present
local function isVariablePopulated(s)
  return not isVariableEmpty(s)
end

-- Check if a raw string/boolean option value (document YAML or `#|` cell
-- comment) should be interpreted as "on".
local function isTruthy(value)
  if isVariableEmpty(value) then
    return false
  end
  local normalized = tostring(value):lower()
  return normalized == "true" or normalized == "1"
end

-- Resolves the raw `pyodide: local-storage-epoch:` value (see its own
-- comment above, near `local localStorageEpoch`) into the actual string
-- baked into every saved-code storage key:
--   unset/false -> "" (off: unchanged behavior, no epoch component at all)
--   true        -> a value that's different on every render, even a
--                  content-identical one (os.time() alone isn't enough --
--                  two renders within the same second would collide -- so a
--                  random suffix is appended too)
--   other text  -> that text verbatim (manual, instructor-controlled)
local function resolveLocalStorageEpoch(rawValue)
  if isVariableEmpty(rawValue) then
    return ""
  end
  local normalized = tostring(rawValue):lower()
  if normalized == "false" or normalized == "0" then
    return ""
  end
  if normalized == "true" or normalized == "1" then
    return tostring(os.time()) .. "-" .. tostring(math.random(100000, 999999))
  end
  return tostring(rawValue)
end

local resolvedStorageEpoch = nil
local function storageEpoch()
  if resolvedStorageEpoch == nil then resolvedStorageEpoch = resolveLocalStorageEpoch(localStorageEpoch) end
  return resolvedStorageEpoch
end

-- Escapes a Lua string for safe embedding inside a double-quoted JS string
-- literal in the settings template. `local-storage-epoch` is free-text
-- instructor-authored YAML (same trust level as e.g. `home-dir` elsewhere in
-- this file, which isn't escaped at all) -- this is just cheap insurance
-- against a stray `"` or backslash breaking the generated JS.
local function jsStringEscape(s)
  return (s:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"))
end

-- Copy the top level value and its direct children
-- Details: http://lua-users.org/wiki/CopyTable
local function shallowcopy(original)
  -- Determine if its a table
  if type(original) == 'table' then
    -- Copy the top level to remove references
    local copy = {}
    for key, value in pairs(original) do
        copy[key] = value
    end
    -- Return the copy
    return copy
  else
    -- If original is not a table, return it directly since it's already a copy
    return original
  end
end

-- Custom method for cloning a table with a shallow copy.
function table.clone(original)
  return shallowcopy(original)
end

-- AI feedback can be off for a build (ai-feedback: enabled: false,
-- CTM_FEEDBACK=off). Then a cell gets no AI-only fields: neither the
-- options task, feedback-policy and feedback-context (their empty defaults
-- included) nor the policy selection and learning context. A cell with
-- `#| task:` stays an ordinary runnable cell. The policy name is still
-- checked, so both builds fail alike.
local aiOff = false
local AI_ONLY_OPTIONS = {"task", "feedback-policy", "feedback-context"}
local function withoutAiOnly(options)
  if aiOff then
    for _, key in ipairs(AI_ONLY_OPTIONS) do options[key] = nil end
  end
  return options
end
local function addFeedbackFields(block, options, contextBlock)
  if not feedback then return end
  local selection = feedback.selection(block, options)
  if aiOff then return end
  options.policySelection = selection
  options.feedbackContext = feedback.context(contextBlock or block, options, true)
end

local function mergeCellOptions(localOptions)
  -- Copy default options to the mergedOptions table
  local mergedOptions = table.clone(qPyodideDefaultCellOptions)

  -- Override default options with local options
  for key, value in pairs(localOptions) do
    if type(value) == "string" then
      -- Remove only enclosing quotes. Inner quotes and derivative primes
      -- are part of the instruction sent with the student's code.
      value = value:match('^"(.*)"$') or value:match("^'(.*)'$") or value
    end
    mergedOptions[key] = value
  end

  -- Return the customized options
  return mergedOptions
end

-- Parse the different Pyodide options set in the YAML frontmatter, e.g.
--
-- ```yaml
-- ----
-- pyodide:
--   base-url: https://cdn.jsdelivr.net/pyodide/[version]
--   build-variant: full
--   packages: ['matplotlib', 'pandas']
--   feedback: true
--   feedback-storage: session
--   feedback-hints: true
-- ----
-- ```
--
-- Determine the UI language for this render pass (ctm.locale, one resolver
-- for every CTM component): `pyodide: lang`, then `ctm-assessment: lang`
-- (HTML), then Quarto's own `lang`, then English; then the first language of
-- that tag's chain the catalogue has ("de-DE" -> de, "no" and "nn" -> nb,
-- unsupported -> en). Other formats read `pyodide: lang` from Quarto's map.
local function resolveLang(meta)
  if quarto.doc.is_format("html") then
    return (ctm.locale.resolve("pyodide-interaktiv"))
  end
  local raw = nil
  local pyodide = meta.pyodide
  if isVariablePopulated(pyodide) and isVariablePopulated(pyodide["lang"]) then
    raw = pandoc.utils.stringify(pyodide["lang"])
  elseif isVariablePopulated(meta["lang"]) then
    raw = pandoc.utils.stringify(meta["lang"])
  end
  return ctm.locale.language("pyodide-interaktiv", raw or "en")
end

-- The URL parts: the scripts load indexURL .. "pyodide.mjs", so both parts
-- must end in "/". The documented `build-variant: full` (and a base-url typed
-- without its trailing slash) would otherwise yield ".../fullpyodide.mjs".
local function setIndexURL()
  local function directory(part)
    if part ~= "" and part:sub(-1) ~= "/" then
      return part .. "/"
    end
    return part
  end
  indexURL = directory(baseUrl) .. directory(buildVariant)
end

-- `pyodide:` in formats other than HTML (PDF, docx, Markdown, ...): Quarto's
-- merged map, read as before 1.9 (pdf-fallback and *-autoexec act there).
local function setPyodideOptionsFromMeta(meta)

  -- Resolve the language first: it must also work for documents that have no
  -- `pyodide:` block at all, so this happens before the early return below.
  lang = resolveLang(meta)

  -- Retrieve the pyodide options from meta
  local pyodide = meta.pyodide

  -- Does this exist? If not, just return meta as we'll just use the defaults.
  if isVariableEmpty(pyodide) then
    return meta
  end

  -- The base URL used for downloading Python WebAssembly binaries
  if isVariablePopulated(pyodide["base-url"]) then
    baseUrl = pandoc.utils.stringify(pyodide["base-url"])
    canvasBackend = canvasBackendForUrl(baseUrl)
  end

  -- The build variant for Python WebAssembly binaries. Default: 'full'
  if isVariablePopulated(pyodide["build-variant"]) then
    buildVariant = pandoc.utils.stringify(pyodide["build-variant"])
  end

  if isVariablePopulated(pyodide["build-variant"]) or isVariablePopulated(pyodide["base-url"]) then
    setIndexURL()
  end

  -- The WebAssembly user's home directory and initial working directory. Default: '/home/pyodide'
  if isVariablePopulated(pyodide['home-dir']) then
    homeDir = pandoc.utils.stringify(pyodide["home-dir"])
  end

  -- Display a startup message indicating the pyodide state at the top of the document.
  if isVariablePopulated(pyodide['show-startup-message']) then
    showStartUpMessage = pandoc.utils.stringify(pyodide["show-startup-message"])
  end

  -- Enable/disable the AI feedback button. Default: true
  if isVariablePopulated(pyodide['feedback']) then
    feedbackEnabled = pandoc.utils.stringify(pyodide["feedback"])
  end

  -- Default persistence for feedback credentials: "local" or "session"
  if isVariablePopulated(pyodide['feedback-storage']) then
    feedbackStorage = pandoc.utils.stringify(pyodide["feedback-storage"])
  end

  -- Enable/disable progressive hints. Default: true
  if isVariablePopulated(pyodide['feedback-hints']) then
    feedbackHints = pandoc.utils.stringify(pyodide["feedback-hints"])
  end

  -- Document-wide default for the PDF/non-interactive fallback. Default:
  -- false (unchanged legacy behavior). Overridable per cell via
  -- `#| pdf-fallback: ...`.
  if isVariablePopulated(pyodide['pdf-fallback']) then
    pdfFallback = pandoc.utils.stringify(pyodide["pdf-fallback"])
  end

  -- Document-wide default for local-storage autosave. Default: false
  -- (unchanged legacy behavior, no autosave). Overridable per cell via
  -- `#| local-storage: ...`.
  if isVariablePopulated(pyodide['local-storage']) then
    localStorageEnabled = pandoc.utils.stringify(pyodide["local-storage"])
  end

  -- Storage "epoch" -- see the variable's own comment above for the
  -- true/false/free-text tri-state. Document-wide only: a whole-room reset
  -- doesn't make sense as a per-cell override.
  if isVariablePopulated(pyodide['local-storage-epoch']) then
    localStorageEpoch = pandoc.utils.stringify(pyodide["local-storage-epoch"])
  end

  -- Document-wide defaults for real, executed output. Every `<name>-
  -- autoexec` key under `pyodide:` is captured here, whether or not "name"
  -- is a format this particular render matches -- only the one matching
  -- the currently active render (see autoexecFormats) is ever read back.
  for key, value in pairs(pyodide) do
    if type(key) == "string" and key:match("%-autoexec$") then
      autoexecDocDefaults[key] = pandoc.utils.stringify(value)
    end
  end

  -- Attempt to install different packages.
  if isVariablePopulated(pyodide["packages"]) then
    -- Create a custom list
    local package_list = {}

    -- Iterate through each list item and enclose it in quotes
    for _, package_name in pairs(pyodide["packages"]) do
      table.insert(package_list, "'" .. pandoc.utils.stringify(package_name) .. "'")
    end

    installPythonPackagesList = table.concat(package_list, ", ")
  end

  return meta
end

local pageHasCells = false
-- pyodide: feedback, whatever the build: the cells' policy names are checked
-- in both builds (feedback.selection), so both fail alike.
local feedbackWanted = true

-- preload-packages: auto (the default, also for an empty value), or the on/off
-- values of the other options. true and false keep the meaning they had before
-- auto existed. Returns the JavaScript literal for the settings script.
local function preloadSetting()
  local S = ctm.settings
  local value, origin = S.get("pyodide", "preload-packages")
  if value == nil or value == "" then return '"auto"' end
  local word = type(value) == "string" and value:lower() or value
  if word == "auto" then return '"auto"' end
  if value == true or word == "true" or value == 1 or word == "1" then return "true" end
  if value == false or word == "false" or value == 0 or word == "0" then return "false" end
  quarto.log.warning("pyodide: preload-packages must be auto, true or false (or 1 or 0) (found "
    .. tostring(type(value) == "table" and quarto.json.encode(value) or value)
    .. (origin and (" in " .. origin) or "") .. "); using auto.")
  return '"auto"'
end

-- The keys this extension reads under `pyodide:` on HTML pages, besides `stop-after`, `lang`
-- and `save`, which ctm-libs knows for every section, and the `<format>-autoexec` key of
-- each of autoexecFormats: the others act in their own formats and may sit in a project's
-- `pyodide:` next to the HTML settings.
local SETTINGS_KEYS = {
  "base-url", "build-variant", "home-dir", "show-startup-message", "preload-packages",
  "output-mode", "files", "persist-files", "allowed-extensions", "max-file-size", "max-total-size", "csv-files", "feedback", "feedback-hints", "feedback-storage", "pdf-fallback",
  "local-storage", "local-storage-epoch", "packages",
}
for _, format in ipairs(autoexecFormats) do table.insert(SETTINGS_KEYS, format .. "-autoexec") end

-- One working directory per page. Cell switches show or hide the controls,
-- while the same transfer limits apply to every panel on the page.
local function readFilePolicy(S)
  local size = S.number("pyodide", "max-file-size", {positive = true, unit = "MiB"}) or 10
  -- A download is a single Uint8Array within the CTM worker's message budget.
  if size > 32 or size * 1048576 < 1 then
    ctm.fail("pyodide: max-file-size must be between one byte and 32 MiB, expressed in MiB")
  end
  local total = S.number("pyodide", "max-total-size", {positive = true, unit = "MiB"}) or 50
  if total * 1048576 < 1 or total * 1048576 > 9007199254740991 then
    ctm.fail("pyodide: max-total-size must be a positive number of MiB representing at least one byte")
  end
  local policy = {maxMiB = size, totalMiB = total}
  if S.get("pyodide", "allowed-extensions") ~= nil then
    local seen = {}
    policy.extensions = {}
    for _, value in ipairs(S.list("pyodide", "allowed-extensions")) do
      local ext = value:lower():gsub("^%.", "")
      if not ext:match("^[a-z0-9][a-z0-9_+%-]*$") then
        ctm.fail("pyodide: allowed-extensions expects file extensions such as csv or .npy")
      end
      if not seen[ext] then table.insert(policy.extensions, ext) end
      seen[ext] = true
    end
    if #policy.extensions == 0 then ctm.fail("pyodide: allowed-extensions cannot be empty") end
  end
  return policy
end

-- `pyodide:` on HTML pages (1.9): ctm-libs' settings reader combines the
-- section key by key across _quarto.yml, profiles, _metadata.yml and the
-- page, and stops the render for credential-like keys. Every
-- value keeps the meaning it had (step-3 design §18.2): the on/off options
-- take true, false, 1 and 0; a value that broke the page's script before
-- (`feedback: yes`) now warns once and uses the default. Empty values count
-- as unset, as before.
local function setPyodideOptionsFromSettings(meta)
  lang = resolveLang(meta)
  local S = ctm.settings
  local function text(key)
    local value = S.string("pyodide", key)
    if value ~= nil and value ~= "" then return value end
    return nil
  end
  local function onOff(key, default)
    local value = S.get("pyodide", key)
    if value == nil or value == "" then return default end
    return (S.bool("pyodide", key, {loose = true, digits = true, default = default}))
  end

  local base, variant = text("base-url"), text("build-variant")
  if base then
    baseUrl = base
    canvasBackend = canvasBackendForUrl(baseUrl)
  end
  if variant then buildVariant = variant end
  if base or variant then setIndexURL() end
  homeDir = text("home-dir") or homeDir
  showStartUpMessage = tostring(onOff("show-startup-message", true))
  preloadPackages = preloadSetting()
  filePolicy = readFilePolicy(S)
  if onOff("persist-files", false) then filePolicy.persist = true end
  if S.get("pyodide", "files") ~= nil then
    fileMode = onOff("files", false) and "files"
  else
    fileMode = onOff("csv-files", false) and "csv-files"
  end
  stopAfter = ctm.runtime.stopAfter("pyodide")
  examOutput = tostring(S.choice("pyodide", "output-mode", {"rich", "exam"}, {default = "rich"}) == "exam")
  -- Feedback is on unless pyodide: feedback: false, and only in builds with
  -- AI feedback (asked directly: no dependence on the filter order). An
  -- explicit pyodide: feedback: true on a page with cells is a request, which
  -- a build without AI feedback names in its message once; the default is
  -- no request.
  local wanted = onOff("feedback", true)
  feedbackWanted = wanted
  local explicit, origin = S.get("pyodide", "feedback")
  if wanted and explicit ~= nil and pageHasCells then
    wanted = ctm.feedback.request("pyodide-interaktiv", true, "pyodide: feedback: true" .. (origin and (" in " .. origin) or ""))
  elseif wanted then
    wanted = ctm.feedback.enabled()
  end
  aiOff = not ctm.feedback.enabled()
  feedbackEnabled = tostring(wanted)
  feedbackHints = tostring(onOff("feedback-hints", true))
  feedbackStorage = text("feedback-storage") or feedbackStorage
  pdfFallback = text("pdf-fallback") or pdfFallback
  localStorageEnabled = tostring(onOff("local-storage", false))
  localStorageEpoch = text("local-storage-epoch") or localStorageEpoch
  -- Only the active format's key is read (html-autoexec).
  local autoexecKey = "html-autoexec"
  if onOff(autoexecKey, false) then autoexecDocDefaults[autoexecKey] = "true" end
  local packages = {}
  for _, name in ipairs((S.list("pyodide", "packages"))) do
    table.insert(packages, "'" .. name .. "'")
  end
  if #packages > 0 then
    installPythonPackagesList = table.concat(packages, ", ")
    -- With auto, the page's package list (ctm.python) names them too.
    if preloadPackages == '"auto"' then ctm.python.add({packages = (S.list("pyodide", "packages")), origin = "pyodide-interaktiv: packages", group = "pyodide-interaktiv"}) end
  end
  -- Every other key under `pyodide:` warns that it is ignored (ctm-libs interface level 5),
  -- so a misspelt setting such as `feedbak: true` stops a strict build. An older ctm-libs
  -- does not check the keys.
  if (tonumber(ctm.api) or 0) >= 5 then S.declare("pyodide", SETTINGS_KEYS) end
  return meta
end

-- This extension's version (its manifest), the version of its HTML
-- dependencies: a new release is a new URL, so browsers fetch it.
local versionFound = nil
local function extensionVersion()
  if versionFound then return versionFound end
  local file = io.open(quarto.utils.resolve_path("_extension.yml"), "r")
  versionFound = file and file:read("*a"):match("\nversion:%s*['\"]?([%w%.%-]+)") or "0"
  if file then file:close() end
  return versionFound
end

-- Read a file that lives next to this .lua filter (resolved via Quarto's path API).
local function readTemplateFile(template)
  local path = quarto.utils.resolve_path(template)
  local file = io.open(path, "r")
  if not file then
    error("\nWe were unable to read the template file `" .. template .. "` from the extension directory.\n\n" ..
          "Double check that the extension is fully available by comparing the \n" ..
          "`_extensions/Erasmus-CTM/pyodide-interaktiv` directory with the main repository:\n" ..
          "https://github.com/Erasmus-CTM/Pyodide-interaktiv/tree/main/_extensions/pyodide-interaktiv\n\n" ..
          "You may need to modify `.gitignore` to allow the extension files using:\n" ..
          "!_extensions/*/*/*\n")
    return nil
  end
  local content = file:read "*a"
  file:close()
  return content
end

-- Replace {{ KEYWORD }} placeholders in a template string.
local function substitute_in_file(contents, substitutions)
  contents = contents:gsub("{{%s*(.-)%s*}}", substitutions)
  return contents
end

local function initializationPyodide()

  -- Write cell code as JSON into an inline <script>: if the code contains
  -- the string "</script>", the HTML parser ends the script tag mid-way and
  -- the rest of the page shows up as text. "</" is therefore escaped to
  -- "<\/" (identical in JSON and JavaScript, but harmless in HTML).
  local cellDetails = quarto.json.encode(qPyodideCapturedCodeBlocks)
  cellDetails = cellDetails:gsub("</", "<\\/")

  -- Setup different Pyodide specific initialization variables
  local substitutions = {
    ["INDEXURL"] = indexURL,
    ["CANVASBACKEND"] = canvasBackend,
    ["HOMEDIR"] = jsStringEscape(homeDir),
    ["SHOWSTARTUPMESSAGE"] = showStartUpMessage,
    ["PRELOADPACKAGES"] = preloadPackages,
    ["EXAMOUTPUT"] = examOutput,
    ["STOPAFTER"] = tostring(stopAfter),
    ["INSTALLPYTHONPACKAGESLIST"] = installPythonPackagesList,
    ["QPYODIDECELLDETAILS"] = cellDetails,
    ["FEEDBACKENABLED"] = feedbackEnabled,
    ["FEEDBACKSTORAGE"] = feedbackStorage,
    ["FEEDBACKHINTS"] = feedbackHints,
    ["LOCALSTORAGEENABLED"] = tostring(isTruthy(localStorageEnabled)),
    ["LOCALSTORAGEEPOCH"] = jsStringEscape(storageEpoch()),
    ["LANG"] = lang
  }

  -- Make sure we perform a copy
  local initializationTemplate = readTemplateFile("qpyodide-document-settings.js")

  -- Make the necessary substitutions
  local initializedPyodideConfiguration = substitute_in_file(initializationTemplate, substitutions)

  return initializedPyodideConfiguration
end

local function generateHTMLElement(tag)
  -- Store a map containing opening and closing tabs
  local tagMappings = {
      module = { opening = "<script type=\"module\">\n", closing = "\n</script>" },
      js = { opening = "<script type=\"text/javascript\">\n", closing = "\n</script>" },
      css = { opening = "<style type=\"text/css\">\n", closing = "\n</style>" }
  }

  -- Find the tag
  local tagMapping = tagMappings[tag]

  -- If present, extract tag and return
  if tagMapping then
      return tagMapping.opening, tagMapping.closing
  else
      quarto.log.error("Invalid tag specified")
  end
end

-- Custom functions to include values into Quarto
-- https://quarto.org/docs/extensions/lua-api.html#includes

local function includeTextInHTMLTag(location, text, tag)

  -- Obtain the HTML element opening and closing tag
  local openingTag, closingTag = generateHTMLElement(tag)

  -- Insert the file into the document using the correct opening and closing tags
  quarto.doc.include_text(location, openingTag .. text .. closingTag)

end

local function includeFileInHTMLTag(location, file, tag)

  -- Obtain the HTML element opening and closing tag
  local openingTag, closingTag = generateHTMLElement(tag)

  -- Retrieve the file contents
  local fileContents = readTemplateFile(file)

  -- Insert the file into the document using the correct opening and closing tags
  quarto.doc.include_text(location, openingTag .. fileContents .. closingTag)

end


-- Only pages whose authored cells mention the reader carry its Python source.
-- Send it with the page so embedded pages and restarts need no extra fetch.
local function includeMeasurementReader()
  local reader, plot = false, false
  for _, cell in ipairs(qPyodideCapturedCodeBlocks) do
    reader = reader or cell.code:find("%f[%w_]ctm_data%f[^%w_]")
    plot = plot or cell.code:find("%.plot%s*%(")
  end
  if not reader then return end
  local file = io.open(ctm.path("python", "ctm_data.py"), "r")
  if not file then ctm.fail("The measurement reader is missing. Update CTM Assessment: " .. INSTALL) end
  local source = file:read("*a")
  file:close()
  local json = quarto.json.encode(source):gsub("<", "\\u003c")
  quarto.doc.include_text("in-header", '<script type="application/json" id="qpyodide-data">' .. json .. '</script>')
  local packages = plot and {"numpy", "matplotlib"} or {"numpy"}
  if preloadPackages == '"auto"' then
    ctm.python.add({packages = packages, origin = "ctm_data", group = "pyodide-interaktiv"})
  end
  local imports = rawget(_G, "__ctmAuthorImports")
  if imports and imports.addModule then imports.addModule("ctm_data", packages) end
end

-- Setup Pyodide's pre-requisites once per document.
local function ensurePyodideSetup()

  -- If we've included the initialization, then bail.
  if hasDonePyodideSetup then
    return
  end

  -- Otherwise, let's include the initialization script _once_
  hasDonePyodideSetup = true
  includeMeasurementReader()

  -- The Python worker (ctm-libs: CTMWorker) and coi-serviceworker.js, which
  -- makes the page cross-origin isolated on hosts without COOP/COEP headers
  -- (GitHub Pages), for input() and a graceful Stop: ctm-libs writes the file
  -- once at the output root and loads it relative to the project root, as
  -- this extension did. Under `embed-resources: true` the script is inlined
  -- and cannot register itself; Python works without it (Stop restarts the
  -- worker -- see Known limitations).
  ctm.layout.use()
  ctm.runtime.page()

  local initializedConfigurationPyodide = initializationPyodide()

  -- Insert different partial files to create a monolithic document.
  -- https://quarto.org/docs/extensions/lua-api.html#includes

  -- Embed Support Files to Avoid Resource Registration Issues
  -- Note: We're not able to use embed-resources due to the web assembly binary
  -- and the potential for additional service worker files.
  --
  -- Font Awesome via its JS (SVG) kit, not the CSS/webfont one: the CSS kit
  -- needs its `@font-face` files, which `embed-resources: true` does not
  -- reliably inline -- every fa-* icon (gear, spinner, copy, ...) silently
  -- goes blank in a self-contained export. The JS kit replaces each
  -- `<i class="fa-...">` with an inline `<svg>` instead, so nothing depends
  -- on a separate font file surviving the bundling; markup elsewhere in
  -- this extension is unchanged either way.
  ctm.assets.use()
  local function attribute(value)
    return value:gsub("&", "&amp;"):gsub('"', "&quot;"):gsub("<", "&lt;"):gsub(">", "&gt;")
  end
  -- With COEP credentialless, Chromium refetches cross-origin no-CORS
  -- scripts and styles on each navigation. jsDelivr allows anonymous CORS.
  -- Monaco identifies an existing stylesheet by its module name or literal
  -- URL. Local files use a relative URL here and an absolute one in the loader.
  local monacoCORS = ctm.assets.mode() == "cdn" and ' crossorigin="anonymous"' or ''
  quarto.doc.include_text("in-header",
    '<link rel="stylesheet" href="' .. attribute(ctm.assets.url("monaco-editor", "min/vs/editor/editor.main.css")) .. '" data-name="vs/editor/editor.main"' .. monacoCORS .. ' />\n' ..
    '<script src="' .. attribute(ctm.assets.url("font-awesome", "js/all.min.js")) .. '" defer crossorigin="anonymous"></script>')


  -- The UI translations: ctm-libs' catalogue pyodide-interaktiv (classic head
  -- scripts, before every module); qpyodide-locale.js sets globalThis.QP_L.
  ctm.locale.use("pyodide-interaktiv")

  -- The page's settings and cells: an inline classic script in the head. It
  -- runs while the page is parsed, after the dependencies' classic scripts
  -- (ctm-libs) and before every module below.
  includeTextInHTMLTag("in-header", initializedConfigurationPyodide, "js")

  -- This extension's CSS and modules: cacheable files, one HTML dependency
  -- (D1; inlined only under embed-resources). Modules run after the page is
  -- parsed, in document order: the head's in this order, then the ones at
  -- the end of the body.
  --   qpyodide-locale.js           QP_L, the UI text in the page's language
  --   qpyodide-storage.js          local-storage autosave (load/save/clear)
  --   qpyodide-document-status.js  the status line, input() and COI state
  --   qpyodide-storage-settings.js the autosave settings (needs qpyodideStorage)
  --   qpyodide-worker-plugin.js    this extension's part of the worker
  --   qpyodide-document-engine-initialization.js  brings Python online
  --   qpyodide-canvas-plots.js     interactive plots and worker controls
  --   qpyodide-cell-classes.js, qpyodide-cell-initialization.js (end of body)
  local function module(file, afterBody)
    return {path = quarto.utils.resolve_path(file), attribs = {type = "module"}, afterBody = afterBody or nil}
  end
  local scripts = {
    module("qpyodide-locale.js"),
    module("qpyodide-storage.js"),
    module("qpyodide-document-status.js"),
    module("qpyodide-storage-settings.js"),
    module("qpyodide-worker-plugin.js"),
    module("qpyodide-document-engine-initialization.js"),
    module("qpyodide-webagg.js"),
    module("qpyodide-canvas-plots.js"),
  }
  if needsFilePanel then
    ctm.deps.html({name = "ctm-file-picker", scripts = {"runtime/file-picker.js"}})
    table.insert(scripts, module("qpyodide-files.js", true))
  end
  table.insert(scripts, module("qpyodide-cell-classes.js", true))
  table.insert(scripts, module("qpyodide-cell-initialization.js", true))
  ctm.deps.html({
    name = "pyodide-interaktiv",
    resources = {quarto.utils.resolve_path("qpyodide-worker-module.js")},
    version = extensionVersion(),
    stylesheets = {quarto.utils.resolve_path("qpyodide-webagg.css"), quarto.utils.resolve_path("qpyodide-styling.css")},
    scripts = scripts
  })
  -- The AI feedback adapter, only when feedback is on.
  if feedbackEnabled == "true" then
    ctm.deps.html({name = "pyodide-interaktiv-feedback", version = extensionVersion(), scripts = {module("qpyodide-feedback.js")}})
  end

  -- Insert the Monaco Editor initialization
  local monaco = readTemplateFile("qpyodide-monaco-editor-init.html")
  monaco = substitute_in_file(monaco, {
    MONACOCORS = monacoCORS,
    MONACOLOADER = attribute(ctm.assets.url("monaco-editor", "min/vs/loader.js"))
  })
  quarto.doc.include_text("before-body", monaco)

end

local function qPyodideJSCellInsertionCode(counter)
  local insertionLocation = '<div id="qpyodide-insertion-location-' .. counter ..'"></div>\n'
  local noscriptWarning = '<noscript>' .. ctm.locale.text("pyodide-interaktiv", "noscript", lang) .. '</noscript>'
  return insertionLocation .. noscriptWarning
end

-- Bridge to Quarto's own resolved document/project/profile-level options
-- (`code-fold:` today; the same primitive works for any other key Quarto
-- resolves the same way, e.g. `echo`, `eval`, `warning`, `code-summary`).
--
-- Quarto resolves these (project + profile + document, with format-level
-- defaulting) into a `param()` lookup that its own *core* filters (bundled
-- in main.lua) call as a bare global -- but that global is only injected
-- into main.lua's Lua state, not into the separate sandbox extension
-- filters run in (confirmed empirically: `param` is undefined here, while
-- `_G.param` still resolves to the same function via the shared top-level
-- `_G` table). There is no documented public replacement for this in the
-- extension Lua API as of Quarto 1.8 (`quarto.metadata.get` exists but
-- does not return format params such as `code-fold`). Reached defensively
-- so a future Quarto release that removes this can only make resolved
-- values fall back to "not set", never error out.
local function readDocumentQuartoParam(name)
  local paramFn = rawget(_G, "param")
  if type(paramFn) ~= "function" then
    return nil
  end
  local ok, value = pcall(paramFn, name)
  if not ok then
    return nil
  end
  return value
end

local function stringifyQuartoParam(value)
  if value == nil then
    return nil
  elseif type(value) == "boolean" or type(value) == "number" then
    return tostring(value)
  elseif type(value) == "string" then
    return value
  end
  local ok, result = pcall(pandoc.utils.stringify, value)
  if ok then
    return result
  end
  return nil
end

-- Resolve one Quarto-native option for a cell: the cell's own `#| <name>:`
-- override takes precedence over Quarto's document/project/profile-level
-- default for the same key; `fallback` applies when neither is set.
-- Returns the resolved value lowercased (raw strings/booleans/numbers
-- only -- callers interpret the result themselves, same as Quarto's own
-- `foldAttribute()`/`attribute()` helpers do for their respective option).
local function resolveQuartoParam(name, cellOverride, fallback)
  local raw

  if isVariablePopulated(cellOverride) then
    raw = cellOverride
  else
    raw = stringifyQuartoParam(readDocumentQuartoParam(name))
  end

  if raw == nil or raw == "" then
    return fallback
  end

  return raw:lower()
end

-- Resolve the initial fold state ("hide" = start collapsed, "show" = start
-- expanded) for one pyodide cell, mirroring Quarto's own `foldAttribute()`
-- (see share/filters/main.lua -> foldcode.lua) so that this extension picks
-- up the exact same `code-fold` setting Quarto's native code-fold uses.
--
-- Precedence:
--   1. `#| code-fold: ...` set directly on the cell
--   2. Quarto's own `code-fold:` -- document YAML, a profile, or the
--      project's `_quarto.yml`.
--   3. Neither set -> "show" (previous, unconditional default is preserved)
local function resolveFoldState(cellOverride)
  local resolved = resolveQuartoParam("code-fold", cellOverride, "show")

  if resolved == "true" or resolved == "1" or resolved == "hide" then
    return "hide"
  else
    -- Covers "false", "0", "show", "none", and anything unrecognized.
    return "show"
  end
end

-- Resolve whether a `{pyodide-python}` cell is allowed to ever actually
-- execute -- real subprocess execution via `*-autoexec`, or being handed to
-- the interactive Pyodide editor at all -- mirroring a real `{python}`
-- cell's `eval` option (and resolved the same cascading way
-- resolveFoldState() resolves `code-fold`).
--
-- Precedence:
--   1. `#| eval: ...` set directly on the cell
--   2. Quarto's own `eval:` -- document YAML, a profile, or the project's
--      `_quarto.yml`
--   3. Neither set -> true (Quarto's own default: cells execute)
local function resolveEvalEnabled(cellOverride)
  return isTruthy(resolveQuartoParam("eval", cellOverride, "true"))
end

-- `echo`/`include`, resolved the same cascading way as `eval` above (both
-- default to true, matching Quarto's own defaults).
local function resolveEchoEnabled(cellOverride)
  return isTruthy(resolveQuartoParam("echo", cellOverride, "true"))
end

local function resolveIncludeEnabled(cellOverride)
  return isTruthy(resolveQuartoParam("include", cellOverride, "true"))
end

-- Whether a CodeBlock is one of this extension's `{pyodide-python}` cells. A cell is written
-- ```{.pyodide-python} (the dot form, which every Quarto reads as a plain code block for
-- filters) or ```{pyodide-python} (the form of older pages, whose class Quarto keeps with its
-- braces). Both mean the same; nothing else of the cell differs.
local function isPyodideCell(el)
  return el.attr ~= nil and (el.attr.classes:includes("pyodide-python") or el.attr.classes:includes("{pyodide-python}"))
end

-- Send the already-parsed cell to the umbrella's one Python AST collector.
-- Resolve the page-global at handling time; the hook initializes it after load.
local function collectAuthorCell(code, options)
  if not quarto.doc.is_format("html") then return end
  local imports = rawget(_G, "__ctmAuthorImports")
  if type(imports) == "table" and type(imports.add) == "function" then
    imports.add({
      source = code, packages = ctm.settings.list("pyodide", "packages"),
      origin = "pyodide-interaktiv:" .. tostring(options["label"] or "") .. ":cell"
    })
  elseif ctm.assets.mode() == "local" then
    ctm.fail("pyodide-interaktiv: local asset builds require the CTM Assessment author-import collector. Update CTM Assessment: " .. INSTALL)
  end
end

-- Extract Quarto code cell options from the block's text
local function extractCodeBlockOptions(block)

  -- Access the text aspect of the code block
  local code = block.text

  -- Define two local tables:
  --  the block's attributes
  --  the block's code lines
  local cellOptions = {}
  local newCodeLines = {}
  -- The `#|` keys as the author wrote them, in order (warnAboutUnknownOptions).
  local writtenKeys = {}

  -- Iterate over each line in the code block
  for line in code:gmatch("([^\r\n]*)[\r\n]?") do
    -- Check if the line starts with "#|" and extract the key-value pairing
    -- e.g. #| key: value goes to cellOptions[key] -> value
    local key, value = line:match("^#|%s*(.-):%s*(.-)%s*$")

    -- If a special comment is found, then add the key-value pairing to the cellOptions table
    if key and value then
      cellOptions[key] = value
      table.insert(writtenKeys, key)
    else
      -- Otherwise, it's not a special comment, keep the code line
      table.insert(newCodeLines, line)
    end
  end

  addFeedbackFields(block, cellOptions)
  if cellOptions.context and cellOptions.context ~= "setup" and cellOptions.context ~= "output" and cellOptions.context ~= "interactive" then cellOptions.context = "" end
  -- Merge cell options with default options
  cellOptions = withoutAiOnly(mergeCellOptions(cellOptions))

  -- Set the codeblock text to exclude the special comments.
  cellCode = table.concat(newCodeLines, '\n')

  -- Return the code alongside options and the keys as written
  return cellCode, cellOptions, writtenKeys
end

-- Interpret a `pdf-fallback` value (document- or cell-level, always a raw
-- string coming out of YAML/`#|` parsing) as on/off.
local function isPdfFallbackEnabled(value)
  if isVariableEmpty(value) then
    return false
  end
  local normalized = tostring(value):lower()
  return normalized == "true" or normalized == "python" or normalized == "1"
end

-- Which `<format>-autoexec` key applies to the format currently being
-- rendered, or nil if none of autoexecFormats matches (autoexec then simply
-- doesn't apply for this render -- existing pdf-fallback/interactive
-- handling is unaffected).
local function resolveAutoexecOptionKeyForCurrentFormat()
  for _, format in ipairs(autoexecFormats) do
    if quarto.doc.is_format(format) then
      return format .. "-autoexec"
    end
  end
  return nil
end

-- Whether one cell wants real, executed output for the format currently
-- being rendered: the cell's own `#| <format>-autoexec: ...` overrides the
-- document-wide default for that same key.
local function cellWantsAutoexecHere(cellOptions)
  local key = resolveAutoexecOptionKeyForCurrentFormat()
  if key == nil then
    return false
  end

  local override = cellOptions[key]
  if isVariablePopulated(override) then
    return isTruthy(override)
  end

  return isTruthy(autoexecDocDefaults[key])
end

----
--- Temp-file helpers for autoexec. Deliberately not os.tmpname(): on
--- Windows it can hand back a root-directory path that io.open() then
--- fails to create.

local autoexecTmpCounter = 0
math.randomseed(os.time())

local function autoexecTmpDir()
  return os.getenv("TMPDIR") or os.getenv("TEMP") or os.getenv("TMP") or "/tmp"
end

local function makeAutoexecTmpPath(suffix)
  autoexecTmpCounter = autoexecTmpCounter + 1
  local sep = package.config:sub(1, 1)
  return autoexecTmpDir() .. sep .. "qpyautoexec_" .. tostring(os.time()) .. "_" ..
      tostring(math.random(100000, 999999)) .. "_" .. autoexecTmpCounter .. suffix
end

-- Where a captured matplotlib figure ends up, for the format currently
-- being rendered.
--
-- LaTeX-based output (`pdf`) needs a real file on disk: Quarto hands the
-- generated `.tex` to a separate LaTeX run, so `\includegraphics` has to
-- name a path that still exists and still resolves at that point. The
-- files are therefore written into this directory, relative to the
-- render's working directory -- the same directory the `.tex` itself is
-- written to and compiled in, so the path that lands in the document is
-- relative and portable, exactly like Quarto's own `<doc>_files/figure-pdf`
-- output. (An absolute path into the system temp directory would "work"
-- only on the machine that rendered it, leaks the local username into the
-- document, and breaks the moment the temp directory is cleaned.)
--
-- Everything else (`html`, `docx`) is written by pandoc itself, which
-- resolves a `data:` URI through its media bag -- so the PNG is embedded
-- straight into the document and no files are left behind in the source
-- tree at all. That also sidesteps HTML resource copying entirely: a
-- relative path would otherwise have to survive Quarto's per-page URL
-- rewriting (chapter pages live one directory down from the render root).
local autoexecFigureDirName = "qpyodide-figures"

local function autoexecFigureDir()
  if quarto.doc.is_format("pdf") then
    return autoexecFigureDirName
  end
  return ""
end

-- A trailing bare expression's value is printed too (if not None), mirroring
-- how the interactive Pyodide runtime auto-displays a cell's last
-- expression. Everything else only ever prints what the code itself prints.
--
-- `__QPY_FIG_DIR__` is substituted by autoexecDriverPrelude() below.
local autoexecDriverPreludeTemplate = [==[
import ast, sys, traceback

# Whatever this prints is read back by the Lua side as UTF-8 (pandoc's own
# encoding). Python only defaults to UTF-8 for a pipe on some platforms --
# on Windows it defaults to the ANSI code page, where a single non-encodable
# character in a cell's output raises UnicodeEncodeError and takes down the
# whole driver, losing every remaining cell's output. Pin it.
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

_ns = {}

# Directory for captured figures, relative to this process's working
# directory (inherited from pandoc). Empty means "embed the PNG as a
# data: URI instead of writing a file" -- see autoexecFigureDir().
_qpy_fig_dir = "__QPY_FIG_DIR__"
_qpy_cell_index = 0
_qpy_fig_index = 0

# Real Python has no display protocol of its own, so plt.show() by default
# tries to pop up an interactive window using whatever GUI backend happens
# to be installed -- disruptive during an unattended render, and the figure
# would never end up in the rendered document anyway. Mirror what the
# browser-side Pyodide worker does (see PY_SETUP in
# qpyodide-document-engine-initialization.js): force the non-interactive
# Agg backend, and make plt.show() / fig.show() the trigger that releases a
# figure as a PNG. Each released figure is announced on a marker line; the
# Lua side (see splitAutoexecOutput()) pulls those back out of the captured
# stdout and turns them into real images, in the order they were printed.
# Wrapped in try/except so cells that never touch matplotlib still work on
# an interpreter that does not have matplotlib installed.
try:
    import matplotlib
    matplotlib.use("Agg")
    from matplotlib import pyplot as _qpy_plt
    import matplotlib.figure as _qpy_figmod

    def _qpy_release_figure(fig):
        global _qpy_fig_index
        import base64, io, os
        _qpy_fig_index = _qpy_fig_index + 1
        buf = io.BytesIO()
        fig.savefig(buf, format="png", bbox_inches="tight")
        # Closing mirrors a local script: the shown window is gone, and a
        # following plt.plot() starts a new figure instead of drawing into
        # the old one.
        _qpy_plt.close(fig)
        data = buf.getvalue()
        if _qpy_fig_dir:
            os.makedirs(_qpy_fig_dir, exist_ok=True)
            # Deterministic name: re-rendering overwrites the previous
            # run's figure instead of piling up a new file every time.
            name = "cell-%d-figure-%d.png" % (_qpy_cell_index, _qpy_fig_index)
            path = os.path.join(_qpy_fig_dir, name)
            with open(path, "wb") as fh:
                fh.write(data)
            ref = path.replace(os.sep, "/")
        else:
            ref = "data:image/png;base64," + base64.b64encode(data).decode("ascii")
        print("<<<QPYAUTOEXEC_FIG:%s>>>" % ref)

    def _qpy_show(*args, **kwargs):
        # get_fignums() returns a copy, so closing inside the loop is fine.
        for num in _qpy_plt.get_fignums():
            _qpy_release_figure(_qpy_plt.figure(num))

    def _qpy_figure_show(self, *args, **kwargs):
        _qpy_release_figure(self)

    _qpy_plt.show = _qpy_show
    _qpy_figmod.Figure.show = _qpy_figure_show
except Exception:
    _qpy_plt = None

def _run(i, path, label):
    global _qpy_cell_index, _qpy_fig_index
    _qpy_cell_index = i
    _qpy_fig_index = 0
    try:
        with open(path, "r", encoding="utf-8") as f:
            src = f.read()
        # Compiled under a short synthetic filename (not the real temp
        # path): keeps tracebacks short enough to fit the page and avoids
        # leaking local temp-directory/username paths into the document.
        tree = ast.parse(src, filename=label, mode="exec")
        last_expr = None
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            last_expr = tree.body.pop()
        exec(compile(tree, label, "exec"), _ns)
        if last_expr is not None:
            value = eval(compile(ast.Expression(last_expr.value), label, "eval"), _ns)
            if value is not None:
                print(str(value))
    except BaseException:
        # BaseException, not Exception: a bare sys.exit() in one cell raises
        # SystemExit, which would otherwise tear down the whole driver --
        # every following cell then silently renders with no output at all,
        # and (on a non-zero exit code) the Lua side sees the pipe fail and
        # degrades the entire document. Report it as that one cell's error
        # and carry on, the way IPython treats SystemExit in a notebook.
        # Printed to stdout on purpose: only stdout is captured by the Lua
        # side (pandoc.pipe), so an error must land there to end up in the
        # cell's own output slot instead of vanishing into the render log.
        # Frames are filtered down to the cell's own code (filename ==
        # label): without this, every traceback would also show this
        # driver's own exec/eval call sites and their real temp-file paths
        # (leaking the local username/temp dir into the rendered document),
        # the same way Jupyter/IPython hide their own execution machinery
        # from a cell's traceback.
        exc_type, exc_value, exc_tb = sys.exc_info()
        frames = [f for f in traceback.extract_tb(exc_tb) if f.filename == label]
        print("Traceback (most recent call last):")
        sys.stdout.writelines(traceback.format_list(frames))
        sys.stdout.writelines(traceback.format_exception_only(exc_type, exc_value))
    # Discard figures the cell never showed, exactly like the browser-side
    # runtime does after every cell run: one cell corresponds to one script
    # run, so leftover open figures must not spill into the next cell's
    # plt.show() (which would output them all at once, attached to the
    # wrong cell).
    if _qpy_plt is not None:
        try:
            _qpy_plt.close("all")
        except Exception:
            pass
    sys.stdout.flush()
    print("<<<QPYAUTOEXEC_END_%d>>>" % i)

]==]

-- The driver prelude with this render's figure directory baked in.
local function autoexecDriverPrelude()
  local dir = autoexecFigureDir():gsub("\\", "/")
  return (autoexecDriverPreludeTemplate:gsub("__QPY_FIG_DIR__", dir))
end

-- Extract the top-level module names referenced via `import X` / `from X
-- import Y` across every opted-in cell's source (e.g. `scipy.linalg` ->
-- `scipy`; a submodule import says nothing extra about whether the
-- top-level package is installed). Used to test candidate interpreters
-- below for whether they actually have what the cells need, not just
-- whether they exist.
local function extractImportedModules(cellSources)
  local seen = {}
  local modules = {}

  local function addModule(name)
    local top = name:match("^([%w_]+)")
    if top and not seen[top] then
      seen[top] = true
      table.insert(modules, top)
    end
  end

  for _, src in ipairs(cellSources) do
    for line in src:gmatch("([^\r\n]+)") do
      local fromModule = line:match("^%s*from%s+([%w_%.]+)%s+import")
      if fromModule then
        addModule(fromModule)
      else
        local importList = line:match("^%s*import%s+(.+)$")
        if importList then
          importList = importList:gsub("#.*$", "")
          for entry in importList:gmatch("[^,]+") do
            local name = entry:match("^%s*([%w_%.]+)")
            if name then
              addModule(name)
            end
          end
        end
      end
    end
  end

  return modules
end

-- Whether interpreter `cmd` exists on PATH AND can import every module in
-- `modules` (an empty list only proves existence). Never throws.
local function candidateSatisfiesImports(cmd, modules)
  if #modules == 0 then
    local ok = pcall(pandoc.pipe, cmd, { "--version" }, "")
    return ok
  end
  local checkScript = "import " .. table.concat(modules, ", ")
  local ok = pcall(pandoc.pipe, cmd, { "-c", checkScript }, "")
  return ok
end

-- Split one cell's raw captured stdout into an ordered list of segments:
--   { kind = "text",  value = <printed text> }
--   { kind = "image", value = <path or data: URI> }
-- The "<<<QPYAUTOEXEC_FIG:...>>>" marker lines are written by
-- _qpy_release_figure() in the driver prelude, at the moment the figure is
-- shown. Keeping the split ordered (rather than "all text, then all
-- images") preserves the real interleaving of a cell that prints, plots,
-- and then prints again -- the same order a reader sees in the browser.
local function splitAutoexecOutput(text)
  local segments = {}
  local pendingLines = {}

  local function flushText()
    -- Trailing blank lines around a figure are an artifact of the marker
    -- line sitting on its own line, not something the cell printed.
    local block = table.concat(pendingLines, "\n"):gsub("^%s+", ""):gsub("%s+$", "")
    pendingLines = {}
    if block ~= "" then
      table.insert(segments, { kind = "text", value = block })
    end
  end

  for line in (text .. "\n"):gmatch("(.-)\n") do
    local ref = line:match("^<<<QPYAUTOEXEC_FIG:(.-)>>>$")
    if ref then
      flushText()
      table.insert(segments, { kind = "image", value = ref })
    else
      table.insert(pendingLines, line)
    end
  end
  flushText()

  return segments
end

-- Strip one layer of surrounding quotes from a raw `#|` option value
-- (`#| fig-cap: "..."` keeps its quotes through extractCodeBlockOptions).
local function stripOptionQuotes(value)
  local text = tostring(value)
  return text:match('^"(.*)"$') or text:match("^'(.*)'$") or text
end

-- Parse a caption written as Markdown (`#| fig-cap:` routinely contains
-- inline math and emphasis) into inlines. Falls back to plain text if it
-- somehow does not parse.
local function captionInlines(text)
  local ok, parsed = pcall(pandoc.read, text, "markdown")
  if ok and parsed.blocks and #parsed.blocks > 0 and parsed.blocks[1].content then
    return parsed.blocks[1].content
  end
  return { pandoc.Str(text) }
end

-- One captured figure as a block. A caption turns it into a real Figure,
-- so the document shows it captioned and numbered like any other figure
-- instead of as a bare, floating image.
--
-- The identifier from `#| label:` is set as well, but it does NOT make
-- `@fig-...` resolve: Quarto builds its cross-reference index while
-- normalizing the freshly parsed document, which happens before any
-- extension filter runs, so a figure this filter creates is never in that
-- index and the reference stays `?@fig-...`. Setting it anyway costs
-- nothing and keeps the anchor in the output.
local function autoexecImageBlock(ref, identifier, capText)
  local image = pandoc.Image({}, ref)
  if capText == nil or capText == "" then
    if identifier == nil or identifier == "" then
      return pandoc.Para({ image })
    end
    return pandoc.Para({ pandoc.Image({}, ref, "", pandoc.Attr(identifier, {}, {})) })
  end
  return pandoc.Figure(
    { pandoc.Plain({ image }) },
    { long = { pandoc.Plain(captionInlines(capText)) } },
    pandoc.Attr(identifier or "", {}, {})
  )
end

-- Run every opted-in cell's cleaned source in ONE Python subprocess, in
-- document order, sharing one namespace -- mirroring how the interactive
-- Pyodide runtime in the browser keeps state across cells. Returns a list
-- of per-cell segment lists (see splitAutoexecOutput()), or nil if no
-- interpreter could be found.
local function runAutoexecCellsForReal(cellSources)
  if #cellSources == 0 then
    return {}
  end

  local tmpFiles = {}
  local driverLines = { autoexecDriverPrelude() }
  for i, src in ipairs(cellSources) do
    local path = makeAutoexecTmpPath(".py")
    local f = io.open(path, "w")
    if not f then
      io.stderr:write("qpyodide.lua: could not write temp file '" .. path .. "' for autoexec.\n")
      return nil
    end
    table.insert(tmpFiles, path)
    f:write(src)
    f:close()
    local escapedPath = path:gsub("\\", "\\\\")
    table.insert(driverLines, string.format('_run(%d, "%s", "<cell %d>")', i, escapedPath, i))
  end

  local driverPath = makeAutoexecTmpPath("_driver.py")
  local df = io.open(driverPath, "w")
  if not df then
    io.stderr:write("qpyodide.lua: could not write temp driver file '" .. driverPath .. "' for autoexec.\n")
    return nil
  end
  table.insert(tmpFiles, driverPath)
  df:write(table.concat(driverLines, "\n"))
  df:close()

  -- Multiple Python installs on the same machine are common (venvs, conda
  -- envs, Windows Store stubs, ...), and merely existing on PATH says
  -- nothing about which one actually has the packages the cells import
  -- (e.g. a venv with numpy installed shadows only "python.exe" on
  -- Windows, not "python3.exe", so an existence-only check can silently
  -- pick a different, unrelated interpreter). Prefer whichever candidate
  -- can resolve every import the opted-in cells need; only fall back to
  -- "first one that merely exists" if none of them fully qualify, so cells
  -- still run and surface a real traceback naming the actual missing
  -- module instead of doing nothing.
  local candidates = { "python3", "python" }
  local requiredModules = extractImportedModules(cellSources)

  local chosenCmd = nil
  for _, cmd in ipairs(candidates) do
    if candidateSatisfiesImports(cmd, requiredModules) then
      chosenCmd = cmd
      break
    end
  end
  if chosenCmd == nil then
    for _, cmd in ipairs(candidates) do
      if candidateSatisfiesImports(cmd, {}) then
        chosenCmd = cmd
        break
      end
    end
  end

  local combinedOutput = nil
  local driverFailed = false
  if chosenCmd ~= nil then
    local ok, result = pcall(pandoc.pipe, chosenCmd, { driverPath }, "")
    if ok then
      combinedOutput = result
    else
      driverFailed = true
    end
  end

  for _, path in ipairs(tmpFiles) do
    os.remove(path)
  end

  if combinedOutput == nil then
    -- Two very different causes, and saying the wrong one costs hours:
    -- either no interpreter exists at all, or one was found and its run
    -- aborted (a cell killed the process, e.g. os._exit(), or the
    -- interpreter itself crashed).
    if driverFailed then
      io.stderr:write(
        "qpyodide.lua: autoexec ran '" .. tostring(chosenCmd) .. "' but it exited abnormally -- " ..
        "one of the opted-in {pyodide-python} cells most likely terminated the interpreter. " ..
        "No cell gets executed output this render; they fall back to plain highlighted source " ..
        "in non-interactive formats, and to the interactive editor in HTML.\n"
      )
    else
      io.stderr:write(
        "qpyodide.lua: no Python interpreter found for autoexec (tried python3, python) -- " ..
        "opted-in {pyodide-python} cells fall back to plain highlighted source in " ..
        "non-interactive formats, and to the interactive editor in HTML.\n"
      )
    end
    return nil
  end

  -- Python's print() on Windows writes CRLF (text-mode stdout); normalize
  -- to LF so the marker search below matches regardless of platform.
  combinedOutput = combinedOutput:gsub("\r\n", "\n")

  local outputs = {}
  local rest = combinedOutput
  local truncatedReported = false
  for i = 1, #cellSources do
    local marker = "<<<QPYAUTOEXEC_END_" .. i .. ">>>\n"
    local startPos, endPos = rest:find(marker, 1, true)
    local rawText
    if startPos then
      rawText = rest:sub(1, startPos - 1)
      rest = rest:sub(endPos + 1)
    else
      -- The driver never reported this cell as finished, so it stopped
      -- somewhere inside it. Everything after it has no output either.
      -- Without this warning that looks exactly like "the cell printed
      -- nothing" -- silently, in the rendered document and in the log.
      if not truncatedReported then
        truncatedReported = true
        io.stderr:write(
          "qpyodide.lua: autoexec output stops inside cell " .. i .. " of " .. #cellSources ..
          " -- the Python process ended early, so that cell and every one after it " ..
          "have no executed output in this render.\n"
        )
      end
      rawText = rest
      rest = ""
    end
    outputs[i] = splitAutoexecOutput(rawText)
  end

  return outputs
end

-- Pandoc-level pass that runs before enablePyodideCodeCell ever sees a
-- cell: collect every opted-in {pyodide-python} cell's cleaned source, in
-- document order, and run them all together, once -- so state shared
-- between cells (e.g. a variable from an earlier cell) works the same way
-- it does in the interactive, browser-side Pyodide runtime.
local function collectAndRunAutoexecCells(doc)
  if resolveAutoexecOptionKeyForCurrentFormat() == nil then
    return doc
  end

  local cellSources = {}
  doc:walk({
    CodeBlock = function(el)
      if isPyodideCell(el) then
        local code, cellOptions = extractCodeBlockOptions(el)
        if resolveEvalEnabled(cellOptions["eval"]) and cellWantsAutoexecHere(cellOptions) then
          table.insert(cellSources, code)
        end
      end
      return el
    end
  })

  autoexecResults = runAutoexecCellsForReal(cellSources)
  autoexecIndex = 0

  return doc
end

----
--- Real `{python}` cells opted in via a `# pyodide: ...` marker comment,
--- run for real by Quarto's own engine instead of `*-autoexec` -- the only
--- way to get a genuine, cross-referenceable Quarto figure out of a cell
--- that also becomes interactive in HTML. See handleMarkedCellDiv() below
--- for the (much more common) case where the engine ran and wrapped the
--- cell in a `.cell` Div; this part only handles what is left once that
--- pass is done -- i.e. a marker that survived because no engine ever ran
--- (`execute: enabled: false`), so the cell reaches here as a bare
--- CodeBlock with no `.cell` wrapper at all.

-- A marker line looks like `# pyodide: autorun, read-only=false` -- a plain
-- `#` comment, not `#|`: it is the only per-cell channel that survives a
-- real `{python}` cell's trip through Quarto's engine (see README/handoff
-- for why `#|` itself does not). Returns the code with that one line
-- removed, plus the parsed options table -- or `nil, nil` if the block
-- carries no marker at all.
local function extractPyodideMarker(code)
  local options = nil
  local keptLines = {}

  for line in (code .. "\n"):gmatch("(.-)\n") do
    local body = line:match("^%s*#%s*[Pp][Yy][Oo][Dd][Ii][Dd][Ee]%s*:%s*(.-)%s*$")
    if body and options == nil then
      options = {}
      for entry in body:gmatch("[^,]+") do
        local key, value = entry:match("^%s*([%w%-_]+)%s*=%s*(.-)%s*$")
        if key == nil then
          key = entry:match("^%s*([%w%-_]+)%s*$")
          value = "true"
        end
        if key then
          options[key] = value
        end
      end
    else
      table.insert(keptLines, line)
    end
  end

  if options == nil then
    return nil, nil
  end
  return table.concat(keptLines, "\n"):gsub("^%s*\n", ""):gsub("%s+$", ""), options
end

-- Reserve a spot for one interactive cell without numbering it yet, and
-- hand back a placeholder to insert in its place. Numbering (and the
-- qPyodideCapturedCodeBlocks push real cells share with the JS runtime)
-- has to wait for resolvePendingCells() below: a marked cell's own
-- position in qPyodideCounter order is decided by TWO separate, sequential
-- filter passes (handleMarkedCellDiv() for an engine-ran cell,
-- enablePyodideCodeCell() for everything else -- see the filter list at
-- the end of this file), which only ever see the whole document in their
-- own pass's document order, not interleaved with the other pass's cells.
-- Numbering here directly would put every marked cell before every
-- `{pyodide-python}` cell regardless of which actually comes first on the
-- page -- harmless if the two never share state, but a real, silent
-- NameError risk (wrong execution order in the browser's shared
-- namespace) the moment a page mixes both and one depends on the other's
-- variables. Deferring the count to a single later Span pass (Span is an
-- Inline, so pandoc visits every one of these placeholders, regardless of
-- which pass created it, in one true top-to-bottom sweep) fixes that.
local function reservePendingCell(cellCode, cellOptions)
  local idx = #pendingPyodideCells + 1
  pendingPyodideCells[idx] = { code = cellCode, options = cellOptions }
  return pandoc.Span({}, pandoc.Attr("", { "qpyodide-pending-cell" }, { ["data-qpyodide-pending"] = tostring(idx) }))
end

-- Give the final, resolved RawInline insertion point for one already-
-- reserved cell, in true document order -- see resolvePendingCells() below,
-- which is the only caller.
local storeHashCounts = {}
-- Resolve presentation options outside the saved-code identity.
local function cellFilePolicy(options)
  local mode = fileMode
  local key = options.files ~= nil and "files" or "csv-files"
  local value = options[key]
  options.files, options["csv-files"] = nil, nil
  if value ~= nil then
    if value == "false" or value == "0" then return nil end
    if value ~= "true" and value ~= "1" then
      quarto.log.warning("pyodide-interaktiv: #| " .. key .. " expects true or false")
      return nil
    end
    mode = key
  end
  if mode == "files" then return filePolicy end
  if mode == "csv-files" then
    for _, ext in ipairs(filePolicy.extensions or {"csv"}) do
      if ext == "csv" then return {extensions = {"csv"}, maxMiB = filePolicy.maxMiB, totalMiB = filePolicy.totalMiB, persist = filePolicy.persist} end
    end
  end
end

local function finalizePendingCell(entry)
  missingPyodideCell = false
  qPyodideCounter = qPyodideCounter + 1
  local files = cellFilePolicy(entry.options)
  local epoch = storageEpoch()
  local source = pandoc.utils.sha1(entry.code .. "\n" .. quarto.json.encode(entry.options) .. "\n" .. epoch):sub(1, 16)
  local id = tostring(entry.options["label"] or ""):match("^%s*(.-)%s*$")
  if id == "" then
    storeHashCounts[source] = (storeHashCounts[source] or 0) + 1
    id = "cell:" .. source .. (storeHashCounts[source] > 1 and (":" .. storeHashCounts[source]) or "")
  end
  -- Epochs must not offer a previous exam group's answer as changed-source data.
  if epoch ~= "" then id = id .. ":epoch:" .. pandoc.utils.sha1(epoch):sub(1, 16) end
  local save = entry.options["save"]
  if isVariableEmpty(save) then save = entry.options["local-storage"] end
  if isVariableEmpty(save) then
    save = nil
    if ctm.settings.get("pyodide", "save") == nil and ctm.settings.get("pyodide", "local-storage") ~= nil then
      save = ctm.settings.bool("pyodide", "local-storage", {loose = true, digits = true, default = true})
    end
  end
  local interactive = entry.options.context ~= "setup" and entry.options.context ~= "output"
  if entry.options.context ~= "setup" then
    -- Keep the runtime/worker ahead of the locale dependencies registered by
    -- the shared store. Full document setup still waits for stitchDocument().
    ctm.runtime.page()
    local primarySave = save
    if not interactive or entry.options["read-only"] == "true" then primarySave = false end
    local record = ctm.ui.exercise({component = "pyodide-interaktiv", id = id, source = source, save = primarySave})
    entry.options["ctm-store-id"] = id
    entry.options["ctm-store-source"] = source
    entry.options["ctm-store-save"] = record.save
    if interactive then
      if files and examOutput ~= "true" then
        entry.options.files = files
        needsFilePanel = true
      end
      local extraSource = pandoc.utils.sha1(source .. ":extra"):sub(1, 16)
      local extra = ctm.ui.exercise({component = "pyodide-interaktiv", id = "extra:" .. id, source = extraSource, save = save})
      entry.options["ctm-extra-source"] = extraSource
      entry.options["ctm-extra-save"] = extra.save
    end
  end
  table.insert(qPyodideCapturedCodeBlocks, {
    id = qPyodideCounter,
    code = entry.code,
    options = entry.options
  })
  -- preload-packages: auto: the cell's imports go into the page's list of
  -- Pyodide packages (ctm.python), which the page worker loads while the page
  -- starts. Every kind of cell: interactive, startup, hidden. The Run buttons
  -- wait for these (the group), not for the packages of other components.
  -- true and false keep their meaning: true loads its fixed set, false nothing,
  -- and neither reads the list.
  if preloadPackages == '"auto"' then
    ctm.python.add({source = entry.code, origin = "pyodide-interaktiv:" .. id, group = "pyodide-interaktiv"})
  end
  return pandoc.RawInline("html", qPyodideJSCellInsertionCode(qPyodideCounter))
end

-- Runs as its own pass, after both handleMarkedCellDiv() and
-- enablePyodideCodeCell() have replaced every interactive cell (marked or
-- `{pyodide-python}`) with a pending placeholder: assigns the real,
-- reading-order-correct qPyodideCounter id to each one it finds, in the
-- order this single pass encounters them.
local function resolvePendingCells(span)
  if not span.classes:includes("qpyodide-pending-cell") then
    return nil
  end
  local idx = tonumber(span.attributes["data-qpyodide-pending"])
  return finalizePendingCell(pendingPyodideCells[idx])
end

-- Register one marked cell as an interactive Pyodide cell and hand back a
-- placeholder for its insertion point -- see reservePendingCell() above.
local function buildInteractiveCell(cellCode, markerOptions)
  local cellOptions = withoutAiOnly(mergeCellOptions(markerOptions))
  cellOptions["code-fold"] = resolveFoldState(cellOptions["code-fold"])
  collectAuthorCell(cellCode, cellOptions)
  return reservePendingCell(cellCode, cellOptions)
end

-- The interactive cells need the page's scripts, which only HTML output
-- carries (HTML dependencies are HTML-only). Markdown outputs (gfm,
-- commonmark, ...) take the non-HTML path: their cells are always shown as
-- highlighted Python source, as `pdf-fallback` shows them, and the first
-- Pandoc pass warns once.
local function interactiveFormat()
  return quarto.doc.is_format("html")
end

-- Handle a marked `{python}` CodeBlock that reaches the CodeBlock filter
-- still carrying its marker -- meaning no wrapping `.cell` Div consumed it
-- first (handleMarkedCellDiv() runs as its own pass before this one), so
-- Quarto's engine never actually ran this cell and there is no real,
-- executed output to preserve either way. Returns nil for anything that
-- isn't a marked `{python}` cell, so the caller can fall through to its own
-- handling.
local function enableMarkedPythonCodeCell(el)
  if not el.attr.classes:includes("python") then
    return nil
  end

  local cellCode, markerOptions = extractPyodideMarker(el.text)
  if markerOptions == nil then
    return nil
  end

  if not interactiveFormat() then
    return pandoc.CodeBlock(cellCode, el.attr)
  end

  addFeedbackFields(el, markerOptions)
  return buildInteractiveCell(cellCode, markerOptions)
end

-- The `#|` options a cell reads: the defaults above (Quarto's own names among them), the
-- `<format>-autoexec` keys, and `canvas` and `snap`, which qpyodide-canvas-plots.js reads.
local KNOWN_CELL_OPTIONS = {canvas = true, snap = true, files = true, ["csv-files"] = true}
for key, _ in pairs(qPyodideDefaultCellOptions) do KNOWN_CELL_OPTIONS[key] = true end
for _, format in ipairs(autoexecFormats) do KNOWN_CELL_OPTIONS[format .. "-autoexec"] = true end

-- Only the dot form can carry an id or options on its fence line, and the cell reads
-- neither: its label and every option come from the `#|` lines. Warn about the id and
-- about attributes named like a cell option. (Other attributes are not checked: the CTM
-- filters add their own to every cell. `feedback-policy` is not checked either: the
-- feedback library also reads it from the fence line.)
local function warnAboutFenceLine(el, cellOptions)
  local function quoted(value)
    return '"' .. tostring(value):gsub('\\', '\\\\'):gsub('"', '\\"') .. '"'
  end
  local id = el.attr.identifier
  if id ~= "" then
    local label = cellOptions.label or ""
    if label == id then
      quarto.log.warning("pyodide-interaktiv: the id #" .. id .. " on a cell's fence line repeats its label: "
        .. "remove the id from the fence line.")
    elseif label ~= "" then
      quarto.log.warning("pyodide-interaktiv: the id #" .. id .. " on a cell's fence line is not its label. "
        .. "The cell's label is `" .. label .. "`: remove the id from the fence line.")
    else
      quarto.log.warning("pyodide-interaktiv: the id #" .. id .. " on a cell's fence line is not its label. "
        .. "Write `#| label: " .. id .. "` as the first line of the cell instead.")
    end
  end
  local names = {}
  for key, _ in pairs(el.attr.attributes) do
    if key ~= "feedback-policy" and KNOWN_CELL_OPTIONS[key] then table.insert(names, key) end
  end
  table.sort(names)
  for _, key in ipairs(names) do
    quarto.log.warning("pyodide-interaktiv: the option " .. key .. "=" .. quoted(el.attr.attributes[key])
      .. " on a cell's fence line is not read. Write `#| " .. key .. ": ...` at the top of the cell instead.")
  end
end

-- The known option closest to a name, when it is at most two edits away and at most half
-- the name's length (the rule of math-exercise's option-names.lua). Options are lower case,
-- so `#| AUTORUN` is not read either; the name is compared in lower case, so that its
-- warning suggests `autorun`.
local function editDistance(a, b)
  local previous = {}
  for j = 0, #b do previous[j] = j end
  for i = 1, #a do
    local row = {[0] = i}
    for j = 1, #b do
      local cost = a:sub(i, i) == b:sub(j, j) and 0 or 1
      row[j] = math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost)
    end
    previous = row
  end
  return previous[#b]
end
local function closestOption(name)
  local best, bestDistance
  local lower = name:lower()
  for key in pairs(KNOWN_CELL_OPTIONS) do
    local d = editDistance(lower, key)
    if not bestDistance or d < bestDistance or (d == bestDistance and key < best) then best, bestDistance = key, d end
  end
  if best and bestDistance <= 2 and bestDistance * 2 <= #name then return best end
  return nil
end

-- A `#|` option that the cell does not read is a misspelling or an option that does not
-- exist, and the cell is built without it: `#| autorn: true` never runs the cell. Warn about
-- each, once per cell; `ctm-assessment: strict: true` turns the warning into a stop.
local function warnAboutUnknownOptions(writtenKeys, cellOptions, cellCode)
  local name = tostring(cellOptions.label or ""):match("^%s*(.-)%s*$")
  if name == "" then
    local first = (cellCode or ""):match("^%s*([^\r\n]*)") or ""
    first = first:match("^(.-)%s*$")
    if (utf8.len(first) or 0) > 40 then first = first:sub(1, utf8.offset(first, 41) - 1) .. "..." end
    name = first ~= "" and ("the cell that starts `" .. first .. "`") or "a cell without a label"
  end
  local warned = {}
  for _, key in ipairs(writtenKeys or {}) do
    if not KNOWN_CELL_OPTIONS[key] and not warned[key] then
      warned[key] = true
      -- `#| autorun : true` gives the key "autorun " with a space that the message
      -- would not show: say so, and write the line as it should be.
      local trimmed = key:match("^(.-)%s*$")
      local suggestion = KNOWN_CELL_OPTIONS[trimmed] and trimmed or closestOption(trimmed)
      if trimmed ~= key and suggestion then
        quarto.log.warning("pyodide-interaktiv: " .. name .. ": `#| " .. key .. ":` has a space before the colon"
          .. " and is ignored: write `#| " .. suggestion .. ":`.")
      elseif trimmed ~= key then
        quarto.log.warning("pyodide-interaktiv: " .. name .. ": `#| " .. key .. ":` is not a cell option"
          .. " and is ignored.")
      else
        quarto.log.warning("pyodide-interaktiv: " .. name .. ": `#| " .. key .. "` is not a cell option"
          .. (suggestion and (" (did you mean `" .. suggestion .. "`?)") or "") .. " and is ignored.")
      end
    end
  end
end

-- Transform a {pyodide-python} code block into its real, executed output
-- (`*-autoexec`), a Pyodide interactive editor, or plain highlighted source
-- (`pdf-fallback`) -- depending on the current format and the cell's options.
local function enablePyodideCodeCell(el)

  local markedResult = enableMarkedPythonCodeCell(el)
  if markedResult ~= nil then
    return markedResult
  end

  -- Not a Pyodide cell: leave untouched regardless of output format.
  if not isPyodideCell(el) then
    return el
  end

  local cellCode, cellOptions, writtenKeys = extractCodeBlockOptions(el)
  warnAboutFenceLine(el, cellOptions)
  warnAboutUnknownOptions(writtenKeys, cellOptions, cellCode)

  -- `eval: false` (cell-level `#|` override, cascading through Quarto's own
  -- document/project default the same way `code-fold` does): a real
  -- `{python}` cell with `eval: false` never executes and only shows its
  -- source -- often on purpose, for a syntax snippet that references
  -- variables that don't actually exist (e.g. `A[i,:]` to illustrate
  -- indexing). `{pyodide-python}` has no such restraint by default: the
  -- interactive editor lets a reader click "Run" regardless, and
  -- `*-autoexec` actually executes the cell for real at render time --
  -- both would otherwise ignore `eval` entirely and, for a snippet like
  -- that, surface a real NameError. Honor it the same way in every format,
  -- ahead of autoexec and the interactive editor alike: render as plain,
  -- highlighted-but-never-executed Python source, identical to the
  -- `pdf-fallback` block below.
  if not resolveEvalEnabled(cellOptions["eval"]) then
    return pandoc.CodeBlock(cellCode, pandoc.Attr(el.attr.identifier, {"python"}, {}))
  end

  collectAuthorCell(cellCode, cellOptions)

  local echoEnabled = resolveEchoEnabled(cellOptions["echo"])
  local includeEnabled = resolveIncludeEnabled(cellOptions["include"])

  -- Map `echo`/`include` onto this extension's own interactive/output/setup
  -- cell kinds (see qpyodide-cell-classes.js) for the interactive HTML/
  -- path below, the same way real Quarto's `echo`/`include`
  -- decide what a real, executed cell shows: `include: false` -> "setup"
  -- (runs invisibly at startup, output discarded -- nothing shown at all),
  -- `echo: false` -> "output" (runs automatically at startup, shows only
  -- the output, never the source). An author's own explicit `#| context:`
  -- always wins over both.
  if not isVariablePopulated(cellOptions["context"]) then
    if not includeEnabled then
      cellOptions["context"] = "setup"
    elseif not echoEnabled then
      cellOptions["context"] = "output"
    end
  end

  -- Real, executed output takes priority over both the interactive HTML
  -- editor and the PDF/docx `pdf-fallback` static-highlight path below.
  -- collectAndRunAutoexecCells() already ran every opted-in cell (this one
  -- included) before this function ever sees them, in the same document
  -- order used here, so autoexecIndex lines up with autoexecResults.
  if cellWantsAutoexecHere(cellOptions) then
    autoexecIndex = autoexecIndex + 1

    if autoexecResults ~= nil then
      -- `include: false`: the code still ran for real (it's still in
      -- collectAndRunAutoexecCells()'s cellSources, sharing state with
      -- every other cell exactly like a real `include: false` chunk would),
      -- but neither its source nor its output ever appear in the document.
      if not includeEnabled then
        return {}
      end

      local segments = autoexecResults[autoexecIndex] or {}
      local blocks = {}
      if echoEnabled then
        table.insert(blocks, pandoc.CodeBlock(cellCode, pandoc.Attr(el.attr.identifier, { "python" }, {})))
      end

      -- `#| label:` / `#| fig-cap:` are carried onto the cell's figure the
      -- same way a real Quarto `{python}` cell carries them (see
      -- autoexecImageBlock() for what the label can and cannot do here).
      -- A cell has one label, so only the first figure can claim it; any
      -- further figure from the same cell stays plain.
      local figureLabel = stripOptionQuotes(cellOptions["label"] or "")
      local figureCaption = stripOptionQuotes(cellOptions["fig-cap"] or "")
      local labelUsed = false

      for _, segment in ipairs(segments) do
        if segment.kind == "image" then
          if labelUsed then
            table.insert(blocks, autoexecImageBlock(segment.value, "", ""))
          else
            labelUsed = true
            table.insert(blocks, autoexecImageBlock(segment.value, figureLabel, figureCaption))
          end
        else
          table.insert(blocks, pandoc.CodeBlock(segment.value,
            pandoc.Attr("", { "cell-output", "cell-output-stdout" }, {})))
        end
      end

      return pandoc.Div(blocks, pandoc.Attr("", { "cell" }, {}))
    end

    -- No Python interpreter was found on this machine (see
    -- runAutoexecCellsForReal(), which already reported it on stderr).
    -- Degrade to plain, highlighted-but-never-executed Python source
    -- rather than falling through: a cell that opted into `*-autoexec`
    -- has said what it wants, and that intent must not depend on whether
    -- `pdf-fallback` also happens to be switched on. Without this, the
    -- same cell would render as a raw, unstyled `{pyodide-python}` block
    -- with its `#|` comment lines still visible.
    --
    -- Interactive formats keep their normal handling: there the Pyodide
    -- editor below is the better degraded state, not static source.
    if not interactiveFormat() then
      -- Nothing ran, so there is no output left to show once the source
      -- is hidden -- `echo: false` ends up the same as `include: false`.
      if not includeEnabled or not echoEnabled then
        return {}
      end
      return pandoc.CodeBlock(cellCode, pandoc.Attr(el.attr.identifier, { "python" }, {}))
    end
  end

  -- Non-interactive output formats (PDF, docx, ...): the client-side
  -- Pyodide/WASM runtime never runs here, and Quarto's own execution
  -- engines already skipped this block during the compute phase (that's
  -- the whole point of the non-standard "pyodide-python" language tag) --
  -- so there is no computed output to show. Opt-in via
  -- `pyodide: pdf-fallback: true` (document-wide) or `#| pdf-fallback:
  -- true` (per cell, overrides the document default) to present the
  -- source as normal, properly highlighted Python instead of the raw,
  -- unstyled `{pyodide-python}` block; the `#|` cell-option comments that
  -- a real Python engine would otherwise have hidden are stripped either
  -- way. Off by default: the block passes through unchanged. Markdown
  -- outputs always show the source (see interactiveFormat()).
  if not interactiveFormat() then
    local fallback = pdfFallback
    if isVariablePopulated(cellOptions["pdf-fallback"]) then
      fallback = cellOptions["pdf-fallback"]
    end

    if isPdfFallbackEnabled(fallback) or quarto.doc.is_format("markdown") then
      -- This path never actually executes the cell (no autoexec here), so
      -- there is no separate output to fall back to once the source is
      -- hidden -- `echo: false` therefore has nothing left to show either,
      -- same end result as `include: false`.
      if not includeEnabled or not echoEnabled then
        return {}
      end
      return pandoc.CodeBlock(cellCode, pandoc.Attr(el.attr.identifier, {"python"}, {}))
    end

    return el
  end

  -- Resolve the initial fold state against Quarto's own `code-fold`
  -- (document/project/profile), with the cell's own `#| code-fold:` taking
  -- precedence. Overwrites the raw option with the resolved "hide"/"show".
  cellOptions["code-fold"] = resolveFoldState(cellOptions["code-fold"])

  -- Reserve a spot rather than numbering immediately -- see
  -- reservePendingCell()'s own comment for why: this pass runs separately
  -- from handleMarkedCellDiv()'s, so numbering here would put every
  -- `{pyodide-python}` cell after every marked cell regardless of which
  -- actually comes first on the page.
  return reservePendingCell(cellCode, cellOptions)
end

-- The far more common case: Quarto's engine actually ran the marked cell,
-- so it reaches this filter already wrapped as
--   Div .cell
--     CodeBlock python cell-code      <- source, marker line still in it
--     Div .cell-output-display
--       FloatRefTarget                <- real figure + caption
-- with real output, a real caption and a real crossref anchor already
-- built in -- none of which `*-autoexec` can ever produce (Quarto builds
-- its crossref index before any extension filter runs, see README). Runs
-- as its own pass, before the CodeBlock pass above, so that a marked
-- CodeBlock found here is always removed/replaced before
-- enableMarkedPythonCodeCell() ever gets a chance to see it -- that
-- ordering is what tells the two cases apart, since a bare marked
-- CodeBlock with no `.cell` wrapper (`execute: enabled: false`) never runs
-- through here at all.
local function handleMarkedCellDiv(el)
  if not (el.attr and el.attr.classes:includes("cell")) then
    return nil
  end

  local markerOptions, cellCode, codeIndex
  for i, blk in ipairs(el.content) do
    if blk.t == "CodeBlock" and blk.attr.classes:includes("python") then
      local code, opts = extractPyodideMarker(blk.text)
      if opts ~= nil then
        markerOptions, cellCode, codeIndex = opts, code, i
        break
      end
    end
  end
  if markerOptions == nil then
    return nil
  end

  -- Non-interactive formats (PDF, docx, ...): the engine already produced
  -- the real output, crossrefs and all -- only the marker line itself has
  -- to disappear from the displayed source.
  if not interactiveFormat() then
    el.content[codeIndex] = pandoc.CodeBlock(cellCode, el.content[codeIndex].attr)
    return el
  end

  -- Quarto moves an authored label onto a single display output and gives
  -- its wrapper the generated ID cell-<label>. Recover that output ID;
  -- do not strip cell- from genuine authored wrapper labels.
  if not markerOptions.label or markerOptions.label == "" then
    local candidate = (el.identifier or ""):match("^cell%-(.+)$")
    if candidate then
      local function recover(output)
        if output.identifier == candidate or (output.attributes and output.attributes["data-ctm-feedback-output-id"] == candidate) then markerOptions.label = candidate end
      end
      el:walk({Div=recover, Figure=recover, Image=recover, Span=recover})
    end
  end
  addFeedbackFields(el, markerOptions, el.content[codeIndex])
  local insertion = buildInteractiveCell(cellCode, markerOptions)

  -- Keep Quarto's own figure float (and with it the caption and the
  -- crossref anchor another chapter's `@fig-...` resolves to) but swap the
  -- static image for the live interactive cell, and drop the
  -- now-duplicated source and stdout that the engine also produced.
  table.remove(el.content, codeIndex)

  local placed = false
  local rebuilt = el:walk({
    Div = function(d)
      if d.attr.classes:includes("cell-output-stdout") then
        return {}
      end
      return d
    end,
    Plain = function(pl)
      if not placed and #pl.content == 1 and pl.content[1].t == "Image" then
        placed = true
        return pandoc.Plain({ insertion })
      end
      return pl
    end
  })

  if not placed then
    table.insert(rebuilt.content, pandoc.Plain({ insertion }))
  end
  return rebuilt
end

local function stitchDocument(doc)

  -- Do not attach Pyodide as the page lacks any active Pyodide cells
  if missingPyodideCell then
    return doc
  end

  -- Release injections into the HTML document after each cell
  -- is visited and we have collected all the content.
  ensurePyodideSetup()

  return doc
end

local needFeedback = false

-- What on the page concerns this extension: `{pyodide-python}` cells,
-- `# pyodide:` marker cells and AI feedback activities.
local function pageUses(doc)
  local found, cells = false, false
  doc.blocks:walk({
    CodeBlock = function(block)
      if isPyodideCell(block) or (block.classes:includes("python") and select(2, extractPyodideMarker(block.text)) ~= nil) then found = true; cells = true end
    end,
    Div = function(div) if div.classes:includes("ai-feedback") then found = true end end,
  })
  return found, cells
end

local pageMeta = nil
return {
  -- Diagnose a stale shared library before Meta/settings can obscure the cause.
  { Pandoc = function(doc)
      if quarto.doc.is_format("html") and pageUses(doc) then requireAssets() end
      return doc
    end },
  -- The Meta pass only records the page's metadata (N7): the settings are
  -- read in the first Pandoc pass, and only on pages this extension serves.
  { Meta = function(meta)
      pageMeta = meta
      ctm.settings.load(meta)
      return meta
    end },
  -- Feedback is on unless `pyodide: feedback: false`; AI feedback is part of
  -- ctm-libs. A page that uses JSXGraph without the extension stops with the
  -- install command. Decided before callouts are marked, so hidden callouts
  -- never reach a feedback context. HTML pages without cells, marker cells
  -- or activities read no settings and load nothing (E14).
  { Pandoc = function(doc)
      if not quarto.doc.is_format("html") then
        initializeIndexURL()
        setPyodideOptionsFromMeta(pageMeta or doc.meta)
        if quarto.doc.is_format("markdown") and select(2, pageUses(doc)) then
          quarto.log.warning("pyodide-interaktiv: Markdown output shows this page's Pyodide cells as Python source; "
            .. "they run only in HTML output.")
        end
        return doc
      end
      ctm.deps.requireUsed(doc, "pyodide-interaktiv")
      local uses, cells = pageUses(doc)
      if not uses then return doc end
      pageHasCells = cells
      initializeIndexURL()
      setPyodideOptionsFromSettings(pageMeta or doc.meta)
      needFeedback = feedbackWanted or ctm.deps.uses(doc)["ai-feedback"] == true
      return doc
    end },
  { Callout = function(c)
      if needFeedback and quarto.doc.is_format("html") then
        feedback = feedback or ctm.feedback
        return feedback.markCallout(c)
      end
      return c
    end },
  { Pandoc = function(doc)
      if needFeedback and quarto.doc.is_format("html") then
        feedback = feedback or ctm.feedback
        return feedback.prepare(doc)
      end
      return doc
    end },
  {
    Pandoc = collectAndRunAutoexecCells
  },
  { FloatRefTarget = function(target, scaffold)
      if target.identifier and target.identifier ~= "" then
        scaffold.attributes["data-ctm-feedback-output-id"] = target.identifier
        return scaffold
      end
    end },
  {
    -- Runs as its own pass, strictly before the CodeBlock pass below: see
    -- handleMarkedCellDiv()'s own comment for why the ordering (not just
    -- the presence) of these two passes is what tells apart a marked cell
    -- the engine actually ran from one it never did.
    Div = handleMarkedCellDiv
  },
  {
    CodeBlock = enablePyodideCodeCell
  },
  {
    -- Single pass, after both cell-producing passes above: assigns the
    -- final, reading-order-correct id to every reserved cell regardless of
    -- which pass reserved it. See reservePendingCell()'s comment.
    Span = resolvePendingCells
  },
  {
    Pandoc = function(doc)
      doc = stitchDocument(doc)
      if quarto.doc.is_format("html") then return ctm.ui.finalize(doc) end
      return doc
    end
  },
  -- The page's build message without AI feedback: inside the CTM
  -- Assessment package ctm-libs' end filter prints it after every component;
  -- on its own this extension prints it here, as its last pass.
  { Pandoc = function(doc)
      local loaded = rawget(ctm, "feedback")
      if loaded and not rawget(_G, "__ctmLibsEnd") then loaded.flush() end
      return doc
    end }
}
