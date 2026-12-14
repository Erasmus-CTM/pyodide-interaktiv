// qpyodide-locale.js – the UI text of this extension, in the page's language
//
// The strings are ctm-libs' catalogue pyodide-interaktiv (a classic head
// script, CTMLocales); globalThis.qpyodideLang comes from the settings
// script. The first module of the page: every later module reads QP_L.<key>
// and QP_L.engineFailed(message), QP_L.setupFailed(message).
globalThis.QP_L = {...CTMLocales.table("pyodide-interaktiv", globalThis.qpyodideLang)};

// lateLoaded: the note under a cell's traceback when the worker loaded a package
// the cell imports in a way the page's code did not show (preload-packages
// "auto"); {names} is the module. The catalogue's own text wins once it has one.
// Languages of the catalogue (nn is nb); another language gets English.
globalThis.QP_L.lateLoaded = globalThis.QP_L.lateLoaded || ({
  en: "Note: the package for \u201C{names}\u201D was loaded just now. Run the cell again.",
  de: "Hinweis: Das Paket f\u00FCr \u201E{names}\u201C wurde soeben nachgeladen. F\u00FChre die Zelle noch einmal aus.",
  nb: "Merknad: Pakken for \u00AB{names}\u00BB ble nettopp lastet inn. Kj\u00F8r cellen p\u00E5 nytt.",
  sv: "Observera: Paketet f\u00F6r \u201D{names}\u201D har just laddats. K\u00F6r cellen igen.",
  da: "Bem\u00E6rk: Pakken til \u00BB{names}\u00AB er netop indl\u00E6st. K\u00F8r cellen igen.",
})[globalThis.qpyodideLang] || "Note: the package for \u201C{names}\u201D was loaded just now. Run the cell again.";
