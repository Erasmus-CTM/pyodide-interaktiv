-- Shared drag-and-drop input (ordering, grouping, matching, grids): presentation and editing only, with no
-- CAS and no grader. Sortable.js is vendored (ui/vendor, pinned in package.json), so nothing is fetched at run time.
-- Each consumer supplies the item text through the sanitiser of its own host and owns the grading.
return function(ctm)
  local M = {}

  -- Adds the messages, Sortable.js, the widget and its styles once per page.
  function M.use()
    ctm.locale.use("parsons")
    ctm.deps.html({
      name = "ctm-parsons-input",
      stylesheets = {"ui/ctm-parsons-input.css"},
      scripts = {
        {path = "ui/vendor/sortable.min.js", afterBody = true},
        {path = "ui/ctm-parsons-input.js", afterBody = true},
      },
    })
  end

  return M
end
