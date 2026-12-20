// The dot form ```{.pyodide-python} and the older ```{pyodide-python} give the same cells.
// A real Quarto render compares the deferred cell configuration of a page written in each
// form and of a page that mixes them: code, options, labels, storage ids and fingerprints.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{JSDOM}=require('jsdom');
const quarto=process.env.QUARTO_BIN||'quarto',repo=path.resolve(__dirname,'..');
const skip=spawnSync(quarto,['--version']).error?'Quarto required':false;
const fence=String.fromCharCode(96).repeat(3);
const cells=[
 '#| label: shared-setup\n#| context: setup\nscale = 2\n',
 '#| label: total\n#| task: "Add the values and print the total."\nvalues = [3, 5, 2]\nprint(scale * sum(values))\n',
 '#| label: shown-result\n#| context: output\nprint("done")\n',
 '#| label: read-only-step\n#| read-only: true\nprint(scale)\n'
];
const page=forms=>'---\ntitle: forms\n---\n\n'+cells.map((body,i)=>fence+forms[i]+'\n'+body+fence+'\n').join('\n')+
 '\nOrdinary code stays ordinary:\n\n'+fence+'python\nprint("not a cell")\n'+fence+'\n';
const pages={
 bare:page(cells.map(()=>'{pyodide-python}')),
 dotted:page(cells.map(()=>'{.pyodide-python}')),
 mixed:page(cells.map((_,i)=>i%2?'{.pyodide-python}':'{pyodide-python}'))
};
const details=html=>{
 const start=html.indexOf('globalThis.qpyodideCellDetails = ');
 assert.notEqual(start,-1,'the page keeps its deferred cell configuration');
 const from=start+'globalThis.qpyodideCellDetails = '.length;
 return JSON.parse(html.slice(from,html.indexOf(';\n',from)));
};
test('dot form, older form and a mix give identical cells, labels, storage ids and fingerprints',{skip},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qpy-dot-form-'));
 try{
  for(const name of ['pyodide-interaktiv','ctm-libs','ai-feedback'])fs.cpSync(
   name==='ctm-libs'&&process.env.CTM_LIBS_EXTENSION?process.env.CTM_LIBS_EXTENSION:path.join(repo,'_extensions',name),
   path.join(dir,'_extensions',name),{recursive:true});
  fs.writeFileSync(path.join(dir,'_quarto.yml'),'project:\n  type: default\n  render: [bare.qmd, dotted.qmd, mixed.qmd]\nfilters: [pyodide-interaktiv]\nexecute:\n  enabled: false\nai-feedback:\n  enabled: false\npyodide:\n  feedback: false\n');
  for(const [name,body] of Object.entries(pages))fs.writeFileSync(path.join(dir,name+'.qmd'),body);
  const render=spawnSync(quarto,['render'],{cwd:dir,encoding:'utf8',timeout:240000});
  assert.equal(render.status,0,(render.stdout||'')+(render.stderr||'')+String(render.error||''));
  const rendered={};
  for(const name of Object.keys(pages)){
   const html=fs.readFileSync(path.join(dir,name+'.html'),'utf8'),doc=new JSDOM(html).window.document;
   rendered[name]=details(html);
   assert.equal(rendered[name].length,cells.length,name+' turns every fence into a cell');
   assert.deepEqual(rendered[name].map(cell=>cell.options.label),['shared-setup','total','shown-result','read-only-step']);
   // No fence is left behind as a plain code block, and ordinary Python stays a code block.
   assert.equal(doc.querySelectorAll('pre.pyodide-python, code.pyodide-python').length,0,name);
   assert.ok(![...doc.querySelectorAll('pre, code')].some(e=>/pyodide-python/.test(e.className)),name);
   assert.equal([...doc.querySelectorAll('pre code')].filter(e=>e.textContent.includes('not a cell')).length,1,name);
   doc.defaultView.close();
  }
  assert.ok(rendered.bare.some(cell=>cell.options['ctm-store-id']==='total'&&cell.options['ctm-store-source']),'saved work is keyed by label and source fingerprint');
  assert.deepEqual(rendered.dotted,rendered.bare,'the dot form keeps storage ids, fingerprints and options');
  assert.deepEqual(rendered.mixed,rendered.bare,'a page may mix both forms');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

// With feedback on, the whole page is the same in every form, including an unlabelled cell
// (its storage id comes from its source) and the feedback context and policy of each cell.
test('with feedback on, the three forms render the same page, unlabelled cells included',{skip},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qpy-dot-form-feedback-'));
 const withUnlabelled=[...cells,'#| task: "Print half of the scale."\n#| feedback-policy: brief\nprint(scale / 2)\n'];
 const make=forms=>'---\ntitle: forms\n---\n\n'+withUnlabelled.map((body,i)=>fence+forms[i]+'\n'+body+fence+'\n').join('\n');
 const feedbackPages={
  bare:make(withUnlabelled.map(()=>'{pyodide-python}')),
  dotted:make(withUnlabelled.map(()=>'{.pyodide-python}')),
  mixed:make(withUnlabelled.map((_,i)=>i%2?'{.pyodide-python}':'{pyodide-python}'))
 };
 try{
  for(const name of ['pyodide-interaktiv','ctm-libs','ai-feedback'])fs.cpSync(
   name==='ctm-libs'&&process.env.CTM_LIBS_EXTENSION?process.env.CTM_LIBS_EXTENSION:path.join(repo,'_extensions',name),
   path.join(dir,'_extensions',name),{recursive:true});
  fs.writeFileSync(path.join(dir,'policies.yml'),'ai-feedback:\n  policies:\n    brief:\n      max-words: 40\n');
  fs.writeFileSync(path.join(dir,'_quarto.yml'),'project:\n  type: default\n  render: [bare.qmd, dotted.qmd, mixed.qmd]\nfilters: [pyodide-interaktiv]\nexecute:\n  enabled: false\nai-feedback:\n  policy-files: policies.yml\npyodide:\n  feedback: true\n');
  for(const [name,body] of Object.entries(feedbackPages))fs.writeFileSync(path.join(dir,name+'.qmd'),body);
  const render=spawnSync(quarto,['render'],{cwd:dir,encoding:'utf8',timeout:240000});
  assert.equal(render.status,0,(render.stdout||'')+(render.stderr||'')+String(render.error||''));
  const html=name=>fs.readFileSync(path.join(dir,name+'.html'),'utf8').replaceAll(name+'_files','PAGE_files');
  const bare=html('bare');
  const unlabelled=details(bare).find(cell=>!cell.options.label);
  assert.match(String(unlabelled&&unlabelled.options['ctm-store-id']),/^cell:/,'an unlabelled cell is keyed by its source');
  assert.match(bare,/brief/,'the page carries the cell\'s feedback policy');
  assert.equal(html('dotted'),bare,'the dot form renders the same page');
  assert.equal(html('mixed'),bare,'a mixed page renders the same page');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
