-- Shared equivalence reasoning input (an argument written line by line, each line checked as it is typed): presentation and editing
-- only, with no CAS and no grader. A consumer admits the lines, checks them with its own CAS and gives the verdict back, and typesets
-- the TeX of the verdict with its own page's TeX path. Nothing is fetched at run time.
return function(ctm)
  local M = {}

  -- Adds the messages, the widget and its styles once per page.
  function M.use()
    ctm.locale.use("equiv")
    ctm.deps.html({
      name = "ctm-equiv-input",
      stylesheets = {"ui/ctm-equiv-input.css"},
      scripts = {
        {path = "ui/ctm-equiv-input.js", afterBody = true},
      },
    })
  end

  return M
end
