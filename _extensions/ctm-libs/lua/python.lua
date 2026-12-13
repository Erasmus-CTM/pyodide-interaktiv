-- The Python the page's components will run, and the Pyodide packages it needs
-- (AGPL-3.0-or-later).
--
-- Every component that runs Python on a page adds its sources while it renders
-- (ctm.python.add); the page ends with ONE list, which the shared worker
-- (runtime/pyodide-worker.js, CTMWorker.page) loads in its background stage,
-- while the page starts, instead of at the first Run or Check:
--
--   ctm.python.add({source = code, origin = "py-exercise:label"})   -- Python text
--   ctm.python.add({source = code, group = "pyodide-interaktiv"})   -- and whose own code it is
--   ctm.python.add({packages = {"numpy"}})                          -- Pyodide package names
--   ctm.python.finalize(doc)    -- ctm.ui.finalize calls it: <script id="ctm-python-preload">
--
-- What counts as needed: a package of the pinned Pyodide release (the import map
-- in lua/pyodide-imports.lua, scripts/sync-pyodide-imports.py) that the text
-- imports. The standard library, js, pyodide and the learner's own modules are no
-- package of the release, so they never count; nothing is ever asked of micropip
-- or PyPI. The worker adds each package's dependencies from the lock it serves.
-- With local assets only packages of the shipped subset lock count.
--
-- The scan reads the text, not the syntax tree: a false positive costs a few
-- bytes of download, a false negative costs a package that loads where it is
-- imported (what happened before this list). It counts
--   - an import statement anywhere in the text (also in a string, so exec("import
--     scipy") counts, and in a comment): `import a.b as c, d`, `from a import b`,
--     also across a backslash continuation and with non-ASCII names;
--   - a quoted name only as the argument of importlib.import_module(...),
--     import_module(...) or __import__(...); other strings ("click", 'py') are
--     text, not modules;
--   - the words matplotlib, pylab and mpl_toolkits anywhere (%matplotlib inline);
--   - the package names a component passes (`packages`).
return function(ctm)
  local M = {}
  local data = nil
  local found, origins, groups = {}, {}, {}   -- canonical package -> true; -> {origin, ...}; group -> {package -> true}
  local MARKER = "<!--ctm-python-generated-->"

  local function release()
    if not data then data = dofile(ctm.path("lua", "pyodide-imports.lua")) end
    return data
  end

  local function canonical(name)
    return (tostring(name):gsub("[-_.]+", "-"):lower())
  end

  -- The canonical names of the packages that `text` imports (see above), into `into`.
  function M.scan(text, into)
    local imports, known = release().imports, release().packages
    local function module(root)
      local package = imports[root]
      if package then into[package] = true end
    end
    -- A backslash at the end of a line joins it with the next one.
    text = text:gsub("\\\r?\n[ \t]*", " ")
    -- An identifier: ASCII letters, digits and underscore, and any byte of a UTF-8 name.
    local FIRST, REST = "[%a_\128-\255]", "[%w_\128-\255]"

    -- import a.b as c, d      (the root of each dotted name)
    local position = 1
    while true do
      local _, after = text:find("%f[%w_]import%s+", position)
      if not after then break end
      position = after + 1
      local index = after + 1
      while true do
        local first, last, root = text:find("^(" .. FIRST .. REST .. "*)", index)
        if not first then break end
        module(root)
        index = last + 1
        local _, dotted = text:find("^[%w_%.\128-\255]*", index)
        index = dotted + 1
        local _, alias = text:find("^%s+as%s+" .. FIRST .. REST .. "*", index)
        if alias then index = alias + 1 end
        local _, comma = text:find("^%s*,%s*", index)
        if not comma then break end
        index = comma + 1
      end
    end

    -- from a.b import c
    for root in text:gmatch("%f[%w_]from%s+(" .. FIRST .. REST .. "*)") do module(root) end

    -- importlib.import_module("a.b"), import_module('a'), __import__("a"): the name in quotes
    for _, call in ipairs({"import_module", "__import__"}) do
      for _, quote in ipairs({'"', "'"}) do
        for name in text:gmatch("%f[%w_]" .. call .. "%s*%(%s*" .. quote .. "([%a_][%w_%.]*)" .. quote) do
          module(name:match("^[^%.]*"))
        end
      end
    end

    -- the matplotlib family, named anywhere
    for _, word in ipairs({"matplotlib", "pylab", "mpl_toolkits"}) do
      if text:find("%f[%w_]" .. word .. "%f[^%w_]") then module(word) end
    end
    return into
  end

  -- Adds what one source (Python text) or a list of package names needs to the page.
  -- spec: {source = string, packages = {names}, origin = string, group = string}.
  function M.add(spec)
    if not quarto.doc.is_format("html") then return end
    assert(type(spec) == "table", "ctm.python.add needs a table")
    local into = {}
    if type(spec.source) == "string" then M.scan(spec.source, into) end
    for _, name in ipairs(spec.packages or {}) do
      local package = canonical(name)
      if release().packages[package] then into[package] = true end
    end
    for package in pairs(into) do
      found[package] = true
      origins[package] = origins[package] or {}
      table.insert(origins[package], spec.origin or "unnamed source")
      if type(spec.group) == "string" then
        groups[spec.group] = groups[spec.group] or {}
        groups[spec.group][package] = true
      end
    end
  end

  -- The canonical names of the shipped subset lock (local assets), else nil.
  local function subset()
    if not ctm.settings.loaded() or ctm.assets.mode() ~= "local" then return nil end
    local version = ctm.runtime.defaultIndexURL():match("/v([^/]+)/full/$")
    local root = quarto.project.directory or pandoc.path.directory(quarto.doc.input_file)
    local file = version and io.open(pandoc.path.join({root, "_ctm-assets", "pyodide", version, "pyodide-lock.json"}), "r")
    local ok, lock = false, nil
    if file then
      ok, lock = pcall(quarto.json.decode, file:read("*a"))
      file:close()
    end
    local names = {}
    if ok and type(lock) == "table" and type(lock.packages) == "table" then
      for key, entry in pairs(lock.packages) do
        names[canonical(key)] = true
        if type(entry) == "table" and type(entry.name) == "string" then names[canonical(entry.name)] = true end
      end
    else
      quarto.log.warning("ctm-libs: the local Pyodide subset lock could not be read; the page's Python packages load when imported.")
    end
    return names
  end

  -- The page's packages, sorted, under the names the lock gives them.
  function M.packages()
    local list = {}
    -- A page that names no package never reads the assets (a page without Python needs none).
    if next(found) == nil then return list end
    local only = subset()
    for package in pairs(found) do
      if not only or only[package] then list[#list + 1] = release().packages[package] end
    end
    table.sort(list)
    return list
  end

  -- The packages of one group (see add), in the list's order and names.
  function M.group(name)
    local all, list = {}, {}
    for _, package in ipairs(M.packages()) do all[package] = true end
    for package in pairs(groups[name] or {}) do
      local label = release().packages[package]
      if all[label] then list[#list + 1] = label end
    end
    table.sort(list)
    return list
  end

  -- Where each package of the list came from (origins of the add calls), for tests and messages.
  function M.origins() return origins end

  -- The list as data for the page worker. Called by ctm.ui.finalize at the end
  -- of every component; the umbrella's end filter has the last word, standalone
  -- components replace what an earlier call wrote.
  function M.finalize(doc)
    if rawget(_G, "__ctmLibsEnd") and not rawget(_G, "__ctmLibsEndRan") then return doc end
    if not quarto.doc.is_format("html:js") then return doc end
    local blocks = pandoc.Blocks({})
    for _, block in ipairs(doc.blocks) do
      if not (block.t == "RawBlock" and block.text:find(MARKER, 1, true)) then blocks:insert(block) end
    end
    local list = M.packages()
    if #list > 0 then
      local byGroup = {}
      for name in pairs(groups) do
        local own = M.group(name)
        if #own > 0 then byGroup[name] = own end
      end
      local data = {v = 1, release = release().release, packages = list}
      if next(byGroup) then data.groups = byGroup end
      local json = quarto.json.encode(data)
        :gsub("<", "\\u003c"):gsub(">", "\\u003e"):gsub("&", "\\u0026")
      blocks:insert(pandoc.RawBlock("html", MARKER .. '<script type="application/json" id="ctm-python-preload">' .. json .. "</script>"))
    end
    doc.blocks = blocks
    return doc
  end

  return M
end
