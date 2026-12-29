// qpyodide-worker-plugin.js – pyodide-interaktiv's part of the Python worker
//
// Python runs in ctm-libs' worker (runtime/pyodide-worker.js, CTMWorker);
// qpyodide-document-engine-initialization.js starts it with this source as
// its plugin. The worker evaluates it and calls registerPlugin (see ctm-libs'
// docs/api.md): the command runCell (a document cell: output capture, an HTML
// return value, the matplotlib figures and animations), the input() prompt
// hook (stage 1, needs no matplotlib) and the plot setup, which runs with the
// first cell run (startup cells included), not before Run is enabled (D2).
//
// Important: String.raw, so escape sequences arrive in the worker unchanged.
// Don't use backticks or "dollar-curly-brace" in the worker source!

globalThis.QPYODIDE_WORKER_PLUGIN = String.raw`
registerPlugin(function (api) {
  // Prompt text of the next input() call: set by Python via _qpyodide_set_prompt.
  self._qpyodide_set_prompt = (p) => { api.setPrompt(p); };

  // Stage 1: intercept the input() prompt (needs no matplotlib).
  const INPUT_HOOK = [
    "# Intercept the input() prompt: Pyodide buffers stdout line by line, so",
    "# the prompt (no \\n) would never reach the main thread. Instead we write",
    "# it via js._qpyodide_set_prompt into a JS variable, which stdin() reads",
    "# on the next call and sends along with inputRequired.",
    "# _orig is bound via a default argument at definition time (stays intact",
    "# even after the helper names are deleted from the namespace).",
    "import builtins as _qbt",
    "def _qpyodide_input(prompt='', _orig=_qbt.input):",
    "    import js",
    "    js._qpyodide_set_prompt(str(prompt))",
    "    try:",
    "        return _orig('')",
    "    except EOFError:",
    "        raise KeyboardInterrupt from None",
    "_qbt.input = _qpyodide_input",
    "del _qbt, _qpyodide_input"
  ].join("\n");

  // Python setup: matplotlib on AGG (PNG rendering without DOM), plt.show() as
  // the output trigger like in a local script, a figure collector, and the
  // zeige_animation() helper for special cases like GIF output. Run with the
  // first cell, inside that cell's run (MPLBACKEND=AGG is set for the worker).
  const PY_SETUP = [
    "import matplotlib",
    "matplotlib.use('AGG')",
    "from matplotlib import pyplot as plt",
    "",
    "# Track animations. Without a GUI there is no timer driving a",
    "# FuncAnimation - when shown it therefore has to become a JS player",
    "# instead of a still image. For that, the animation belonging to a",
    "# figure needs to be findable, and matplotlib keeps no registry for it.",
    "# We hook into Animation.__init__ so that FuncAnimation and",
    "# ArtistAnimation are captured alike (both call it via super()). The",
    "# entry also keeps the animation alive - otherwise matplotlib warns",
    "# 'Animation was deleted without rendering anything' if nobody assigns",
    "# it to a variable.",
    "import matplotlib.animation as _qanim",
    "_qpyodide_animations = []",
    "def _qpyodide_anim_init(self, *args, _orig=_qanim.Animation.__init__, **kwargs):",
    "    _orig(self, *args, **kwargs)",
    "    _qpyodide_animations.append(self)",
    "_qanim.Animation.__init__ = _qpyodide_anim_init",
    "del _qanim, _qpyodide_anim_init",
    "",
    "# Display exactly like in a local script: plt.show() is the trigger.",
    "# Without a call, nothing is output; with a call, everything currently",
    "# open appears. The shown figures are closed in the process - locally,",
    "# closing the windows is exactly what ends a blocking show(), and a",
    "# following plt.plot() starts a new figure instead of drawing into the",
    "# old one.",
    "# A custom show() replacement is necessary anyway: AGG isn't",
    "# interactive, the real plt.show() would do nothing except warn.",
    "_qpyodide_shown       = []   # figures that get output as PNG",
    "_qpyodide_shown_anims = []   # already-rendered animation players (HTML)",
    "_qpyodide_anim_errors = []",
    "",
    "def _qpyodide_show_figure(fig):",
    "    # If an animation is attached to the figure, it becomes a JS player.",
    "    # If that fails, the figure falls back to the normal PNG path - the",
    "    # same fallback pattern as for the pickles.",
    "    for ani in ([] if globals().get(\"_qpyodide_exam_output\", False) else _qpyodide_animations):",
    "        if getattr(ani, '_fig', None) is not fig:",
    "            continue",
    "        try:",
    "            _qpyodide_shown_anims.append(ani.to_jshtml())",
    "            plt.close(fig)",
    "            return",
    "        except Exception as exc:",
    "            _qpyodide_anim_errors.append(type(exc).__name__ + ': ' + str(exc))",
    "            break",
    "    if len(_qpyodide_shown) >= 16:",
    "        raise RuntimeError('Plot output exceeds 16 figures')",
    "    _qpyodide_shown.append(fig)",
    "    plt.close(fig)",
    "",
    "def _qpyodide_show(*args, **kwargs):",
    "    # get_fignums() returns a copy, so closing inside the loop is fine.",
    "    for num in plt.get_fignums():",
    "        _qpyodide_show_figure(plt.figure(num))",
    "plt.show = _qpyodide_show",
    "",
    "# fig.show() shows only that one figure (non-blocking in a script).",
    "import matplotlib.figure as _qfigmod",
    "def _qpyodide_figure_show(self, *args, **kwargs):",
    "    _qpyodide_show_figure(self)",
    "_qfigmod.Figure.show = _qpyodide_figure_show",
    "del _qfigmod, _qpyodide_figure_show",
    "",
    "def _qpyodide_collect_figures(want_pickle=False):",
    "    # Outputs what plt.show() released. Always as PNG; additionally as",
    "    # pickle if the main thread wants to redraw the figure interactively",
    "    # (see qpyodide-canvas-plots.js). Order: pickle first, then save -",
    "    # savefig attaches a renderer to the figure that shouldn't be",
    "    # pickled along with it.",
    "    import base64, io, pickle, warnings",
    "    class BoundedPNG(io.BytesIO):",
    "        def write(self, data):",
    "            if self.tell() + len(data) > 8388608:",
    "                raise RuntimeError('Plot output exceeds the image budget')",
    "            return super().write(data)",
    "    animations  = list(_qpyodide_shown_anims)",
    "    anim_errors = list(_qpyodide_anim_errors)",
    "    images, pickles, errors = [], [], []",
    "    if len(_qpyodide_shown) > 16:",
    "        raise RuntimeError('Plot output exceeds 16 figures')",
    "    for fig in _qpyodide_shown:",
    "        if want_pickle:",
    "            try:",
    "                # Matplotlib internally stores an itertools color cycle when",
    "                # pickling; Python 3.14 warns about this (pickle support is",
    "                # going away) - pure library noise, so deliberately silenced.",
    "                with warnings.catch_warnings():",
    "                    warnings.filterwarnings('ignore', category=DeprecationWarning, message='.*itertools.*')",
    "                    pickles.append(base64.b64encode(pickle.dumps(fig)).decode('ascii'))",
    "                errors.append('')",
    "            except Exception as exc:",
    "                pickles.append('')",
    "                errors.append(type(exc).__name__ + ': ' + str(exc))",
    "        buf = BoundedPNG()",
    "        fig.savefig(buf, format='png', bbox_inches='tight')",
    "        if buf.tell() > 8388608 or sum(map(len, images)) + buf.tell() * 4 // 3 > 16777216:",
    "            raise RuntimeError('Plot output exceeds the image budget')",
    "        images.append(base64.b64encode(buf.getvalue()).decode('ascii'))",
    "    _qpyodide_shown.clear()",
    "    _qpyodide_shown_anims.clear()",
    "    _qpyodide_anim_errors.clear()",
    "    _qpyodide_animations.clear()",
    "    # Discard figures that were never shown: a cell run corresponds to a",
    "    # script run, after which the figure state is empty again. Otherwise",
    "    # figures would pile up across repeated runs of the same cell, and a",
    "    # later plt.show() would output all of them at once.",
    "    plt.close('all')",
    "    return images, pickles, errors, animations, anim_errors",
    "",
    "",
    "def zeige_animation(ani, format='jshtml', fps=None):",
    "    # Returns a matplotlib animation as embeddable HTML.",
    "    # Not needed for normal display - plt.show() already outputs an",
    "    # animation as a player on its own (see _qpyodide_show_figure). This",
    "    # call remains useful when you want to control the format or frame",
    "    # rate.",
    "    # format='jshtml': interactive JS player (default)",
    "    # format='gif'   : animated GIF as <img> (requires the 'Pillow' package)",
    "    from matplotlib import pyplot as plt",
    "    if format == 'gif':",
    "        import base64, os, tempfile",
    "        from matplotlib.animation import PillowWriter",
    "        writer = PillowWriter(fps=fps or 10)",
    "        with tempfile.NamedTemporaryFile(suffix='.gif', delete=False) as tmp:",
    "            path = tmp.name",
    "        try:",
    "            ani.save(path, writer=writer)",
    "            with open(path, 'rb') as fh:",
    "                data = base64.b64encode(fh.read()).decode('ascii')",
    "        finally:",
    "            os.remove(path)",
    "        html = '<img src=\"data:image/gif;base64,' + data + '\" alt=\"Animation\"/>'",
    "    else:",
    "        html = ani.to_jshtml(fps=fps) if fps else ani.to_jshtml()",
    "    plt.close(ani._fig)",
    "    return html"
  ].join("\n");

  // null: not tried yet; true: done; otherwise the error. Tried again once
  // matplotlib is loaded (stage 2 may finish, or a Retry may load it, later).
  let plotSetup = null;
  async function ensurePlotSetup(pyodide) {
    if (plotSetup === true) return;
    // Import loading runs first: plain Python needs no plotting setup, and
    // a later matplotlib import can enable figure collection on that run.
    if (!(pyodide.loadedPackages && pyodide.loadedPackages.matplotlib)) return;
    try {
      await pyodide.runPythonAsync(PY_SETUP);
      plotSetup = true;
    } catch (err) {
      plotSetup = String(err);
      console.warn("qpyodide: plot setup failed; cells run without figure collection", err);
    }
  }

  // The safety net of preload-packages "auto" (the default): the page's list of
  // packages comes from reading its code at render time, which cannot see an
  // import that the code builds at run time. When a cell fails with
  // ModuleNotFoundError for a module of a Pyodide package, load that package
  // (Pyodide's own lock: the local subset in the offline build, never micropip
  // or PyPI) and tell the learner to run the cell again. The cell is not run
  // again: it may have had effects. Returns the module's name when a package was
  // loaded, else null (no such package, a name of the learner's own).
  async function loadMissingModule(pyodide, message) {
    const found = [...message.matchAll(/ModuleNotFoundError: No module named '([A-Za-z_][A-Za-z0-9_.]*)'/g)];
    if (!found.length) return null;
    const root = found[found.length - 1][1].split(".")[0];
    const before = new Set(Object.keys(pyodide.loadedPackages || {}));
    try {
      await pyodide.loadPackagesFromImports("import " + root);
    } catch (err) {
      console.warn("qpyodide: could not load the package for " + root, err);
      return null;
    }
    return Object.keys(pyodide.loadedPackages || {}).some(name => !before.has(name)) ? root : null;
  }

  // Does a return value look like (whole) HTML?
  function looksLikeHtml(text) {
    const trimmed = text.trim();
    return trimmed.startsWith("<") && /<\/?[a-zA-Z][^>]*>/.test(trimmed) && trimmed.endsWith(">");
  }

  // Run one document cell: collect output, detect an HTML return value,
  // collect animated figures as a JS player and the remaining open
  // matplotlib figures as PNG (base64). With wantPickle, the PNG figures
  // include snapshots for independent interactive views of each figure.
  async function runCell(code, wantPickle, examOutput, lateNote) {
    api.capture.start();
    const pyodide = api.pyodide();
    let resultValue;
    let interrupted = false;
    let loaded = null;   // the module of a package the safety net loaded
    try {
      await pyodide.loadPackagesFromImports(code);
      await ensurePlotSetup(pyodide);
      await pyodide.globals.set('_qpyodide_exam_output', !!examOutput);
      resultValue = await pyodide.runPythonAsync(code, true);
    } catch (err) {
      // An uncaught Python exception never goes through the stdout/stderr
      // callbacks above (those only see explicit prints); runPythonAsync
      // instead rejects with the formatted traceback as its message. Stream
      // it live too - interactive cells only render stdout/stderr via the
      // live stream (see runCode() in qpyodide-cell-classes.js), not from
      // this function's return value, so without this an uncaught exception
      // would silently show nothing at all in the terminal.
      // Only a genuine interrupt with no outstanding Python tasks is
      // safe to resume. A returned value, swallowed interrupt or failed
      // inspection leaves the page to replace the worker on Stop.
      interrupted = err?.interrupted === true;
      const message = String(err);
      api.capture.push({ message: message, type: "stderr" });
      // lateNote (the localised text with {names}) is set only for "auto". An
      // empty one loads the package and says nothing: the page runs the cell
      // again by itself (a cell without a Run button, which the learner
      // cannot run again).
      if (typeof lateNote === "string") {
        const module = await loadMissingModule(pyodide, message);
        if (module) {
          loaded = module;
          if (lateNote) api.capture.push({ message: lateNote.replace("{names}", () => module), type: "stderr" });
        }
      }
    }

    await workspace?.save?.();
    let html = null;
    if (resultValue !== undefined && resultValue !== null) {
      const asText = String(resultValue);
      if (typeof resultValue === "object" && typeof resultValue.destroy === "function") {
        resultValue.destroy();
      }
      if (!examOutput && looksLikeHtml(asText)) {
        html = asText;
      } else {
        api.capture.push({ message: asText, type: "stdout" });
      }
    }

    let images = [];
    let pickles = [];
    let pickleErrors = [];
    let animations = [];
    let animationErrors = [];
    // Without the plot setup there is nothing to collect (N4).
    if (plotSetup === true) try {
      const collect = pyodide.globals.get("_qpyodide_collect_figures");
      const proxy = collect(!examOutput && !!wantPickle);
      const collected = proxy.toJs();
      images      = collected[0];
      pickles     = collected[1];
      pickleErrors = collected[2];
      animations  = collected[3];
      animationErrors = collected[4];
      proxy.destroy();
      collect.destroy();
    } catch (err) {
      api.capture.push({ message: "Plot export failed: " + String(err), type: "stderr" });
    }

    return {
      interrupted,
      entries: api.capture.entries(),
      html: html,
      images: images,
      pickles: pickles,
      pickleErrors: pickleErrors,
      animations: animations,
      animationErrors: animationErrors,
      loaded: loaded
    };
  }

  // Matplotlib in Pyodide 0.28 imports these names for its DOM download
  // handler. The worker sends bytes to the page instead. Keep the temporary
  // bindings local to the synchronous import, outside learner code.
  let plotSession;
  function plotEvent({action, payload}) {
    const py = api.pyodide();
    if (action === "version") return py.version;
    if (action === "init") {
      if (!plotSession) {
        const scope = py.runPython("{}");
        const missing = ["document", "alert"].filter(name => !(name in self));
        try {
          for (const name of missing) self[name] = null;
          py.runPython(payload, {globals: scope});
          plotSession = scope.get("_plot_event");
        } finally {
          for (const name of missing) delete self[name];
          scope.destroy();
        }
      }
      return plotSession("init", "{}");
    }
    if (!plotSession) throw Error("Plot session ended");
    return plotSession(action, JSON.stringify(payload));
  }
  const plainName = name => typeof name === "string" && name.length > 0 &&
    !/^[.]|[/\\:\x00-\x1f\x7f]/.test(name);
  const allowedFile = (name, extensions) => plainName(name) &&
    (!extensions || extensions.some(ext => name.toLowerCase().endsWith("." + ext)));

  // IndexedDB lives in the worker. Nothing crosses the message boundary,
  // even when the combined workspace exceeds the single-result limit.
  function openFiles() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("ctm-pyodide-files", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("files");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        request.onsuccess = () => request.result.close();
        reject(Error("File storage blocked"));
      };
    });
  }

  // A transaction commits the changed files, deletions and revision together.
  // The empty path is reserved for the revision number. A stale tab must
  // never silently undo a deletion or overwrite another tab's work.
  function fileTransaction(db, mode, start) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve();
      try { start(tx.objectStore("files")); }
      catch (error) { tx.abort(); reject(error); }
    });
  }

  async function persistentFiles(fs, policy, root, usage, limit) {
    const scope = policy.scope;
    const revisionKey = [scope, ""];
    let revision = 0;
    let db;
    let previous = new Map();
    const changed = new Set();
    const eligible = (path, size) => {
      const parts = path.split("/");
      const name = parts.pop();
      return size <= policy.maxMiB * 1048576 && parts.every(plainName) &&
        allowedFile(name, policy.extensions);
    };
    function scan() {
      const current = new Map();
      usage(root, (path, info) => {
        const relative = path.slice(root.length + 1);
        if (eligible(relative, info.size)) {
          current.set(relative, [info.ino, info.size, +info.mtime].join(":"));
        }
      });
      return current;
    }

    async function restore() {
      db = await openFiles();
      db.onversionchange = () => db.close();
      let records;
      await fileTransaction(db, "readonly", store => {
        const range = IDBKeyRange.bound(revisionKey, [scope, []]);
        const request = store.getAll(range);
        request.onsuccess = () => { records = request.result; };
      });
      if (records.length) revision = records.shift().revision;
      if (!Number.isSafeInteger(revision)) throw Error("Invalid file revision");
      // Validate the entire snapshot against today's policy before writing.
      let total = usage();
      for (const {path, bytes} of records) {
        if (!(bytes instanceof Uint8Array) || !eligible(path, bytes.length) ||
            (total += bytes.length) > limit) throw Error("Incompatible workspace");
      }
      const created = [];
      try {
        for (const {path, bytes} of records) {
          const parts = path.split("/");
          const name = parts.pop();
          let parent = root;
          for (const part of parts) {
            const dir = parent + "/" + part;
            if (!fs.readdir(parent).includes(part)) {
              fs.mkdir(dir);
              created.push(dir);
            } else if (!fs.isDir(fs.lstat(dir).mode)) throw Error("Invalid directory");
            parent = dir;
          }
          if (fs.readdir(parent).includes(name)) throw Error("File already exists");
          const target = parent + "/" + name;
          created.push(target);
          fs.writeFile(target, bytes);
        }
        previous = scan();
      } catch (error) {
        for (const path of created.reverse()) {
          if (fs.isDir(fs.lstat(path).mode)) fs.rmdir(path);
          else fs.unlink(path);
        }
        throw error;
      }
    }

    async function save() {
      if (!db) return;
      try {
        const current = scan();
        const removed = [...previous.keys()].filter(path => !current.has(path));
        const updates = [...current.keys()].filter(path =>
          changed.has(path) || current.get(path) !== previous.get(path));
        if (!updates.length && !removed.length) { changed.clear(); return; }
        await fileTransaction(db, "readwrite", store => {
          const check = store.get(revisionKey);
          check.onsuccess = () => {
            if ((check.result?.revision ?? 0) !== revision) {
              store.transaction.abort();
              return;
            }
            for (const path of removed) store.delete([scope, path]);
            for (const path of updates) {
              const bytes = fs.readFile(root + "/" + path);
              store.put({path, bytes}, [scope, path]);
            }
            store.put({revision: revision + 1}, revisionKey);
          };
        });
        revision++;
        previous = current;
        changed.clear();
      } catch {
        // Keep the live workspace usable. A failed commit leaves the last
        // committed snapshot intact, even when storage is full.
        workspace.storageFailed = true;
        db.close();
        db = null;
      }
    }

    try {
      await restore();
      workspace.save = save;
      // Same-size rewrites can share the original millisecond timestamp.
      workspace.mark = path => changed.add(path.slice(root.length + 1));
    } catch {
      db?.close();
      workspace.storageFailed = true;
    }
  }

  // Account for visible regular files in the initial working directory and
  // its subdirectories. Hidden caches and the interpreter live outside this
  // budget. Never descend through links. Recount from the FS so that Python's
  // own creations, truncations, renames and removals are reflected immediately.
  let workspace;
  function configureFiles(fs, policy) {
    if (workspace) return;
    const root = fs.cwd();
    const limit = Math.floor(policy.totalMiB * 1048576);
    const inside = path => path === root || (path.startsWith(root + "/") &&
      !path.slice(root.length + 1).split("/").some(part => part.startsWith(".")));
    function usage(directory = root, visit) {
      const pending = [directory];
      let total = 0;
      while (pending.length) {
        const dir = pending.pop();
        for (const name of fs.readdir(dir)) {
          if (name.startsWith(".")) continue;
          const path = dir + "/" + name;
          const info = fs.lstat(path);
          if (fs.isDir(info.mode)) pending.push(path);
          else if (fs.isFile(info.mode)) {
            total += info.size;
            visit?.(path, info);
          }
        }
      }
      return total;
    }

    // Emscripten routes ordinary Python writes and file resizing through FS.
    // Guard only growth in this workspace. Writes to stdout and package
    // installation must keep their normal behaviour. 51 is WASI ENOSPC.
    function reserve(extra) {
      if (extra > 0 && usage() + extra > limit) throw new fs.ErrnoError(51);
    }
    function checkSize(node, end) {
      if (!fs.isFile(node.mode)) return;
      const path = fs.getPath(node);
      if (inside(path)) {
        reserve(end - node.usedBytes);
        workspace.mark?.(path);
      }
    }
    const write = fs.write;
    fs.write = function(stream, buffer, offset, length, position, canOwn) {
      if (length && fs.isFile(stream.node.mode)) {
        // Appending (O_APPEND) seeks to the end, even after a manual seek.
        const start = position ?? ((stream.flags & 1024) ? stream.node.usedBytes : stream.position);
        checkSize(stream.node, start + length);
      }
      return write.apply(this, arguments);
    };
    // Newer Emscripten versions share doTruncate between truncate and ftruncate.
    const resize = fs.doTruncate ? "doTruncate" : "truncate";
    const truncate = fs[resize];
    fs[resize] = function(...args) {
      const target = args[args.length - 2];
      const node = typeof target === "string" ? fs.lookupPath(target, {follow: true}).node : target;
      if (node) checkSize(node, args[args.length - 1]);
      return truncate.apply(this, args);
    };
    const rename = fs.rename;
    fs.rename = function(from, to) {
      const source = fs.lookupPath(from).node;
      const parent = fs.lookupPath(to, {parent: true}).node;
      if (source && parent && !inside(fs.getPath(source)) && inside(fs.getPath(parent) + "/" + to.split("/").pop())) {
        const added = fs.isDir(source.mode) ? usage(from) : fs.isFile(source.mode) ? fs.lstat(from).size : 0;
        const replaced = fs.readdir(fs.getPath(parent)).includes(to.split("/").pop()) ? fs.lstat(to) : null;
        reserve(added - (replaced && fs.isFile(replaced.mode) ? replaced.size : 0));
      }
      return rename.apply(this, arguments);
    };
    workspace = {inside, usage, limit};
    if (!policy.persist) return;
    if (!policy.scope) {
      workspace.storageFailed = true;
      return;
    }
    return persistentFiles(fs, policy, root, usage, limit);
  }

  async function transferFiles({action, policy, items}) {
    const fs = api.pyodide().FS;
    if (action === "configure") return configureFiles(fs, policy);
    const {inside, usage, limit} = workspace;
    const cwd = fs.cwd();
    const {extensions, maxMiB} = policy;
    const valid = name => allowedFile(name, extensions);
    const storage = workspace.storageFailed ? {storageFailed: true} : {};
    if (!inside(cwd)) return {error: "outside", ...storage};
    const names = fs.readdir(".");
    function describe(name) {
      if (!valid(name)) return null;
      const {mode, size, ino, mtime} = fs.lstat(name);
      if (!fs.isFile(mode)) return null;
      return {name, size, id: JSON.stringify([cwd, ino, +mtime, size])};
    }
    if (action === "list") return {files: names.sort().map(describe).filter(Boolean), used: usage(), ...storage};
    if (!Array.isArray(items) || !items.length) return {error: "missing"};
    if (items.some(item => !valid(item.name))) return {error: "name"};
    const taken = new Set(names);
    if (action === "import") {
      // Check the entire batch before reading a byte. File objects are
      // structured-cloned into the worker, then read one at a time.
      if (items.some(file => !(file instanceof File) || file.size > maxMiB * 1048576)) return {error: "size"};
      if (usage() + items.reduce((sum, file) => sum + file.size, 0) > limit) return {error: "quota"};
      const added = [];
      try {
        for (const file of items) {
          const dot = file.name.lastIndexOf(".");
          const stem = dot < 0 ? file.name : file.name.slice(0, dot);
          const suffix = file.name.slice(stem.length);
          let name = file.name;
          for (let i = 2; taken.has(name); i++) name = stem + "-" + i + suffix;
          const bytes = new Uint8Array(await file.arrayBuffer());
          fs.writeFile(name, bytes);
          taken.add(name);
          added.push(name);
        }
      } catch (err) {
        for (const name of added) fs.unlink(name);
        throw err;
      }
      await workspace.save?.();
      return {added};
    }
    // Recheck identity after the user's selection, including after a change
    // of directory or replacement of a file by another cell.
    for (const {name, id} of items) {
      if (typeof id !== "string" || !taken.delete(name) || describe(name)?.id !== id) return {error: "missing"};
    }
    if (action === "delete") {
      for (const {name} of items) fs.unlink(name);
      await workspace.save?.();
      return {removed: items.length};
    }
    if (action === "download" && items.length === 1) {
      const {name} = items[0];
      if (fs.lstat(name).size > maxMiB * 1048576) return {error: "size"};
      return fs.readFile(name);
    }
    return {error: "missing"};
  }

  // Keep the library outside the learner's file area and persistence quota.
  let dataInstalled = false;
  function installData({source}) {
    const py = api.pyodide();
    const folder = py.runPython("__import__('sysconfig').get_path('purelib')");
    py.FS.writeFile(folder + "/ctm_data.py", source);
    dataInstalled = true;
  }

  return {
    stage1: INPUT_HOOK,
    commands: {
      installData,
      transferFiles,
      plotEvent,
      prepareCell: async msg => {
        const pyodide = api.pyodide();
        // Also cover edited cells and pages with background preload disabled.
        let imports = msg.code;
        if (dataInstalled && /\bctm_data\b/.test(msg.code)) imports += "\nimport numpy";
        if (dataInstalled && /\.plot\s*\(/.test(msg.code)) imports += "\nimport matplotlib";
        await pyodide.loadPackagesFromImports(imports);
        await ensurePlotSetup(pyodide);
      },
      runCell: (msg) => runCell(msg.code, msg.wantPickle, msg.examOutput, msg.lateNote)
    }
  };
});
`;
