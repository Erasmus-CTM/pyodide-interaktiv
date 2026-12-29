-- Shared saved-answer manifest and page bar. Components own their inputs.
return function(ctm)
  local M = {}
  local exercises, finalized, warned, runtimeSeen = {}, false, false, {}
  local attributeOrder = {"data-ctm-component", "data-ctm-id", "data-ctm-runtime-id", "data-ctm-save", "data-ctm-source"}
  local orderedAttributes = {__pairs = function(attributes)
    local index = 0
    return function()
      index = index + 1
      local key = attributeOrder[index]
      if key then return key, attributes[key] end
    end
  end}
  local function escape(value)
    return tostring(value or ""):gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"):gsub('"', "&quot;")
  end
  local function text(key) return ctm.locale.text("ui", key, ctm.locale.resolve("ui")) end
  local function isHTML() return quarto.doc.is_format("html:js") end
  local function dependencies()
    if not isHTML() then return end
    ctm.layout.use()
    ctm.locale.use("ui")
    ctm.deps.html({name = "ctm-ui", stylesheets = {"ui/ctm-ui.css"}})
    ctm.deps.html({name = "ctm-copy", scripts = {"ui/ctm-copy.js"}})
    ctm.deps.html({name = "ctm-store", scripts = {"ui/ctm-store.js"}})
  end
  local function saving(spec)
    local value = spec.save
    if value == nil then
      value = ctm.settings.choice(spec.component == "pyodide-interaktiv" and "pyodide" or spec.component, "save", {"answers", "none"}, {shared = true, default = "answers"})
    end
    if value == true or value == "true" or value == "answers" then return true end
    if value == false or value == "false" or value == "none" then return false end
    ctm.fail(spec.component .. ": save must be true or false on an exercise (answers or none in metadata).")
  end
  function M.exercise(spec)
    assert(type(spec) == "table" and spec.component, "ctm.ui.exercise needs a component")
    local id = spec.id and tostring(spec.id) or ""
    local source = spec.source and tostring(spec.source) or ""
    assert(source:match("^[%da-fA-F]+$") and #source == 16, "ctm.ui.exercise source must be the first 16 hex digits of the block's SHA-1")
    local save = saving(spec) and isHTML()
    local entry = {component = spec.component, grader = ctm.grader(spec.component), id = id, source = source, save = save and id ~= "", title = spec.title}
    local attrs = spec.block and spec.block.attributes or {}
    local runtime = attrs["__ctm-runtime-id"] or ("ctm-runtime-" .. tostring(#exercises + 1))
    runtimeSeen[runtime] = (runtimeSeen[runtime] or 0) + 1
    entry.runtimeId = runtime .. (runtimeSeen[runtime] > 1 and ("-" .. runtimeSeen[runtime]) or "")
    entry.order = tonumber(attrs["__ctm-order"]) or (#exercises + 1)
    entry.quiz = ctm.progress.quizFor(id, source, spec.block)
    exercises[#exercises + 1] = entry
    if id ~= "" then
      for _, other in ipairs(exercises) do
        if other ~= entry and other.id == id then other.save = false; entry.save = false end
      end
    end
    dependencies()
    return {save = entry.save, attributes = setmetatable({
      ["data-ctm-component"] = spec.component, ["data-ctm-id"] = id,
      ["data-ctm-runtime-id"] = entry.runtimeId,
      ["data-ctm-source"] = source, ["data-ctm-save"] = tostring(entry.save)
    }, orderedAttributes)}
  end
  function M.exercises() return exercises end
  local function messages()
    local out = {}
    for _, key in ipairs({"settings", "answersStorage", "savingLocal", "savedLocal", "unsavedDraft", "notSaving", "answered", "confirmClearPage", "savingNotice", "savingDisabled", "savingOffNotice", "clearFailed", "storageUnavailable", "recordTooLarge", "saveOff", "saveOn", "confirmSaveOff", "confirmClearCourse",
      "lastResult", "sourceChanged", "showSaved", "outdated", "variantChanged", "variantWithdrawn", "statusCorrect", "statusPartial",
      "statusWrong", "statusInvalid", "confirmNewVariant", "progressTitle", "exercise", "correct", "partial", "wrong",
      "unattempted", "total", "exportTitle", "copyAll", "downloadMarkdown", "downloadHTML", "downloadNotebook", "notebookSetup", "notebookSource", "notebookExercise", "exportClose"}) do
      out[key] = text(key)
    end
    out.locale = ctm.locale.resolve("ui")
    return out
  end
  -- The bar waits in a <template> next to the manifest, and ctm-store.js moves it into the settings dialog. As ordinary
  -- content it got a slide of its own at the top of a deck, and the site search and listings took its text for the page's.
  local function bar(saving, export)
    local buttons = saving and {
      '<button type="button" data-ctm-save-toggle>' .. escape(text("saveOff")) .. '</button>'
    } or {}
    if export then buttons[#buttons + 1] = '<button type="button" data-ctm-export>' .. escape(text("exportTitle")) .. '</button>' end
    if saving then
      buttons[#buttons + 1] = '<button type="button" data-ctm-clear-page>' .. escape(text("clearPage")) .. '</button>'
      buttons[#buttons + 1] = '<button type="button" data-ctm-clear-course>' .. escape(text("clearCourse")) .. '</button>'
    end
    return '<template class="ctm-save-holder"><div class="ctm-save-bar" role="region" aria-label="'
      .. escape(text(saving and "savingLabel" or "exportTitle")) .. '" hidden><p class="ctm-save-notice">' .. escape(text(saving and "savingNotice" or "savingDisabled")) .. '</p><div class="ctm-save-actions">'
      .. table.concat(buttons, "\n") .. '</div><span class="ctm-save-status" role="status" aria-live="polite"></span></div></template>'
  end
  function M.finalize(doc)
    -- The umbrella knows every component has finished. Standalone components
    -- call again after their own CodeBlocks; replace our previous output.
    if rawget(_G, "__ctmLibsEnd") and not rawget(_G, "__ctmLibsEndRan") then return doc end
    if not isHTML() then return doc end
    local quizzes = ctm.progress.finalize(exercises)
    if #exercises == 0 then return doc end
    dependencies()
    local progress = ctm.settings.bool("ctm-assessment", "progress", {default = false})
    local export = ctm.settings.bool("ctm-assessment", "export", {default = true})
    if export then ctm.deps.html({name = "ctm-export", scripts = {"ui/ctm-export.js"}}) end
    if progress or #quizzes > 0 then
      ctm.deps.html({name = "ctm-nav", scripts = {"ui/ctm-nav.js"}})
      ctm.deps.html({name = "ctm-progress", scripts = {"ui/ctm-progress.js"}})
    end
    local warnings = {}
    local seen, duplicates = {}, {}
    for _, entry in ipairs(exercises) do
      if entry.id == "" then warnings[#warnings + 1] = entry.component .. " (unlabelled)"
      elseif seen[entry.id] then duplicates[entry.id] = true
      else seen[entry.id] = true end
    end
    local labels = {}
    for id in pairs(duplicates) do labels[#labels + 1] = id end
    table.sort(labels)
    for _, id in ipairs(labels) do warnings[#warnings + 1] = id .. " (duplicate label)" end
    if #labels > 0 then
      local disabled = {}
      for _, entry in ipairs(exercises) do
        if duplicates[entry.id] then disabled[entry.runtimeId] = true end
      end
      -- An earlier component can already have written its exercise when a
      -- later component registers the same label. Match the rendered root by
      -- its unique runtime id, which the manifest uses for progress too.
      doc.blocks = doc.blocks:walk({
        Div = function(div)
          if disabled[div.attributes["data-ctm-runtime-id"]] then
            div.attributes["data-ctm-save"] = "false"
            return div
          end
        end,
        RawBlock = function(block)
          if block.format ~= "html" then return end
          block.text = block.text:gsub('(<[%a]+[^<>]- data%-ctm%-runtime%-id="([%w-]+)"[^<>]*>)', function(tag, runtimeId)
            if disabled[runtimeId] then return (tag:gsub(' data%-ctm%-save="true"', ' data-ctm-save="false"')) end
          end)
          return block
        end,
      })
    end
    if #warnings > 0 and not warned then
      warned = true
      quarto.log.warning("Saved answers: not saved on " .. ctm.source.pageName() .. ": " .. table.concat(warnings, ", ") .. ". Add unique exercise labels.")
    end
    local saving = false
    for _, entry in ipairs(exercises) do saving = saving or entry.save end
    table.sort(exercises, function(a, b) return a.order < b.order end)
    local manifest = {v = 1, course = ctm.settings.string("ctm-assessment", "storage-key"),
      save = saving, export = export, progress = progress, exercises = exercises, quizzes = quizzes, messages = messages()}
    -- JSON is data, never executable script. Escape '<' so author text cannot
    -- terminate the script element, including titles and storage-key.
    local json = quarto.json.encode(manifest):gsub("<", "\\u003c"):gsub(">", "\\u003e"):gsub("&", "\\u0026")
    local mark = "<!--ctm-save-generated-->"
    local parts = {mark .. '<script type="application/json" id="ctm-store-manifest">' .. json .. '</script>'}
    if saving or export then table.insert(parts, 1, mark .. bar(saving, export)) end
    doc = ctm.layout.tail(doc, mark, parts)
    finalized = true
    return doc
  end
  return M
end
