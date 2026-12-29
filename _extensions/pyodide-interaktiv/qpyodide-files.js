// Local file transfers for interactive cells. All cells share one worker.
// Files stay out of editor text, feedback context, saved work and notebooks.
const fileText = {
  en: {
    persistent: "Python on this page can read the copies. Files within the limits below are saved in this browser across reloads and Python restarts. Delete saved copies on shared devices.",
    temporary: "Changes are temporary. Download your work before reloading or restarting Python.",
    title: "Files", open: "Open files", download: "Download file",
    drop: "Drop files here", all: "Select all", zip: "Download ZIP", remove: "Delete",
    confirm: "Delete the selected copies from Python?", removed: "Deleted", used: "Storage used",
    quota: "Not enough space. Delete files or choose fewer.", outside: "Return to the working folder to manage files.",
    help: "Python on this page can read the copies. Download results before restarting Python or leaving the page.",
    ready: "Waiting for Python…", busy: "Transferring…", added: "Available in Python",
    empty: "No matching files yet", name: "Choose a file with a plain name and an allowed extension.",
    allowed: "Allowed extensions", size: "MiB per file",
    tooLarge: "File too large.", missing: "This file is no longer available.",
    failed: "Could not transfer the file. Try again."
  },
  nb: {
    persistent: "Python på denne siden kan lese kopiene. Filer innenfor grensene nedenfor lagres i denne nettleseren og beholdes ved ny innlasting og omstart av Python. Slett kopiene på delte maskiner.",
    temporary: "Endringene er midlertidige. Last ned arbeidet før du laster siden på nytt eller starter Python på nytt.",
    title: "Filer", open: "Åpne filer", download: "Last ned fil",
    drop: "Slipp filer her", all: "Velg alle", zip: "Last ned ZIP", remove: "Slett",
    confirm: "Slette de valgte kopiene i Python?", removed: "Slettet", used: "Brukt plass",
    quota: "Ikke nok plass. Slett filer eller velg færre.", outside: "Gå tilbake til arbeidsmappen for å se filene.",
    help: "Python på denne siden kan lese kopiene. Last ned resultatene før du starter Python på nytt eller forlater siden.",
    ready: "Venter på Python …", busy: "Overfører …", added: "Tilgjengelig i Python",
    empty: "Ingen passende filer ennå", name: "Velg en fil med et enkelt navn og en tillatt filtype.",
    allowed: "Tillatte filtyper", size: "MiB per fil",
    tooLarge: "Filen er for stor.", missing: "Filen er ikke lenger tilgjengelig.",
    failed: "Kunne ikke overføre filen. Prøv igjen."
  },
  de: {
    persistent: "Python auf dieser Seite kann die Kopien lesen. Dateien innerhalb der folgenden Grenzen bleiben in diesem Browser auch nach dem Neuladen und dem Neustart von Python gespeichert. Lösche die Kopien auf gemeinsam genutzten Geräten.",
    temporary: "Änderungen sind vorübergehend. Lade die Dateien vor dem Neuladen oder einem Python-Neustart herunter.",
    title: "Dateien", open: "Dateien öffnen", download: "Datei herunterladen",
    drop: "Dateien hier ablegen", all: "Alle auswählen", zip: "ZIP herunterladen", remove: "Löschen",
    confirm: "Ausgewählte Kopien in Python löschen?", removed: "Gelöscht", used: "Belegter Speicher",
    quota: "Nicht genug Platz. Lösche Dateien oder wähle weniger aus.", outside: "Kehre zum Arbeitsordner zurück, um Dateien zu verwalten.",
    help: "Python auf dieser Seite kann die Kopien lesen. Lade Ergebnisse vor dem Neustart von Python oder dem Verlassen der Seite herunter.",
    ready: "Warte auf Python …", busy: "Übertragung …", added: "In Python verfügbar",
    empty: "Noch keine passenden Dateien", name: "Wähle eine Datei mit einfachem Namen und erlaubter Endung.",
    allowed: "Erlaubte Endungen", size: "MiB pro Datei",
    tooLarge: "Datei zu groß.", missing: "Die Datei ist nicht mehr verfügbar.",
    failed: "Übertragung fehlgeschlagen. Versuche es erneut."
  },
  sv: {
    persistent: "Python på den här sidan kan läsa kopiorna. Filer inom gränserna nedan sparas i den här webbläsaren även när du laddar om sidan eller startar om Python. Ta bort kopiorna på delade enheter.",
    temporary: "Ändringarna är tillfälliga. Ladda ner ditt arbete innan du laddar om sidan eller startar om Python.",
    title: "Filer", open: "Öppna filer", download: "Ladda ner fil",
    drop: "Släpp filer här", all: "Välj alla", zip: "Ladda ner ZIP", remove: "Ta bort",
    confirm: "Ta bort de valda kopiorna i Python?", removed: "Borttagna", used: "Använt utrymme",
    quota: "Otillräckligt utrymme. Ta bort filer eller välj färre.", outside: "Gå tillbaka till arbetsmappen för att hantera filer.",
    help: "Python på den här sidan kan läsa kopiorna. Ladda ner resultaten innan du startar om Python eller lämnar sidan.",
    ready: "Väntar på Python …", busy: "Överför …", added: "Tillgänglig i Python",
    empty: "Inga matchande filer ännu", name: "Välj en fil med ett enkelt namn och en tillåten filändelse.",
    allowed: "Tillåtna filändelser", size: "MiB per fil",
    tooLarge: "Filen är för stor.", missing: "Filen är inte längre tillgänglig.",
    failed: "Det gick inte att överföra filen. Försök igen."
  },
  da: {
    persistent: "Python på denne side kan læse kopierne. Filer inden for grænserne nedenfor gemmes i denne browser, også når du genindlæser siden eller genstarter Python. Slet kopierne på delte enheder.",
    temporary: "Ændringerne er midlertidige. Hent dit arbejde, før du genindlæser siden eller genstarter Python.",
    title: "Filer", open: "Åbn filer", download: "Hent fil",
    drop: "Slip filer her", all: "Vælg alle", zip: "Hent ZIP", remove: "Slet",
    confirm: "Slet de valgte kopier i Python?", removed: "Slettet", used: "Brugt plads",
    quota: "Ikke nok plads. Slet filer eller vælg færre.", outside: "Gå tilbage til arbejdsmappen for at håndtere filer.",
    help: "Python på denne side kan læse kopierne. Hent resultaterne, før du genstarter Python eller forlader siden.",
    ready: "Venter på Python …", busy: "Overfører …", added: "Tilgængelig i Python",
    empty: "Ingen matchende filer endnu", name: "Vælg en fil med et enkelt navn og en tilladt filtype.",
    allowed: "Tilladte filtyper", size: "MiB pr. fil",
    tooLarge: "Filen er for stor.", missing: "Filen er ikke længere tilgængelig.",
    failed: "Kunne ikke overføre filen. Prøv igen."
  }
};

