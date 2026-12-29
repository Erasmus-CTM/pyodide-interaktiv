// qpyodide-document-engine-initialization.js – start Python for this page
//
// Python runs in ctm-libs' worker (runtime/pyodide-worker.js, CTMWorker; one
// implementation for every CTM component), with this extension's part as its
// plugin (qpyodide-worker-plugin.js: runCell, the input() prompt, the plots).
// The page stays fully responsive during execution.
//
// Start-up in two stages (D2): the interpreter first, then the extra packages
// in the background, without getting in the way of other components' checks.
// This extension's cells wait for both: Run buttons, the "ready" status and
// the startup cells follow the second stage, so the learner sees what she saw
// before. Which packages (pyodide: preload-packages): "auto", the default,
// pyodide_http and micropip and, from the page's list (ctm.python, which the
// page worker reads), the packages the page's code imports; true, pyodide_http,
// micropip and matplotlib; false, none. Readiness follows the second stage in
// every case.
//
// Global interfaces for other modules/extensions (set by CTMWorker):
//   qpyodideReady    – Promise that resolves with the Pyodide proxy (the
//                      interpreter is ready; other components' checks run)
//   qpyodideInstance – alias for the same Promise (compatibility, used
//                      e.g. by Erasmus-CTM/py-exercise)
//   mainPyodide      – the proxy (set once the interpreter is ready);
//                      offers runPythonAsync, loadPackagesFromImports,
//                      loadPackage, globals.set, and toPy as RPC variants
// and of this extension:
//   qpyodideCellsReady – true while this extension's cells may run (the
//                      second stage is done, or failed: then cells run
//                      without the extra packages); event "qpyodide-cells-ready"

globalThis.qpyodideCellsReady = false;

// A restart replaces a start: its follower stops, the new start's takes over
// (CTMWorker rejects the old start and its whenSetup with error.restarted).
const qpyodideRestarted = (err) => !!(err && err.restarted);

// The extra packages could not be loaded: the status line says so and offers
// Retry, which repeats the missing steps without restarting Python. The
// reason is short (the package and the status); the console has the details.
// A restart during Retry is no failure: the new start's follower takes over.
function qpyodideShowSetupFailed(proxy, err) {
  const text = document.createElement("span");
  text.textContent = QP_L.setupFailed(String((err && err.message) || err));
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "btn btn-default qpyodide-button qpyodide-button-retry";
  retry.textContent = QP_L.setupRetry;
  retry.addEventListener("click", () => {
    const focused = document.activeElement === retry;
    qpyodideUpdateStatusHeaderSpinner(QP_L.workerInitPackages);
    // The spinner replaces Retry. Keep keyboard focus on the persistent
    // status paragraph and let Tab reach another Retry if setup fails again.
    if (focused) {
      qpyodideStartupMessage.tabIndex = -1;
      qpyodideStartupMessage.focus();
    }
    proxy.retrySetup().then(
      () => qpyodideUpdateStatusHeader(QP_L.engineReady),
      (again) => {
        if (qpyodideRestarted(again)) return;
        console.warn("qpyodide: the extra packages could not be loaded", again);
        qpyodideShowSetupFailed(proxy, again);
      });
  });
  qpyodideStartupMessage.replaceChildren(text, " ", retry);
}

// Follows one start of the worker (the page's first, and each restart).
async function qpyodideFollowWorker(started, afterRestart) {
  globalThis.qpyodideCellsReady = false;
  // After a restart, Run waits for the new start, as on the first load.
  if (afterRestart) qpyodideSetInteractiveButtonState(QP_L.runLoading, false);
  const timerStart = performance.now();

  let proxy;
  try {
    proxy = await started;
    const data = document.getElementById("qpyodide-data");
    if (data) await proxy.installData(JSON.parse(data.textContent));
    const panels = globalThis.qpyodideCellDetails?.map(cell => cell.options?.files).filter(Boolean);
    if (panels?.length) {
      const policy = {...panels[0]};
      if (policy.persist) {
        // A legacy CSV panel may precede a less restrictive general panel.
        policy.extensions = panels.every(p => p.extensions)
          ? [...new Set(panels.flatMap(p => p.extensions))] : undefined;
        try {
          const manifest = document.getElementById("ctm-store-manifest");
          const course = manifest && JSON.parse(manifest.textContent).course;
          policy.scope = JSON.stringify([course || "", location.pathname]);
        } catch {
          // An unreadable manifest must not put files into another course.
          policy.scope = null;
        }
      }
      await proxy.transferFiles("configure", policy);
    }
  } catch (err) {
    if (!qpyodideRestarted(err)) qpyodideUpdateStatusHeader(QP_L.engineFailed(err.message));
    return;
  }

  let failure = null;
  try {
    await proxy.whenSetup;
  } catch (err) {
    if (qpyodideRestarted(err)) return;
    if (err && err.workerFailed) {
      qpyodideSetInteractiveButtonState(QP_L.runLoading, false);
      qpyodideUpdateStatusHeader(QP_L.engineFailed(err.message));
      return;
    }
    failure = err;
    console.warn("qpyodide: the extra packages could not be loaded", err);
  }

  // The cells run either way: code without matplotlib works, and a cell that
  // imports it shows the error in its output.
  globalThis.qpyodideCellsReady = true;
  qpyodideSetInteractiveButtonState(QP_L.runLabel, true);
  if (failure) {
    qpyodideShowSetupFailed(proxy, failure);
  } else {
    qpyodideUpdateStatusHeader(QP_L.engineReady);
  }

  const elapsed = (performance.now() - timerStart) / 1000;
  console.log(`qpyodide: Pyodide worker ready after ${elapsed.toFixed(1)}s`);
  window.dispatchEvent(new Event("qpyodide-cells-ready"));

  if (afterRestart) {
    await globalThis.qpyodideCellContainer?.runStartupCells();
  }
}

