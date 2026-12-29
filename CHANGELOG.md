# Changes

## Unreleased (2.0.0 with step 8)

- Authors can enable [file import and export](docs/reference.md#file-import-and-export) for a cell or page, choose extensions and set per-file and total size limits. Students can select or drop several files, see storage usage, download individual results or a ZIP and delete working copies. With `persist-files: true`, eligible files survive page reloads and Python restarts in the same browser. Persistence is off by default.

- The standalone installation ships ctm-libs `aa48363`, matching CTM Assessment. Checked marks survive display updates, sorting controls stay off paper and mathematics input help shows `e` and `i`. Python windows and their runtime are unchanged.

- The notebook’s feedback settings gear uses the page text colour on dark toolbars.

- A warning explains where to put the plot options `canvas` and `snap` if they appear on the opening line of a cell.
- Formulas in feedback use a fixed version of KaTeX, online and offline. Pages with their own feedback setting keep the project's Python download address in the page security policy.

- Keyboard focus stays on **Run**, or wherever the student is, when a plot's interactive controls appear. Before, the new plot could take the focus a moment later, also after a cell was run again. Clicking into a plot still gives it focus for Matplotlib's keyboard shortcuts. If Python restarts while focus is on a plot's controls, focus moves to the line that says to run the cell again instead of being lost. `tests/browser/plot-focus.mjs` checks this in a real browser with the shipped plot code (CI job `html-output-browser`, in Chromium, Firefox and WebKit). `NOTICE` names the change to the Matplotlib client.

- **Cells from a file included with a leading slash** (a test, no behaviour change). `tests/slash-include.test.cjs` renders `{{< include /shared/cells.qmd >}}` from a page in a subfolder of a project, where the path starts at the project's folder, and from a single file rendered on its own, where it starts at the page's folder. In both, the included cells are cells of the page in reading order, their imports are on the page's package list, and a label that the include brings twice is reported with the name of the page that includes it.

- A misspelt cell option, such as `#| autorn: true` or `#| read-onyl: true`, now warns with the option it probably meant: ``pyodide-interaktiv: total: `#| autorn` is not a cell option (did you mean `autorun`?) and is ignored.`` Before, the cell was built without the option and the render said nothing. A space before the colon, as in `#| autorun : true`, also leaves the option unread; the warning says to remove the space. Option names are lower case; the warning for `#| AUTORUN: true` suggests `autorun`. A cell without a label is named by its first line of code. A misspelt key under `pyodide:`, such as `feedbak: true`, warns too, with its file and the known keys. In a CTM Assessment project with `ctm-assessment: strict: true` either warning stops the render. The cell options table in `docs/reference.md` now lists every option a cell reads, `canvas` and `snap` included. The table gave `fig-width` and `fig-height` as the plot size, which they never set; it now lists them with the options a cell accepts without effect. A misspelt option in the `# pyodide:` marker of a `{python}` cell is not reported yet; the reference says so. Test: `tests/cell-options.test.cjs`.

- When the installed ctm-libs is too old for the shared Python worker, the render stops with "pyodide-interaktiv needs the shared page worker of CTM Assessment" and names both ways to update, as the other such messages do: CTM Assessment, or the standalone extension.

- The standalone installation shipped ctm-libs `22beaea` (written by `scripts/sync-ctm-libs.py`; `--check` passes), which keeps reviewer-only feedback criteria out of printed documents. AI feedback stays as written when a page's own script asks MathJax to typeset the whole page. **Fetch models** in the feedback settings reports a refused request in the page's language. The new `ctm-assessment: csp` setting of ctm-libs applies in CTM Assessment projects; a page built with this extension alone does not get the policy, unless the project still lists the old `ai-feedback` filter, which runs ctm-libs' own filter and so writes the policy too. Sortable.js, the drag-and-drop library, is unchanged inside the wrapper that ctm-libs now adds, and `_extensions/pyodide-interaktiv/NOTICE` says so in the words of ctm-libs' own `NOTICE` (`tests/notices.test.cjs` keeps the two in step). The wrapper matters on CTM Assessment pages only: there, a page with Python cells and a math-exercise `parsons` block, or a STACK question with a drag-and-drop (Parsons) input, said that the question's input could not be loaded, because the code editor's module loader took the drag-and-drop library. Those questions need CTM Assessment, which uses its own copy of ctm-libs, so they load once CTM Assessment pins this revision; a page built with this extension alone has no such questions.

- Cells can be written with the dot form `{.pyodide-python}`, which every Quarto version reads as a code block. The older `{pyodide-python}` keeps working. Both forms give the same cell, labels, saved work and notebook download, and a page may mix them. A block written ` ```pyodide-python ` (no braces) or `~~~{.pyodide-python}` is now also a cell. Give a cell's label and options as `#|` lines. An id on the fence line (`{.pyodide-python #name}`) is not the label, and an option written there (`task="…"`, `echo="false"`, `html-autoexec="true"`) is not read; the render warns about each (`tests/dot-form.test.cjs`). A `feedback-policy` on the fence line still selects the cell's feedback policy.

- Notebook downloads include reference tables and printed code examples from the lesson.

- Feedback instructions keep derivative signs such as `u''(x)`, apostrophes and quotation marks inside the task text.

- Notebook tools wrap on phones. Screen readers can identify the editor and the prompt from Python. Confirming a character with an input method no longer sends the answer early.
- Manual saving follows changes in another tab and warns about unsaved edits. A local page loads the editor stylesheet once.

- Stop preserves a notebook after a confirmed interruption with no remaining tasks. Otherwise Python restarts and reruns hidden setup cells, skipping the stopped interactive cell. Old plots return to static images. Reset and Delete stop running code too.

- Reset, Delete and Stop cancel waiting runs. If the editor cannot load, the page explains the problem and disables Run. Retry keeps keyboard focus on the status message.
- The browser can reuse the editor loader and stylesheet on subsequent pages.

- Feedback can use a named note in the same hint or solution as the activity. Exercises outside that box skip the note.

- Install the current notebook from `release/1.10`. The standalone installation now includes the same ctm-libs revision as CTM Assessment.

- Notebook shortcuts now wait until Run is available. Pressing Shift+Enter
  or Ctrl+Enter during a failed start used to prevent every cell from
  running after Retry.

- Interactive Matplotlib plots use the notebook worker on Pyodide 0.28
  and later. The first plot no longer starts another Python interpreter.
  Zoom, pan and save wait while a cell runs. Older pins keep the original
  HTML5 canvas backend.

- **Notices and the upstream licence** (no behaviour change). `docs/acknowledgements.md` no longer says that upstream
  `coatless-quarto/pyodide` has no licence: since its commit 9217dc9 (6 November 2026) it is AGPL-3.0-or-later with a Quarto Rendered
  Output Exception, "Copyright (C) 2023-2026 James J Balamuta". `NOTICE` carries that notice, lists the files that have upstream
  names with the closest upstream revision of each, and lists the third-party files of the shipped ctm-libs copy (coi-serviceworker.js,
  MIT, Copyright (c) 2021 Guido Zuidhof; the packages bundled in `anthropic-sdk.js`). The notices are inside the extension folders, because
  `quarto add` copies only those: `_extensions/pyodide-interaktiv/` holds `NOTICE`, `LICENSE` (the AGPL) and `LICENSES/` (the upstream
  exception), and the generated copy carries ctm-libs' own `NOTICE` and `LICENSES/`. The root `NOTICE` points to both.
  `tests/notices.test.cjs` keeps these in step.

- **Re-sync with ctm-libs 27758d8** (ctm-libs PR #71, branch `docs/notices`; `python scripts/sync-ctm-libs.py <ctm-libs> --check` passes). The
  generated copy holds ctm-libs' `NOTICE`, `LICENSE` and `LICENSES/` (with the texts of the SDK's own `qs`, BSD-3-Clause, of the SDK's MIT
  licence, of its vendored partial-json-parser and of the code modified from host-environment), the vendored Sortable.js with its licence text, the parsons input, the page-wide Pyodide preload and the reviewed equivalence
  input. The sandboxed HTML output (PR #22) and the preload (PR #23) are merged. After ctm-libs #71 merges, this copy must be synced again to
  ctm-libs main (the recorded commit is the branch head until then).

- **`preload-packages: auto` is the new default: a page loads what its own code imports, and not matplotlib for everyone.**
  Before, every page fetched pyodide_http, micropip and matplotlib (14 wheels, 13.2 MB) at the start, imports or no
  imports. With `auto` the start stage loads pyodide_http and micropip, then the Pyodide packages that this
  extension's own cells (and the `pyodide: packages` entries) name, with their dependencies, and nothing else: a page without imports fetches about
  0.1 MB of wheels and is ready sooner, a numpy page gets numpy and no matplotlib, a scipy page the scipy closure, a page that imports
  matplotlib or a package that depends on it (networkx) gets matplotlib and the plot setup. The code is read when the page is rendered: every `pyodide`
  cell of every context, mapped to packages with the lock of the Pyodide release in use (ctm-libs `ctm.python`; the list is shared with the
  other components of the page, API level 4, ctm-libs PR 73). Names are read from `import` and `from ... import` statements (a backslash
  continuation and a non-ASCII alias included) and from a string that is the argument of `importlib.import_module(...)`,
  `import_module(...)` or `__import__(...)`. The reading is textual, so a line of a comment that looks like an import counts, but any other
  string loads nothing (`"click"` or `'river'` in a message is not an import). Stdlib, `js`, `pyodide`, own modules and modules the lock does not know load nothing; in a
  local-assets build only packages of the local subset are on the list and nothing comes from PyPI. No Pyodide wheel is repacked, trimmed or added.
  **A Run does not wait for other components' packages.** The Run buttons follow pyodide_http, micropip and this extension's own
  packages only. What a py-exercise or math-exercise on the same page imports loads afterwards, in the background, and holds no
  ready signal; a Check or Run that needs a package that is on its way takes part in that download (every byte once). On the page
  that mixes the components the first Run is no slower than with this extension alone.
  **`true` and `false` keep their old meaning.** `true` loads the fixed set (pyodide_http, micropip, matplotlib) and does not read
  the page's list; `false` is a plain Python IDE (nothing preloaded, no HTTP patch). A page without this extension still gets its list
  from py-exercise and math-exercise. `1` and `0` still count as `true` and `false`; any other value warns and uses `auto`.
  The matrix is in `docs/reference.md`.
  **Safety net, `auto` only:** a cell that fails with `ModuleNotFoundError` for a module the lock can provide
  (`importlib.import_module(name)` with a name the page does not show) gets that package loaded, and a short line after the
  traceback (en, de, nb/nn, sv, da) says to run the cell again. A cell without a Run button (a start-up or output cell) is run again
  once by itself after the package has loaded, without the line; that second run repeats what the code did before the failing import
  (a counter incremented twice), so put the imports first in start-up cells. A failed optional package only warns, once for each package, and
  the others go on. **The interactive canvas (a second Pyodide instance on the main thread) no longer downloads the matplotlib
  wheels a second time** (13.1 MB): it takes the wheels the worker has verified from the Cache Storage `ctm-pyodide-wheels` (checked again against the lock's
  SHA-256) and fetches a missing one from the network with the integrity check on. Tests: `tests/browser/preload.mjs` (Chromium with real Pyodide;
  the job `preload-browser`), `tests/settings.test.cjs`, `tests/readiness.test.cjs`, `tests/worker-plugin.test.cjs`. Docs: "Which packages load at the
  start" in `docs/reference.md`; the exam advice says what `auto` does and that other components' packages load too.
- The shipped ctm-libs is ctm-libs `eca2fa9` (the page's package list with groups and late packages, the guard that puts back what
  normal work changes, and the per-tab AI-feedback default); the copy is generated by `scripts/sync-ctm-libs.py`, so it also carries the earlier ctm-libs changes
  between the old record and that commit.
- **A cell's HTML output runs in a sandboxed frame.** `qpyodideRenderHtmlOutput` no longer assigns
  the HTML to the page with `innerHTML` and re-creates its `<script>` tags, which ran learner or author script as
  page script (it could read `localStorage`, including the AI-feedback key, and rewrite other components' saved
  answers and results). The HTML, scripts included, now goes into `<iframe sandbox="allow-scripts">` (no
  `allow-same-origin`) as `srcdoc` with a Content-Security-Policy: inline script and style, `data:` and `blob:`
  media, no network. The matplotlib animation player, `zeige_svg()` and other self-contained HTML work as before;
  a script or image that loads from a URL is refused, so Plotly must be inlined, and the frame then shows one line,
  "External resources are not loaded; include libraries inline.". The frame's height follows its content through a
  `postMessage` that the page accepts only from that frame's own window and with the frame's token and the id of the current load
  (the token catches an accidental navigation; it is not a secret from the frame's own content), up to 10 000 px; beyond that (a table of thousands of rows) the frame scrolls, and a wide output scrolls sideways. The
  page pings the frame after every load, again every second, and the document it made answers: a frame that leaves that
  document (a meta refresh, a link, `location` set while the page was parsed or later) gets no answer and is removed after
  ten pings (about 10 s), with a line in the cell. A busy frame (a long script after the load) answers when it is free; a
  frame that rewrites its own document (`document.open`/`write`) adds its listeners again; a link inside the document
  (`href="#"`, `#part`, also in an svg or a shadow root) stays in the document, as in a page (`:target` and `hashchange` work): the frame document
  has `<base href="about:srcdoc">` (the frame's own `<base>` comes first and wins; a `<base>` that a script puts first is refused by the policy's `base-uri`, which allows `about:` URLs only), where the base of a srcdoc is the page's
  address and a link to `#part` would load the page into the frame. A frame that navigates to a response that never finishes (no `load`
  event) says "leaving" on `pagehide`, and the page starts pinging then. A frame that stops answering gets the line "The HTML output stopped
  responding or left its frame, and was removed." (a frame in a process of its own that is busy for more than 10 s is removed: the limit). The matplotlib animation player (`to_jshtml`) asked for Font Awesome from a CDN, which the policy
  refuses: the frame draws the player's nine button icons itself. Output mode `exam` is unchanged: literal text, no frame.
  Tests: `tests/html-output-frame.test.cjs` (jsdom) and `tests/browser/html-output.mjs`, which CI runs in Chromium, Firefox and
  WebKit (the job `html-output-browser`).
- **The AI-feedback settings are kept for the tab by default** (`pyodide: feedback-storage:` is `session`, was `local`; the
  shipped ctm-libs does the same without a setting). Settings now belong to the site. Students who saved
  a key with the earlier version need to enter it again. The old entry stays in local storage.
- The shipped ctm-libs is the CTM Assessment 1.0 review head 3916076 (bounded AI
  feedback streams, `ctm-assessment: exam`, the STACK local-build stop, one
  installation per page by code identity). The stale
  `.github/ctm-libs-target.json` is gone; the report reads the source record.
- With ctm-libs' shared settings dialog the page shows one gear: the status
  row's. It opens the shared dialog (`CTMSettings.mount`), and the manual-save
  choice is its own section there. Without `mount` (older ctm-libs) the
  previous behaviour stays.

## 1.10.0 — Shared saved cells (phase B6)

- Exam windows and WebKit pages without the asynchronous clipboard API skip
  Monaco's proactive clipboard-write workaround. Normal copy and the shared
  selectable-text fallback remain available without uncaught clipboard errors.
- Editable cells use ctm-libs' shared answer store. Saving is on by default;
  `save: none` and per-cell `#| save: false` turn it off. Explicit legacy
  `local-storage` options remain aliases. The shared page bar owns course
  privacy and deletion; the Pyodide gear keeps manual-save mode.
- Existing current-epoch code migrates lazily and is deleted only after a
  successful shared write. Older epochs are ignored. Epoch-qualified new
  IDs prevent a previous exam group's code being offered as an edited cell.
- Restoring code never executes Python. Changed-source code is shown read-only.
  Reset cancels pending saving and suppresses synthetic editor changes.
  Extra code blocks use predeclared manifest slots and restore without running.
- Copy code and Copy output always use the shared clipboard fallbacks.
  Plot PNG downloads are secondary; page export registers current code,
  text and PNGs without persisting output or Python state.
- Requires ctm-libs API 3 and its generated shipped copy.

## 1.9.0 (working branch `feature/shared-feedback-integration`)

pyodide-interaktiv runs on ctm-libs, the library of CTM Assessment
(consolidation step 3). `quarto add Erasmus-CTM/pyodide-interaktiv` stays the
whole install.

### For course authors

- **Install:** the command now also writes `_extensions/Erasmus-CTM/ctm-libs`
  (a generated copy the repository ships) and an `ai-feedback` forwarder that
  replaces the ai-feedback 0.8.1 folder of older projects;
  `filters: [ai-feedback, ...]` keeps working with one warning. Projects that
  commit `_extensions/` or allow only the extension's own folder in
  `.gitignore` add `ctm-libs` and `ai-feedback`; without ctm-libs the render
  stops with `quarto add Erasmus-CTM/pyodide-interaktiv`. A page that lists a
  stale 0.8.1 folder stops with "remove ai-feedback from filters: and delete
  the old folder".
- **`pyodide:` options combine key by key** on HTML pages: a page's own
  `pyodide:` map no longer drops the project's keys. Keys, defaults and
  meanings are unchanged (`1` and `0` included); a value that broke the page's
  script (`feedback: yes`) now warns and uses the default; a credential-like
  key stops the render. PDF, docx and the other formats read them as before.
- **Languages:** `ctm-assessment: lang` applies too; Nynorsk (`nn`) shows
  Bokmål instead of English; the strings are unchanged, byte for byte.
- **Start-up:** on pages with other CTM components (mathematics, Python
  exercises), their checks no longer wait for matplotlib and the other extra
  packages, which load in the background without getting in a check's way.
  This extension's cells look as before: "Ready" and Run once everything is
  loaded. The plot setup runs with the first cell run. If the extra packages
  cannot be loaded, the status line says that plots are not available and
  that other Python code works normally, with **Retry**, and cells run
  without them.
  After Stop restarts Python (pages without cross-origin isolation), Run
  waits until the new start is ready, and the setup cells run again before
  any other startup cell.
  A Run clicked during the startup phase (setup, output and autorun cells)
  waits for it, and Runs clicked on several cells then run one by one in
  click order (each button shows that it is waiting), so a cell that uses
  the setup cells' names never runs before them and no click is lost; the plot setup made that phase longer
  than in 1.8 (several seconds on a page with plots).
- **Cacheable files:** the CSS and scripts load as files (about 180 KB less
  inline per page; faster repeat visits); `embed-resources: true` works.
- **Builds without AI feedback** (`ai-feedback: enabled: false`,
  `CTM_FEEDBACK=off`) switch Pyodide's feedback off in any filter order and
  write none of the AI-only fields (the hidden `#| task:` text included); a
  cell with `#| task:` stays a runnable cell.
- Pages without Pyodide cells or AI feedback activities load nothing of this
  extension.
- The Pyodide version is ctm-libs' (0.28.3); `pyodide: base-url` still pins a
  project's own.

### For developers

- The Python worker and its RPC are ctm-libs' `CTMWorker`; this extension's
  part is `qpyodide-worker-plugin.js` (runCell, plots, the input() prompt).
  `qpyodideReady`, `qpyodideInstance` and `mainPyodide` mean "the interpreter
  is ready"; new `qpyodideCellsReady` (and the event `qpyodide-cells-ready`)
  for this extension's cells; `qpyodideLocales` is gone and `qpyodideLang` is
  `nb` for `no`; `qpyodideFeedbackOptions.uiLanguage`; `MPLBACKEND=AGG` in the
  worker.
- `coi-serviceworker.js` comes from ctm-libs, unchanged.
- The check reload that makes a page cross-origin isolated happens once per
  tab. WebKit reports a reload by `location.reload()` as navigation type
  "navigate", which `coi-serviceworker.js` takes for "no reload yet": the
  page registered the worker, said "ready" and reloaded again every two
  seconds (seen in the umbrella's first-visit comparison in WebKit, where it
  kept deep links from settling). The page now records its reload
  (`qpyodide-coi-reload-sent` in `sessionStorage`); still not isolated after
  it, and controlled by the worker, it concludes that input() is unavailable
  and does not reload again. A hard reload (Ctrl+Shift+R, which bypasses the
  worker) is not the failed check: it reloads once more, never more than
  twice within two minutes. The conclusion (`qpyodide-coi-check-failed` in
  `localStorage`, the time) holds for 24 hours, then the check is made once
  more, so one failure on a first visit does not switch input() and Stop off
  on that browser for good. The page no longer writes the permanent verdict
  of `coi-serviceworker.js`. An isolated page (server headers, as in an exam
  build) deletes the conclusion.
- `feedback-loader.lua` and the shipped ai-feedback 0.8.1 go;
  `scripts/sync-ctm-libs.py` (with `--check` in CI) replaces
  `scripts/sync-ai-feedback.py`; CI reads review refs with the umbrella's
  `tools/ci/review-dependencies.py`. The tests read ctm-libs from
  `CTM_LIBS_EXTENSION` or the shipped copy.
- **Markdown output** (`format: gfm`, `commonmark`, …): cells show as
  highlighted Python source, as with `pdf-fallback`, with one build warning
  per page; before, the output carried the cells' scripts, which only work
  where raw HTML is passed through.