// A flat ZIP (STORE, UTF-8) needs no dependency or second copy in Python's
// filesystem. Build the Blob one entry at a time so no worker response
// exceeds the single-file message budget, even for a larger archive.
function qpyodideZip() {
  const table = Uint32Array.from({length: 256}, (_, crc) => {
    for (let i = 0; i < 8; ++i) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    return crc;
  });
  const entries = [], directory = [];
  let offset = 0, directorySize = 0;
  return {
    add(name, bytes) {
      const filename = new TextEncoder().encode(name);
      let crc = 0xffffffff;
      for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(6, 0x0800, true); // UTF-8
      header.setUint16(12, 33, true); // 1980-01-01 (earliest DOS date)
      header.setUint32(14, ~crc, true);
      header.setUint32(18, bytes.length, true);
      header.setUint32(22, bytes.length, true);
      header.setUint16(26, filename.length, true);
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
      central.setUint32(42, offset, true);
      directorySize += central.byteLength + filename.length;
      offset += header.byteLength + filename.length + bytes.length;
      if (filename.length > 65535 || entries.length >= 65534 || offset + directorySize >= 0xffffffff) {
        throw new RangeError("ZIP64 required");
      }
      entries.push(new Blob([header, filename, bytes]));
      directory.push(central, filename);
    },
    finish() {
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true);
      end.setUint16(8, entries.length, true);
      end.setUint16(10, entries.length, true);
      end.setUint32(12, directorySize, true);
      end.setUint32(16, offset, true);
      return new Blob([...entries, ...directory, end], {type: "application/zip"});
    }
  };
}

