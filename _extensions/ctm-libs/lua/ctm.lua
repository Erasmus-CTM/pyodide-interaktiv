-- ctm-libs: the internal library of CTM Assessment. This file returns the
-- page's instance; every filter of the page (ctm-libs.lua, the components'
-- ctm-bootstrap.lua, the standalone forwarder) gets the same one, because
-- filters share Lua globals. Modules (settings, locale, deps, runtime,
-- feedback, policy, sections, source, ui, assets, csp) load on first use: ctm.<module>.
--
-- Rules for the modules: paths only from this installation (ctm.path), never
-- quarto.utils.resolve_path or relative dependency paths (both resolve against
-- the running filter, i.e. a component); HTML only (neutral values for other
-- formats); authoring errors stop the render through ctm.fail(message).
local dir = debug.getinfo(1, "S").source:sub(2):match("^(.*)[/\\]lua[/\\][^/\\]+$")

-- Stops the render with a message for authors, without a Lua file and line
-- in front of it. (In Quarto's filters, `error` only logs; assert on a string
-- would name ctm-libs' own source line.)
local function fail(message)
  assert(false, setmetatable({}, {__tostring = function() return tostring(message) end}))
end

local function manifestVersion(folder)
  local file = io.open(pandoc.path.join({folder, "_extension.yml"}), "r")
  local found = file and file:read("*a"):match("\nversion:%s*['\"]?([%w%.%-]+)") or "unknown"
  if file then file:close() end
  return found
end

-- The identity of an installation's code: sha1 over every regular file of
-- it (relative paths and bytes, sorted by path; CRLF read as LF), in every
-- folder, without dotfiles (.DS_Store) and dot folders. Two installations of
-- one version can still differ (an edited or older
-- copy under the same version), also outside lua/ (feedback/, runtime/, ui/,
-- locales/, read-settings.ts). Computed only when two installations meet.
local function codeDigest(folder)
  local files = {}
  -- false when `relative` is no folder (list_directory fails on a file).
  local function walk(relative)
    local ok, names = pcall(pandoc.system.list_directory, relative == "" and folder or pandoc.path.join({folder, relative}))
    if not ok then return false end
    for _, name in ipairs(names) do
      if name:sub(1, 1) ~= "." then
        local path = relative == "" and name or (relative .. "/" .. name)
        if not walk(path) then
          local file = io.open(pandoc.path.join({folder, path}), "rb")
          local bytes = file and file:read("a")
          if file then file:close() end
          if bytes then files[#files + 1] = {path = path, bytes = (bytes:gsub("\r\n", "\n"))} end
        end
      end
    end
    return true
  end
  if not walk("") then return "unreadable" end
  table.sort(files, function(a, b) return a.path < b.path end)
  local parts = {}
  for _, file in ipairs(files) do parts[#parts + 1] = file.path .. "\0" .. file.bytes end
  return pandoc.utils.sha1(table.concat(parts, "\0"))
end

-- A separately added copy sits in an owner folder (`_extensions/<owner>/ctm-libs`, what
-- `quarto add Erasmus-CTM/ctm-libs` installs); the package's own is `_extensions/ctm-libs`.
local function inOwnerFolder(folder)
  return pandoc.path.filename(pandoc.path.directory(pandoc.path.directory(folder))) == "_extensions"
end

-- The `_extensions` folder of the project that an installation belongs to.
local function extensionsFolder(folder)
  local parent = pandoc.path.directory(folder)
  return inOwnerFolder(folder) and pandoc.path.directory(parent) or parent
end

local function fileExists(path)
  local file = io.open(path, "rb")
  if file then file:close() end
  return file ~= nil
end

-- What ends the stop for two installations, after "or remove the separately added ": the owner
-- folder that holds the separately added copy (`_extensions/Erasmus-CTM`), when exactly one of
-- the two is in one, and the package's migration command, when the project has it.
local function twoInstallationsHelp(first, second)
  local owned = {}
  for _, folder in ipairs({first, second}) do
    if inOwnerFolder(folder) then owned[#owned + 1] = folder end
  end
  local help = #owned == 1 and ("copies in " .. pandoc.path.directory(owned[1]) .. ".") or "copy."
  -- Both installations are in one project; an older package has no migration command to point at.
  if fileExists(pandoc.path.join({extensionsFolder(first), "ctm-assessment", "migrate-project.py"})) then
    help = help .. " `python3 _extensions/ctm-assessment/migrate-project.py` (Windows: `py`) moves all old copies aside; `--undo` brings them back."
  end
  return help
end

local cached = rawget(_G, "__ctmLibs")
if cached then
  if pandoc.path.normalize(cached.dir) ~= pandoc.path.normalize(dir) then
    local version = manifestVersion(dir)
    local differs = cached.version ~= version
    if not differs then
      cached.codeDigest = cached.codeDigest or codeDigest(cached.dir)
      differs = cached.codeDigest ~= codeDigest(dir)
    end
    if differs then
      local same = cached.version == version and ", with different files" or ""
      fail("This page combines two CTM installations: " .. cached.dir .. " (" .. cached.version .. ") and "
        .. dir .. " (" .. version .. same .. "). List only ctm-assessment in filters, or remove the separately added "
        .. twoInstallationsHelp(cached.dir, dir))
    end
  end
  return cached
end

-- api: the interface level components require (ctm-bootstrap.lua checks it,
-- against its API or the component's opts.api). The table "Interface levels"
-- in docs/api.md lists every level; its last row must be this value
-- (tests/api-level.test.cjs). 2: the Python worker
-- (CTMWorker, ctm.runtime.worker, ctm.runtime.indexURL), the pyodide settings
-- section and settings.bool's digits option, the pyodide-interaktiv catalogue.
-- 3: saved-answer registration, manifest, progress and shared copy.
-- 4: the page's Python packages (ctm.python: components add their code, the page
-- worker loads what it imports while the page starts).
-- 5: ctm.settings.declare (a component's own settings keys; the others warn),
-- AIFeedback.errorText, CTMWorker.start's signal, CTMCheckersStack.blobURL,
-- ctm.assets.origins, the math-exercise texts hintEulerE, hintMissingTimes
-- and resForbiddenCall, and the py-exercise texts msgCheckValue, msgCheckNone
-- and msgCheckShape.
-- 6: the settings section, catalogue and feedback policy of choice-exercise,
-- which counts in quizzes and progress.
local ctm = {dir = dir, version = manifestVersion(dir), api = 7}
ctm.fail = fail

-- Absolute path of a file of this installation.
function ctm.path(...)
  return pandoc.path.join({dir, ...})
end

setmetatable(ctm, {__index = function(self, name)
  if type(name) ~= "string" or not name:match("^%a+$") then return nil end
  local path = pandoc.path.join({dir, "lua", name .. ".lua"})
  local file = io.open(path, "r")
  if not file then return nil end
  file:close()
  local module = dofile(path)(self)
  rawset(self, name, module)
  return module
end})

-- The passes of the ctm-libs filter (ctm-libs.lua and the standalone forwarder):
-- settings (and the page's Content Security Policy, ctm-assessment: csp),
-- callouts, the page's interface (reveals, the switch, embeds, tab
-- links: lua/ui.lua), then AI feedback's preparation, which sees reveals as
-- the <details> scopes they become.
function ctm.filters()
  local filters = {
    {Meta = function(meta)
      ctm.settings.load(meta)
      if not quarto.doc.is_format("html:js") then ctm.settings.entry("ctm-assessment", "strict") end
      ctm.csp.use()
      return ctm.assets.prepare(meta)
    end},
    {Callout = function(c) return ctm.feedback.markCallout(c) end},
  }
  for _, pass in ipairs(ctm.ui.passes()) do filters[#filters + 1] = pass end
  filters[#filters + 1] = {Pandoc = function(doc) ctm.assets.check(doc); return ctm.feedback.prepare(doc) end}
  return filters
end

_G.__ctmLibs = ctm
return ctm
