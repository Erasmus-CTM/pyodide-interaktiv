-- Shared layout dependency and an actual end-of-content marker. Components
-- register the dependency; the existing finalization path owns marker order.
return function(ctm)
  local M, registered = {}, false
  local marker = '<!--ctm-layout-generated--><span id="ctm-layout-ready" hidden></span>'
  function M.use()
    if not quarto.doc.is_format("html:js") or registered then return end
    registered = true
    ctm.locale.use("ui")
    ctm.deps.html({name = "ctm-layout", scripts = {"ui/ctm-layout.js", "ui/ctm-settings.js"}, stylesheets = {"ui/ctm-ui.css"}})
  end
  -- Put HTML that only scripts read at the end of the page. `mark` is the comment that each part starts with: components
  -- can finalize again, and the new parts then replace the old ones.
  function M.tail(doc, mark, parts)
    doc.blocks = doc.blocks:filter(function(block) return not (block.t == "RawBlock" and block.text:find(mark, 1, true)) end)
    if rawget(_G, "__ctmLibsEndRan") and (quarto.format.isRevealJsOutput() or quarto.format.isDashboardOutput()) then
      -- Not among the blocks: Quarto drops the last ones with a hidden slide, and a dashboard gives each a place in its
      -- grid. What stands behind the body cannot be replaced, so the call of the umbrella end filter is the one that counts.
      local written = rawget(_G, "__ctmLibsTail") or {}
      _G.__ctmLibsTail = written
      if not written[mark] and #parts > 0 then quarto.doc.include_text("after-body", table.concat(parts, "\n")) end
      written[mark] = true
      return doc
    end
    for _, part in ipairs(parts) do doc.blocks:insert(pandoc.RawBlock("html", part)) end
    return doc
  end
  function M.finalize(doc)
    if not registered then return doc end
    -- With the umbrella, only its end filter knows that every component has finished.
    if rawget(_G, "__ctmLibsEnd") and not rawget(_G, "__ctmLibsEndRan") then return doc end
    return M.tail(doc, "<!--ctm-layout-generated-->", {marker})
  end
  return M
end