globalThis.qpyodideFilePanel = function (policy) {
  const t = fileText[globalThis.qpyodideLang] || fileText.en;
  const element = (tag, text = "", className = "") => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };
  const button = (text, style = "secondary") => {
    const b = element("button", text, "btn btn-outline-" + style + " btn-sm");
    b.type = "button";
    return b;
  };
  const box = () => {
    const input = element("input");
    input.type = "checkbox";
    return input;
  };
  const formatSize = bytes => {
    if (bytes < 1024) return bytes + " B";
    const mib = bytes >= 1048576;
    return (bytes / (mib ? 1048576 : 1024)).toLocaleString(globalThis.qpyodideLang,
      {maximumFractionDigits: 2}) + (mib ? " MiB" : " KiB");
  };
  const panel = element("details", "", "qpyodide-files ai-feedback-ignore");
  const picker = element("input");
  picker.type = "file";
  picker.multiple = true;
  picker.hidden = true;
  const suffixes = policy.extensions?.map(ext => "." + ext);
  if (suffixes) picker.accept = suffixes.join(",");
  const limit = policy.maxMiB + " " + t.size;
  const rules = (suffixes ? t.allowed + ": " + suffixes.join(", ") + " · " : "") + limit;
  const drop = element("div", "", "qpyodide-files-drop");
  const open = button(t.open);
  drop.append(open, picker, element("span", t.drop));
  const usage = element("div", "", "qpyodide-files-usage");
  const meter = element("meter");
  meter.setAttribute("aria-label", t.used);
  meter.max = Math.floor(policy.totalMiB * 1048576);
  const label = element("span");
  usage.append(label, meter);
  const all = box();
  const selectAll = element("label");
  selectAll.append(all, " " + t.all);
  const list = element("div", "", "qpyodide-files-list");
  const actions = element("div", "", "qpyodide-files-controls");
  const download = button(t.download, "primary");
  const remove = button(t.remove, "danger");
  actions.append(download, remove);
  const status = element("div");
  status.setAttribute("role", "status");
  const summary = element("summary", t.title);
  const help = element("div", policy.persist ? t.persistent : t.help);
  const warning = element("span");
  warning.setAttribute("role", "alert");
  if (policy.persist) summary.append(warning);
  panel.append(summary, help, drop, element("div", rules),
    usage, selectAll, list, actions, status);

  let epoch = 0, busy = false, revision = 0, rows = [], outside = false;
  const selected = () => rows.filter(row => row.input.checked).map(row => row.file);
  function update() {
    const count = selected().length;
    open.disabled = busy || outside || !globalThis.qpyodideStartupPhaseDone;
    selectAll.hidden = rows.length < 2;
    all.disabled = open.disabled;
    all.checked = count > 0 && count === rows.length;
    all.indeterminate = count > 0 && count < rows.length;
    for (const {input} of rows) input.disabled = open.disabled;
    download.disabled = remove.disabled = open.disabled || !count;
    download.textContent = count > 1 ? t.zip + " (" + count + ")" : t.download;
  }
  function render(files, used) {
    const checked = new Set(selected().map(file => file.id));
    rows = [];
    list.replaceChildren();
    if (!files.length) list.textContent = outside ? t.outside : t.empty;
    for (const file of files) {
      const row = element("label");
      const input = box();
      input.value = file.name;
      input.checked = checked.has(file.id);
      input.setAttribute("aria-label", file.name);
      row.append(input, element("bdi", file.name), element("span", formatSize(file.size)));
      list.append(row);
      rows.push({input, file});
    }
    meter.value = used;
    label.textContent = t.used + ": " + formatSize(used) + " / " + formatSize(meter.max);
    usage.hidden = outside;
    update();
  }
  async function refresh() {
    if ((!panel.open && !policy.persist) || !globalThis.qpyodideStartupPhaseDone) return;
    const ticket = ++revision;
    try {
      const result = await (await qpyodideReady).transferFiles("list", policy);
      if (ticket !== revision) return;
      // A save can fail while the panel is folded, including after a run.
      if (policy.persist) {
        warning.textContent = result.storageFailed ? " — " + t.temporary : "";
        help.textContent = result.storageFailed ? t.help : t.persistent;
      }
      outside = result.error === "outside";
      render(result.files || [], result.used || 0);
    } catch {
      if (ticket === revision) status.textContent = t.failed;
    }
  }
  function reset() {
    epoch++;
    revision++;
    busy = outside = false;
    picker.value = "";
    status.textContent = globalThis.qpyodideStartupPhaseDone ? "" : t.ready;
    render([], 0);
    refresh();
  }
  function save(blob, name) {
    const link = element("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function transfer(action, items) {
    if (open.disabled || !items.length) return;
    if (action === "import" && suffixes && items.some(file =>
      !suffixes.some(suffix => file.name.toLowerCase().endsWith(suffix)))) {
      status.textContent = t.name;
      return;
    }
    if (action !== "delete" && items.some(file => file.size > policy.maxMiB * 1048576)) {
      status.textContent = t.tooLarge + " " + limit;
      return;
    }
    const names = items.map(file => file.name).join("\n");
    if (action === "delete" && !window.confirm(t.confirm + "\n\n" + names)) return;
    const start = epoch;
    busy = true;
    update();
    status.textContent = t.busy;
    try {
      const worker = await qpyodideReady;
      if (start !== epoch) return;
      if (action === "download") {
        const zip = items.length > 1 ? qpyodideZip() : null;
        for (const file of items) {
          const bytes = await worker.transferFiles(action, policy, [file]);
          if (start !== epoch) return;
          if (bytes.error) {
            status.textContent = t[bytes.error] || t.failed;
            refresh();
            return;
          }
          if (zip) zip.add(file.name, bytes);
          else save(new Blob([bytes], {type: "application/octet-stream"}), file.name);
        }
        if (zip) save(zip.finish(), "files.zip");
        status.textContent = "";
      } else {
        const result = await worker.transferFiles(action, policy, items);
        if (epoch !== start) return;
        if (result.error) {
          status.textContent = t[result.error] || t.failed;
          refresh();
          return;
        }
        status.textContent = result.added ? t.added + ": " + result.added.join(", ") :
          t.removed + ": " + result.removed;
        window.dispatchEvent(new Event("qpyodide-files-changed"));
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
    const files = Array.from(picker.files);
    picker.value = "";
    transfer("import", files);
  };
  panel.ondragover = event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = open.disabled ? "none" : "copy";
    drop.classList.toggle("is-over", !open.disabled);
  };
  panel.ondragleave = event => {
    if (!panel.contains(event.relatedTarget)) drop.classList.remove("is-over");
  };
  panel.ondrop = event => {
    event.preventDefault();
    drop.classList.remove("is-over");
    transfer("import", Array.from(event.dataTransfer.files));
  };
  all.onchange = () => {
    for (const {input} of rows) input.checked = all.checked;
    update();
  };
  list.onchange = update;
  download.onclick = () => transfer("download", selected());
  remove.onclick = () => transfer("delete", selected());
  panel.addEventListener("toggle", refresh);
  window.addEventListener("qpyodide-files-changed", refresh);
  window.addEventListener("qpyodide-runtime-restart", reset);
  window.addEventListener("qpyodide-startup-done", reset);
  reset();
  return panel;
};
