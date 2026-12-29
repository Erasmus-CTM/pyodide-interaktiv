// A misspelt `#|` option of a cell, or a misspelt key under `pyodide:`, is ignored, so the cell is built without it
// (`#| autorn: true` never runs the cell). The render names each such option, with the option it probably meant,
// and `ctm-assessment: strict: true` stops the render on it. The options the cell and the page read do not warn.
// Real Quarto renders; the strict ones list ctm-libs' last filter, as the CTM Assessment package does.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const quarto=process.env.QUARTO_BIN||'quarto',repo=path.resolve(__dirname,'..');
const skip=spawnSync(quarto,['--version']).error?'Quarto required':false;
const fence=String.fromCharCode(96).repeat(3);
const END='_extensions/ctm-libs/ctm-libs-end.lua';

function withProject(files,run){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qpy-cell-options-'));
 try{
  for(const name of ['pyodide-interaktiv','ctm-libs','ai-feedback'])fs.cpSync(
   name==='ctm-libs'&&process.env.CTM_LIBS_EXTENSION?process.env.CTM_LIBS_EXTENSION:path.join(repo,'_extensions',name),
   path.join(dir,'_extensions',name),{recursive:true});
  for(const [name,text] of Object.entries(files))fs.writeFileSync(path.join(dir,name),text);
  return run(dir);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function render(dir){
 const r=spawnSync(quarto,['render'],{cwd:dir,encoding:'utf8',timeout:240000});
 return {...r,log:((r.stdout||'')+(r.stderr||'')+String(r.error||'')).replace(/\x1b\[[0-9;]*m/g,'')};
}
const project=(settings,strict)=>'project:\n  type: default\n  render: [page.qmd]\n'+
 'filters: ['+(strict?'pyodide-interaktiv, '+END:'pyodide-interaktiv')+']\nexecute:\n  enabled: false\n'+
 'ai-feedback:\n  enabled: false\n'+(strict?'ctm-assessment:\n  strict: true\n':'')+settings;
const page=cells=>'---\ntitle: options\n---\n\n'+cells.map(body=>fence+'{.pyodide-python}\n'+body+fence+'\n').join('\n');
const warnings=log=>(log.match(/is not a cell option/g)||[]).length;

test('a misspelt cell option warns with the option it probably meant, and the render goes on',{skip},()=>withProject({
 '_quarto.yml':project('pyodide:\n  feedback: false\n',false),
 'page.qmd':page([
  '#| label: total\n#| autorn: true\n#| read-onyl: true\nprint(1)\n',
  '#| speling-mistake: yes\n#| speling-mistake: again\nprint(2)\n',
  '#| label: spaced\n#| autorun : true\n#| autorn : true\n#| speling-mistake : yes\nprint(4)\n',
  '#| label: cased\n#| AUTORUN: true\n#| Read-Only: true\n#| Autorn: true\n#| SAVE : false\nprint(5)\n',
  '#| autorun: true\n#| read-only: true\n#| canvas: false\n#| snap: false\n#| context: output\n#| code-fold: true\n'+
  '#| fig-cap: "A plot: with a colon"\n#| html-autoexec: false\n#| pdf-fallback: true\n#| task: "Print 3."\n#| save: false\nprint(3)\n'
 ])
},dir=>{
 const r=render(dir);
 assert.equal(r.status,0,r.log);
 assert.match(r.log,/pyodide-interaktiv: total: `#\| autorn` is not a cell option \(did you mean `autorun`\?\) and is ignored\./);
 assert.match(r.log,/pyodide-interaktiv: total: `#\| read-onyl` is not a cell option \(did you mean `read-only`\?\) and is ignored\./);
 // An unlabelled cell is named by its first line; a name far from every option gets no suggestion, and warns once.
 assert.match(r.log,/pyodide-interaktiv: the cell that starts `print\(2\)`: `#\| speling-mistake` is not a cell option and is ignored\./);
 // A space before the colon is named, with the line as it should be.
 assert.match(r.log,/pyodide-interaktiv: spaced: `#\| autorun :` has a space before the colon and is ignored: write `#\| autorun:`\./);
 assert.match(r.log,/pyodide-interaktiv: spaced: `#\| autorn :` has a space before the colon and is ignored: write `#\| autorun:`\./);
 assert.match(r.log,/pyodide-interaktiv: spaced: `#\| speling-mistake :` is not a cell option and is ignored\./);
 // Options are lower case: a name in capitals is not read either, and is told the option in lower case.
 assert.match(r.log,/pyodide-interaktiv: cased: `#\| AUTORUN` is not a cell option \(did you mean `autorun`\?\) and is ignored\./);
 assert.match(r.log,/pyodide-interaktiv: cased: `#\| Read-Only` is not a cell option \(did you mean `read-only`\?\) and is ignored\./);
 assert.match(r.log,/pyodide-interaktiv: cased: `#\| Autorn` is not a cell option \(did you mean `autorun`\?\) and is ignored\./);
 assert.match(r.log,/pyodide-interaktiv: cased: `#\| SAVE :` has a space before the colon and is ignored: write `#\| save:`\./);
 assert.equal(warnings(r.log),7,'one warning for each unknown option of a cell, none for the options a cell reads');
}));

test('strict: true stops the render on a misspelt cell option and names it',{skip},()=>withProject({
 '_quarto.yml':project('pyodide:\n  feedback: false\n',true),
 'page.qmd':page(['#| label: total\n#| autorn: true\nprint(1)\n'])
},dir=>{
 const r=render(dir);
 assert.notEqual(r.status,0,'the render must fail');
 assert.match(r.log,/strict: true stops the render, because the CTM filters gave 1 warning/);
 assert.match(r.log,/- pyodide-interaktiv: total: `#\| autorn` is not a cell option \(did you mean `autorun`\?\)/);
 assert.equal(fs.existsSync(path.join(dir,'page.html')),false,'no page is written');
}));

test('strict: true builds a page whose cells use only cell options',{skip},()=>withProject({
 '_quarto.yml':project('pyodide:\n  feedback: false\n  csv-files: true\n',true),
 'page.qmd':page(['#| label: total\n#| csv-files: false\n#| autorun: true\n#| read-only: true\nprint(1)\n', '#| label: data\nprint(2)\n'])
},dir=>{
 const r=render(dir);
 assert.equal(r.status,0,r.log);
 assert.equal(warnings(r.log),0);
 assert.equal(fs.existsSync(path.join(dir,'page.html')),true);
 const html=fs.readFileSync(path.join(dir,'page.html'),'utf8');
 assert.match(html,/qpyodide-files\.js/);
 const cells=JSON.parse(html.match(/globalThis.qpyodideCellDetails = (.+);/)[1]);
 assert.equal(cells[0].options['csv-files'],undefined);
 assert.equal(cells[0].options.files,undefined);
 assert.deepEqual(cells[1].options.files,{extensions:['csv'],maxMiB:10,totalMiB:50});
}));

// Every key the extension reads under `pyodide:`, with a value it takes.
const SETTINGS='pyodide:\n  base-url: https://cdn.jsdelivr.net/pyodide/v0.28.3/\n  build-variant: full\n  home-dir: /home/pyodide\n'+
 '  show-startup-message: true\n  preload-packages: auto\n  output-mode: rich\n  feedback: false\n  feedback-hints: true\n'+
 '  feedback-storage: session\n  pdf-fallback: false\n  local-storage: false\n  local-storage-epoch: week-3\n  packages: [numpy]\n'+
 '  html-autoexec: false\n  pdf-autoexec: false\n  docx-autoexec: false\n  stop-after: 20\n  lang: en\n  save: answers\n';

test('strict: true stops the render on a misspelt key under pyodide: and builds with the keys the extension reads',{skip},()=>{
 withProject({
  '_quarto.yml':project(SETTINGS,true),
  'page.qmd':page(['#| label: total\nprint(1)\n'])
 },dir=>{
  const r=render(dir);
  assert.equal(r.status,0,r.log);
  assert.doesNotMatch(r.log,/unknown option/);
 });
 withProject({
  '_quarto.yml':project('pyodide:\n  feedback: false\n  feedbak: true\n',true),
  'page.qmd':page(['#| label: total\nprint(1)\n'])
 },dir=>{
  const r=render(dir);
  assert.notEqual(r.status,0,'the render must fail');
  assert.match(r.log,/- pyodide: unknown option feedbak \(_quarto\.yml\) is ignored\. Known options: stop-after, lang, save, base-url/);
 });
});

test('File controls are opt-in, preserve saved work, and stay out of exam mode', {skip},()=>withProject({
 '_quarto.yml':project('pyodide:\n  feedback: false\n',true),
 'page.qmd':page(['#| label: data\nprint(1)\n'])
},dir=>{
 function read(){
  const r=render(dir);
  assert.equal(r.status,0,r.log);
  const html=fs.readFileSync(path.join(dir,'page.html'),'utf8');
  const saved=JSON.parse(html.match(/id="ctm-store-manifest">([^<]+)<\/script>/)[1]).exercises;
  const cells=JSON.parse(html.match(/globalThis.qpyodideCellDetails = (.+);/)[1]);
  return {saved, panel:html.includes('qpyodide-files.js'), enabled:cells[0].options.files};
 }
 const initial=read();
 assert.equal(initial.panel,false);
 fs.writeFileSync(path.join(dir,'page.qmd'),page(['#| label: data\n#| csv-files: true\nprint(1)\n']));
 assert.deepEqual(read(),{saved:initial.saved,panel:true,enabled:{extensions:['csv'],maxMiB:10,totalMiB:50}});
 fs.writeFileSync(path.join(dir,'page.qmd'),page(['#| label: data\n#| files: true\nprint(1)\n']));
 assert.deepEqual(read(),{saved:initial.saved,panel:true,enabled:{maxMiB:10,totalMiB:50}});
 fs.writeFileSync(path.join(dir,'_quarto.yml'),project('pyodide:\n  feedback: false\n  persist-files: true\n',true));
 assert.deepEqual(read(),{saved:initial.saved,panel:true,enabled:{maxMiB:10,totalMiB:50,persist:true}});
 fs.writeFileSync(path.join(dir,'page.qmd'),page(['#| label: data\nprint(1)\n']));
 assert.deepEqual(read(),initial);
 fs.writeFileSync(path.join(dir,'_quarto.yml'),project('pyodide:\n  feedback: false\n  output-mode: exam\n  files: true\n  persist-files: true\n',true));
 const exam=read();
 assert.equal(exam.panel,false);
 assert.equal(exam.enabled,undefined);
}));

test('file policy normalises extensions and applies page limits to opted-in cells', {skip},()=>withProject({
 '_quarto.yml':project('pyodide:\n  feedback: false\n  files: true\n  persist-files: true\n  max-file-size: 0.25\n  max-total-size: 1.5\n  allowed-extensions: [.CSV, h5, csv, npy]\n',true),
 'page.qmd':page(['print(1)\n','#| files: false\nprint(2)\n','#| csv-files: true\nprint(3)\n'])
},dir=>{
 const r=render(dir);
 assert.equal(r.status,0,r.log);
 const html=fs.readFileSync(path.join(dir,'page.html'),'utf8');
 const cells=JSON.parse(html.match(/globalThis.qpyodideCellDetails = (.+);/)[1]);
 assert.deepEqual(cells.map(cell=>cell.options.files),[
  {extensions:['csv','h5','npy'],maxMiB:0.25,totalMiB:1.5,persist:true},undefined,{extensions:['csv'],maxMiB:0.25,totalMiB:1.5,persist:true}
 ]);
}));

for(const setting of ['max-file-size: 0','max-file-size: 33','max-total-size: 0','max-total-size: many','allowed-extensions: []','allowed-extensions: [csv, ../txt]']){
 test('reject invalid file settings '+setting,{skip},()=>withProject({
  '_quarto.yml':project('pyodide:\n  files: true\n  '+setting+'\n',true),
  'page.qmd':page(['print(1)\n'])
 },dir=>{
  const r=render(dir);
  assert.notEqual(r.status,0);
  assert.match(r.log,new RegExp(setting.split(':')[0]));
 }));
}
