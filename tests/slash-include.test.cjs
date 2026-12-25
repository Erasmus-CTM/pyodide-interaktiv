// Cells in a file included with a leading slash, `{{< include /shared/cells.qmd >}}`. In a project the path starts at
// the project's folder, also from a page in a subfolder; a single file rendered on its own (no _quarto.yml) reads it
// from the page's folder, as Quarto does. Either way the included cells are cells of the page, in reading order, their
// imports are on the page's package list, and a label used twice is reported with the page's name. Real Quarto renders.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const quarto=process.env.QUARTO_BIN||'quarto',repo=path.resolve(__dirname,'..');
const skip=spawnSync(quarto,['--version']).error?'Quarto required':false;
const fence=String.fromCharCode(96).repeat(3);
const SETTINGS='execute:\n  enabled: false\nai-feedback:\n  enabled: false\npyodide:\n  feedback: false\n';
const INCLUDED=fence+'{.pyodide-python}\n#| label: from-include\nimport numpy as np\nprint(np.pi)\n'+fence+'\n';
const own=label=>fence+'{.pyodide-python}\n#| label: '+label+'\nprint(1)\n'+fence+'\n';

function withFiles(files,run){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qpy-slash-include-'));
 try{
  for(const name of ['pyodide-interaktiv','ctm-libs','ai-feedback'])fs.cpSync(
   name==='ctm-libs'&&process.env.CTM_LIBS_EXTENSION?process.env.CTM_LIBS_EXTENSION:path.join(repo,'_extensions',name),
   path.join(dir,'_extensions',name),{recursive:true});
  for(const [name,text] of Object.entries(files)){
   fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});
   fs.writeFileSync(path.join(dir,name),text);
  }
  return run(dir);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function render(dir,args=[]){
 const r=spawnSync(quarto,['render',...args],{cwd:dir,encoding:'utf8',timeout:240000});
 return {...r,log:((r.stdout||'')+(r.stderr||'')+String(r.error||'')).replace(/\x1b\[[0-9;]*m/g,'')};
}
// The page's cells (their deferred configuration) and its package list (ctm.python), as rendered.
function cellsOf(file){
 const html=fs.readFileSync(file,'utf8'),marker='globalThis.qpyodideCellDetails = ';
 const start=html.indexOf(marker);
 assert.notEqual(start,-1,'the page has its cell configuration');
 return JSON.parse(html.slice(start+marker.length,html.indexOf(';\n',start+marker.length)));
}
function packagesOf(file){
 const m=fs.readFileSync(file,'utf8').match(/<script type="application\/json" id="ctm-python-preload">([^<]*)<\/script>/);
 return m?JSON.parse(m[1]).packages:null;
}

test('in a project, a page in a subfolder gets the cells of a file included from the project folder',{skip},()=>withFiles({
 '_quarto.yml':'project:\n  type: default\n  render: [chapter/page.qmd]\nfilters: [pyodide-interaktiv]\n'+SETTINGS,
 'shared/cells.qmd':INCLUDED,
 'chapter/page.qmd':'---\ntitle: included\n---\n\n'+own('before')+'\n{{< include /shared/cells.qmd >}}\n\n'+own('after')
},dir=>{
 const r=render(dir);
 assert.equal(r.status,0,r.log);
 const page=path.join(dir,'chapter/page.html'),cells=cellsOf(page);
 assert.deepEqual(cells.map(cell=>cell.options.label),['before','from-include','after']);
 assert.match(cells[1].code,/print\(np\.pi\)/);
 assert.ok(packagesOf(page).includes('numpy'),'the included cell\'s import is on the page\'s package list: '+JSON.stringify(packagesOf(page)));
}));

test('a single file rendered on its own reads a slash include from its own folder',{skip},()=>withFiles({
 'cells.qmd':INCLUDED,
 'page.qmd':'---\ntitle: included\nfilters: [pyodide-interaktiv]\n'+SETTINGS+'---\n\n'+own('before')+'\n{{< include /cells.qmd >}}\n'
},dir=>{
 const r=render(dir,['page.qmd']);
 assert.equal(r.status,0,r.log);
 const page=path.join(dir,'page.html'),cells=cellsOf(page);
 assert.deepEqual(cells.map(cell=>cell.options.label),['before','from-include']);
 assert.ok(packagesOf(page).includes('numpy'),JSON.stringify(packagesOf(page)));
}));

test('a label that a slash include brings twice is reported with the page that includes it',{skip},()=>withFiles({
 '_quarto.yml':'project:\n  type: default\n  render: [chapter/page.qmd]\nfilters: [pyodide-interaktiv]\n'+SETTINGS,
 'shared/cells.qmd':INCLUDED,
 'chapter/page.qmd':'---\ntitle: included twice\n---\n\n{{< include /shared/cells.qmd >}}\n\n{{< include /shared/cells.qmd >}}\n'
},dir=>{
 const r=render(dir);
 assert.equal(r.status,0,r.log);
 // The labels of the warning come in any order (the cell's own editor and its extra one).
 const warning=(r.log.match(/Saved answers: not saved on chapter\/page\.qmd \(or a file it includes\): [^\n]*/)||[''])[0];
 assert.match(warning,/(: |, )from-include \(duplicate label\)/,r.log);
}));