// The second stage's packages for preload-packages "auto" (the default), true
// and false (see qpyodide-document-settings.js). A page whose settings predate
// "auto" has true or false and keeps its meaning.
function qpyodideBackground() {
  const mode = globalThis.qpyodidePreloadPackages;
  if (mode === false) return {};
  return {
    packages: mode === "auto" ? ["pyodide_http", "micropip"] : ["pyodide_http", "micropip", "matplotlib"],
    // Shim requests/urllib3 (synchronous XHR is allowed in the worker)
    run: "import pyodide_http\npyodide_http.patch_all()"
  };
}

function qpyodideStartWorker() {
  const script = document.querySelector?.('script[src$="/qpyodide-document-engine-initialization.js"]');
  const pluginURLs = script ? [new URL('qpyodide-worker-module.js', script.src).href] : [];

  return CTMWorker.page({
  indexURL: qpyodideCustomizedPyodideOptions.indexURL,
  // MPLBACKEND: a check that imports matplotlib before the plot setup gets
  // the backend the plot setup would set.
  env: { ...qpyodideCustomizedPyodideOptions.env, MPLBACKEND: "AGG" },
  packages: qpyodideSetupPythonPackages ? qpyodideInstallPythonPackagesList : [],
  background: qpyodideBackground(),
  // The page's list of packages (ctm.python): only in auto. This extension's own
  // packages (its cells' imports) are stage 2, which its Run buttons wait for;
  // the packages other components named load after that, in the background.
  // true keeps its fixed set (pyodide_http, micropip, matplotlib) and false is a
  // plain Python IDE: neither reads the list. The settings script sets the same
  // as the page-wide globalThis.__ctmPagePackages, which a component that starts
  // the worker earlier cannot override.
  pagePackages: globalThis.qpyodidePreloadPackages === "auto" ? "pyodide-interaktiv" : false,
  pluginURLs,
  plugin: pluginURLs.length ? undefined : QPYODIDE_WORKER_PLUGIN,
  examOutput: globalThis.qpyodideExamOutput === true,
  stopAfter: globalThis.qpyodideStopAfter || 20,
  showStatus: globalThis.qpyodideShowStartupMessage !== false,
  commands: { installData: ["source"], transferFiles: ["action", "policy", "items"], plotEvent: ["action", "payload"], prepareCell: ["code"], runCell: ["code", "wantPickle", "examOutput", "lateNote"] },
  // Translated status texts for the worker (it doesn't know QP_L)
  messages: {
    loading:       QP_L.workerLoading,
    initPackages:  QP_L.workerInitPackages,
    extraPackages: QP_L.workerExtraPackages
  },
  // The page toolbar must stop the same run as the cell button.
  stopActive: () => {
    if (!globalThis.qpyodideCancelActive) return false;
    globalThis.qpyodideCancelActive();
    return true;
  },
  // The terminal reports Stop. A run must never replace setup's Retry
  // button (or Ready) with a permanent loading indicator.
  onStatus: (text, detail) => {
    if (!detail?.stopState) qpyodideUpdateStatusHeaderSpinner(text);
  },
  onFailure: (error) => {
    globalThis.qpyodideCellsReady = false;
    qpyodideSetInteractiveButtonState(QP_L.runLoading, false);
    qpyodideUpdateStatusHeader(QP_L.engineFailed(error.message));
  },
  onRestart: (again) => {
    qpyodideFollowWorker(again, true).catch((err) => console.error("qpyodide: restart failed", err));
  },
  publish: true
  });
}
// Publish before any async wait so other components reuse this worker's
// promise instead of starting a fallback interpreter. COI can reload the
// initial document without starting packages or authored startup cells there.
const qpyodideStarted = globalThis.qpyodideCoiCanStart
  ? qpyodideStartWorker()
  : globalThis.qpyodideCoiSettled.then(qpyodideStartWorker);
if (!globalThis.qpyodideCoiCanStart) {
  globalThis.qpyodideReady = globalThis.qpyodideInstance = qpyodideStarted;
  globalThis._qpyodideGetInstance = () => globalThis.qpyodideInstance;
}
qpyodideFollowWorker(qpyodideStarted, false)
  .catch((err) => console.error("qpyodide: start-up failed", err));
