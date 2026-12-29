// Local CSV transfers for interactive cells. All cells share one worker.
// Files stay out of editor text, feedback context, saved work and notebooks.
const csvText = {
  en: {
    title: "CSV files", open: "Open CSV", download: "Download CSV",
    help: "Python on this page can read the copies. Download results before restarting Python or leaving the page.",
    ready: "Waiting for Python…", busy: "Transferring…", added: "Available in Python",
    empty: "No CSV files yet", name: "Choose a .csv file with a plain filename.",
    size: "The limit is 10 MiB per file.", missing: "This file is no longer available.",
    failed: "Could not transfer the file. Try again."
  },
  nb: {
    title: "CSV-filer", open: "Åpne CSV", download: "Last ned CSV",
    help: "Python på denne siden kan lese kopiene. Last ned resultatene før du starter Python på nytt eller forlater siden.",
    ready: "Venter på Python …", busy: "Overfører …", added: "Tilgjengelig i Python",
    empty: "Ingen CSV-filer ennå", name: "Velg en .csv-fil med et enkelt filnavn.",
    size: "Grensen er 10 MiB per fil.", missing: "Filen er ikke lenger tilgjengelig.",
    failed: "Kunne ikke overføre filen. Prøv igjen."
  },
  de: {
    title: "CSV-Dateien", open: "CSV öffnen", download: "CSV herunterladen",
    help: "Python auf dieser Seite kann die Kopien lesen. Lade Ergebnisse vor dem Neustart von Python oder dem Verlassen der Seite herunter.",
    ready: "Warte auf Python …", busy: "Übertragung …", added: "In Python verfügbar",
    empty: "Noch keine CSV-Dateien", name: "Wähle eine .csv-Datei mit einem einfachen Dateinamen.",
    size: "Die Grenze liegt bei 10 MiB pro Datei.", missing: "Die Datei ist nicht mehr verfügbar.",
    failed: "Übertragung fehlgeschlagen. Versuche es erneut."
  },
  sv: {
    title: "CSV-filer", open: "Öppna CSV", download: "Ladda ner CSV",
    help: "Python på den här sidan kan läsa kopiorna. Ladda ner resultaten innan du startar om Python eller lämnar sidan.",
    ready: "Väntar på Python …", busy: "Överför …", added: "Tillgänglig i Python",
    empty: "Inga CSV-filer ännu", name: "Välj en .csv-fil med ett enkelt filnamn.",
    size: "Gränsen är 10 MiB per fil.", missing: "Filen är inte längre tillgänglig.",
    failed: "Det gick inte att överföra filen. Försök igen."
  },
  da: {
    title: "CSV-filer", open: "Åbn CSV", download: "Hent CSV",
    help: "Python på denne side kan læse kopierne. Hent resultaterne, før du genstarter Python eller forlader siden.",
    ready: "Venter på Python …", busy: "Overfører …", added: "Tilgængelig i Python",
    empty: "Ingen CSV-filer endnu", name: "Vælg en .csv-fil med et enkelt filnavn.",
    size: "Grænsen er 10 MiB pr. fil.", missing: "Filen er ikke længere tilgængelig.",
    failed: "Kunne ikke overføre filen. Prøv igen."
  }
};

globalThis.qpyodideCsvPanel = function () {
  const t = csvText[globalThis.qpyodideLang] || csvText.en;
  const panel = document.createElement("details");
  panel.className = "qpyodide-csv ai-feedback-ignore";
  const summary = document.createElement("summary");
  summary.textContent = t.title;
  const help = document.createElement("div");
  help.textContent = t.help;
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".csv";
  picker.hidden = true;
  const controls = document.createElement("div");
  controls.className = "qpyodide-csv-controls";
  const open = document.createElement("button");
  const download = document.createElement("button");
  for (const button of [open, download]) {
    button.className = "btn btn-outline-secondary btn-sm";
    button.type = "button";
  }
  open.textContent = t.open;
  download.textContent = t.download;
  const files = document.createElement("select");
  files.setAttribute("aria-label", t.title);
  const status = document.createElement("div");
  status.setAttribute("role", "status");
  controls.append(open, picker, files, download);
  panel.append(summary, help, controls, status);

  let epoch = 0, busy = false, revision = 0;
  function update() {
    open.disabled = busy || !globalThis.qpyodideStartupPhaseDone;
    files.disabled = download.disabled = open.disabled || !files.value;
  }
  async function refresh() {
    if (!panel.open || !globalThis.qpyodideStartupPhaseDone) return;
    const ticket = ++revision;
    try {
      const names = await (await qpyodideReady).csvFiles("list");
      if (ticket !== revision) return;
      const previous = new Set(Array.from(files.options, option => option.value));
      const added = names.filter(name => !previous.has(name));
      const selected = added.length === 1 ? added[0] : files.value;
      files.replaceChildren();
      if (!names.length) files.add(new Option(t.empty, ""));
      for (const name of names) files.add(new Option(name, name));
      if (names.includes(selected)) files.value = selected;
      update();
    } catch {
      if (ticket === revision) status.textContent = t.failed;
    }
  }
  function reset() {
    epoch++;
    revision++;
    busy = false;
    files.replaceChildren();
    picker.value = "";
    status.textContent = globalThis.qpyodideStartupPhaseDone ? "" : t.ready;
    update();
    refresh();
  }
  async function transfer(action, file) {
    if (busy || !globalThis.qpyodideStartupPhaseDone) return;
    if (file && file.size > 10 * 1024 * 1024) {
      status.textContent = t.size;
      return;
    }
    const start = epoch;
    const name = file ? file.name : files.value;
    busy = true;
    update();
    status.textContent = t.busy;
    try {
      const worker = await qpyodideReady;
      const bytes = file ? new Uint8Array(await file.arrayBuffer()) : undefined;
      if (epoch !== start) return;
      const result = await worker.csvFiles(action, name, bytes);
      if (epoch !== start) return;
      if (result.error) {
        status.textContent = t[result.error] || t.failed;
        refresh();
      } else if (file) {
        status.textContent = t.added + ": " + result.name;
        window.dispatchEvent(new Event("qpyodide-files-changed"));
      } else {
        const link = document.createElement("a");
        const url = URL.createObjectURL(new Blob([result.bytes], {type: "text/csv"}));
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = "";
      }
    } catch {
      if (epoch === start) status.textContent = t.failed;
    } finally {
      if (epoch === start) {
        busy = false;
        update();
      }
    }
  }

  open.onclick = () => picker.click();
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = "";
    if (file) transfer("import", file);
  };
  download.onclick = () => transfer("download");
  panel.addEventListener("toggle", refresh);
  window.addEventListener("qpyodide-files-changed", refresh);
  window.addEventListener("qpyodide-runtime-restart", reset);
  window.addEventListener("qpyodide-startup-done", reset);
  reset();
  return panel;
};
