// Local file transfers for interactive cells. All cells share one worker.
// Files stay out of editor text, feedback context, saved work and notebooks.
const fileText = {
  en: {
    title: "Files", open: "Open file", download: "Download file",
    help: "Python on this page can read the copies. Download results before restarting Python or leaving the page.",
    ready: "Waiting for Python…", busy: "Transferring…", added: "Available in Python",
    empty: "No matching files yet", name: "Choose a file with a plain name and an allowed extension.",
    allowed: "Allowed extensions", size: "MiB per file",
    tooLarge: "File too large.", missing: "This file is no longer available.",
    failed: "Could not transfer the file. Try again."
  },
  nb: {
    title: "Filer", open: "Åpne fil", download: "Last ned fil",
    help: "Python på denne siden kan lese kopiene. Last ned resultatene før du starter Python på nytt eller forlater siden.",
    ready: "Venter på Python …", busy: "Overfører …", added: "Tilgjengelig i Python",
    empty: "Ingen passende filer ennå", name: "Velg en fil med et enkelt navn og en tillatt filtype.",
    allowed: "Tillatte filtyper", size: "MiB per fil",
    tooLarge: "Filen er for stor.", missing: "Filen er ikke lenger tilgjengelig.",
    failed: "Kunne ikke overføre filen. Prøv igjen."
  },
  de: {
    title: "Dateien", open: "Datei öffnen", download: "Datei herunterladen",
    help: "Python auf dieser Seite kann die Kopien lesen. Lade Ergebnisse vor dem Neustart von Python oder dem Verlassen der Seite herunter.",
    ready: "Warte auf Python …", busy: "Übertragung …", added: "In Python verfügbar",
    empty: "Noch keine passenden Dateien", name: "Wähle eine Datei mit einfachem Namen und erlaubter Endung.",
    allowed: "Erlaubte Endungen", size: "MiB pro Datei",
    tooLarge: "Datei zu groß.", missing: "Die Datei ist nicht mehr verfügbar.",
    failed: "Übertragung fehlgeschlagen. Versuche es erneut."
  },
  sv: {
    title: "Filer", open: "Öppna fil", download: "Ladda ner fil",
    help: "Python på den här sidan kan läsa kopiorna. Ladda ner resultaten innan du startar om Python eller lämnar sidan.",
    ready: "Väntar på Python …", busy: "Överför …", added: "Tillgänglig i Python",
    empty: "Inga matchande filer ännu", name: "Välj en fil med ett enkelt namn och en tillåten filändelse.",
    allowed: "Tillåtna filändelser", size: "MiB per fil",
    tooLarge: "Filen är för stor.", missing: "Filen är inte längre tillgänglig.",
    failed: "Det gick inte att överföra filen. Försök igen."
  },
  da: {
    title: "Filer", open: "Åbn fil", download: "Hent fil",
    help: "Python på denne side kan læse kopierne. Hent resultaterne, før du genstarter Python eller forlader siden.",
    ready: "Venter på Python …", busy: "Overfører …", added: "Tilgængelig i Python",
    empty: "Ingen matchende filer endnu", name: "Vælg en fil med et enkelt navn og en tilladt filtype.",
    allowed: "Tilladte filtyper", size: "MiB pr. fil",
    tooLarge: "Filen er for stor.", missing: "Filen er ikke længere tilgængelig.",
    failed: "Kunne ikke overføre filen. Prøv igen."
  }
};

globalThis.qpyodideFilePanel = function (policy) {
  const t = fileText[globalThis.qpyodideLang] || fileText.en;
  const panel = document.createElement("details");
  panel.className = "qpyodide-files ai-feedback-ignore";
  const summary = document.createElement("summary");
  summary.textContent = t.title;
  const help = document.createElement("div");
  help.textContent = t.help;
  const picker = document.createElement("input");
  picker.type = "file";
  const suffixes = policy.extensions?.map(ext => "." + ext);
  if (suffixes) picker.accept = suffixes.join(",");
  const limit = policy.maxMiB + " " + t.size;
  const sizeError = t.tooLarge + " " + limit;
  const rules = document.createElement("div");
  rules.textContent = (suffixes ? t.allowed + ": " + suffixes.join(", ") + " · " : "") + limit;
  picker.hidden = true;
  const controls = document.createElement("div");
  controls.className = "qpyodide-files-controls";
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
  panel.append(summary, help, rules, controls, status);

  let epoch = 0, busy = false, revision = 0;
  function update() {
    open.disabled = busy || !globalThis.qpyodideStartupPhaseDone;
    files.disabled = download.disabled = open.disabled || !files.value;
  }
  async function refresh() {
    if (!panel.open || !globalThis.qpyodideStartupPhaseDone) return;
    const ticket = ++revision;
    try {
      const names = await (await qpyodideReady).transferFiles("list", policy);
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
    if (file && suffixes && !suffixes.some(suffix => file.name.toLowerCase().endsWith(suffix))) {
      status.textContent = t.name;
      return;
    }
    if (file && file.size > policy.maxMiB * 1024 * 1024) {
      status.textContent = sizeError;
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
      const result = await worker.transferFiles(action, policy, name, bytes);
      if (epoch !== start) return;
      if (result.error) {
        status.textContent = result.error === "size" ? sizeError : t[result.error] || t.failed;
        refresh();
      } else if (file) {
        status.textContent = t.added + ": " + result.name;
        window.dispatchEvent(new Event("qpyodide-files-changed"));
      } else {
        const link = document.createElement("a");
        const url = URL.createObjectURL(new Blob([result], {type: "application/octet-stream"}));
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
