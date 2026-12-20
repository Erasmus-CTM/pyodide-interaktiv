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
// The prose gives every cell a feedback context, so a form that lost it would differ.
test('with feedback on, the three forms render the same page, unlabelled cells included',{skip},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qpy-dot-form-feedback-'));
 const withUnlabelled=[...cells,'#| task: "Print half of the scale."\n#| feedback-policy: brief\nprint(scale / 2)\n'];
 const make=forms=>'---\ntitle: forms\n---\n\nA rod is heated at one end, and the cells below scale its readings.\n\n'+withUnlabelled.map((body,i)=>fence+forms[i]+'\n'+body+fence+'\n').join('\n');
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
  assert.equal(unlabelled.options.policySelection&&unlabelled.options.policySelection.name,'brief','the unlabelled cell keeps its feedback policy');
  assert.match(String(unlabelled.options.feedbackContext&&unlabelled.options.feedbackContext.text||unlabelled.options.feedbackContext),/rod is heated/,'the cell carries the page prose as feedback context');
  assert.doesNotMatch(render.stderr||'',/fence line/,'ordinary cells do not warn');
  assert.equal(html('dotted'),bare,'the dot form renders the same page');
  assert.equal(html('mixed'),bare,'a mixed page renders the same page');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

// The cell reads its label and options only from `#|` lines, so an id or a cell option written
// on the fence line warns, with advice that fits the cell. A fence feedback-policy is read by
// the feedback library, so it selects the policy without a warning. The source panel of the
// example pages shows the fence line as written, so it parses back to the same attributes.
test('an id or a cell option on the fence line warns, and the source panel shows the fence',{skip},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qpy-dot-form-warn-'));
 try{
  for(const name of ['pyodide-interaktiv','ctm-libs','ai-feedback'])fs.cpSync(
   name==='ctm-libs'&&process.env.CTM_LIBS_EXTENSION?process.env.CTM_LIBS_EXTENSION:path.join(repo,'_extensions',name),
   path.join(dir,'_extensions',name),{recursive:true});
  fs.cpSync(path.join(repo,'_filters'),path.join(dir,'_filters'),{recursive:true});
  fs.writeFileSync(path.join(dir,'policies.yml'),'ai-feedback:\n  policies:\n    brief:\n      max-words: 40\n');
  fs.writeFileSync(path.join(dir,'_quarto.yml'),'project:\n  type: default\n  render: [page.qmd]\nfilters: [_filters/example-source.lua, pyodide-interaktiv]\nexecute:\n  enabled: false\nai-feedback:\n  policy-files: policies.yml\npyodide:\n  feedback: true\n');
  const block=(opening,body)=>fence+opening+'\n'+body+fence+'\n';
  fs.writeFileSync(path.join(dir,'page.qmd'),'---\ntitle: fence lines\n---\n\n'+[
   block('{.pyodide-python #labelled-id}','#| label: with-label\nprint(1)\n'),
   block('{.pyodide-python #only-id}','print(2)\n'),
   block('{.pyodide-python task="Say \\"hi\\"" echo="false" canvas="false" snap="false"}','#| label: with-options\nprint(3)\n'),
   block('{.pyodide-python note="C:\\\\temp"}','#| label: plain\nprint(4)\n'),
   block('{.pyodide-python feedback-policy="brief"}','#| label: fenced-policy\nprint(5)\n'),
   block('{.pyodide-python #same-name}','#| label: same-name\nprint(6)\n'),
   block('{.pyodide-python html-autoexec="true"}','#| label: fenced-autoexec\nprint(7)\n')
  ].join('\n'));
  const render=spawnSync(quarto,['render'],{cwd:dir,encoding:'utf8',timeout:240000});
  assert.equal(render.status,0,(render.stdout||'')+(render.stderr||'')+String(render.error||''));
  const log=render.stderr||'';
  assert.match(log,/the id #labelled-id on a cell's fence line is not its label\. The cell's label is `with-label`: remove the id/);
  assert.match(log,/the id #only-id on a cell's fence line is not its label\. Write `#\| label: only-id`/);
  assert.match(log,/the option canvas="false" on a cell's fence line is not read/);
  assert.match(log,/the option snap="false" on a cell's fence line is not read/);
  assert.match(log,/the option echo="false" on a cell's fence line is not read/);
  assert.match(log,/the option task="Say \\"hi\\"" on a cell's fence line is not read/);
  assert.match(log,/the id #same-name on a cell's fence line repeats its label: remove the id/);
  // A <format>-autoexec option is a cell option too: for an HTML page, html-autoexec.
  assert.match(log,/the option html-autoexec="true" on a cell's fence line is not read\. Write `#\| html-autoexec: \.\.\.` at the top of the cell instead\./);
  assert.equal((log.match(/the option html-autoexec=/g)||[]).length,1,'exactly one warning for html-autoexec');
  assert.equal((log.match(/on a cell's fence line/g)||[]).length,8,'one warning for each id and option, none for feedback-policy or other attributes');
  const html=fs.readFileSync(path.join(dir,'page.html'),'utf8'),doc=new JSDOM(html).window.document;
  const panels=[...doc.querySelectorAll('details.math-example-source code')].map(e=>e.textContent.split('\n')[0]);
  assert.ok(panels.includes(fence+'{#labelled-id .pyodide-python}'),panels.join(' | '));
  assert.ok(panels.includes(fence+'{.pyodide-python note="C:\\\\temp"}'),panels.join(' | '));
  const cells=details(html);
  assert.deepEqual(cells.map(cell=>cell.options.label),['with-label','','with-options','plain','fenced-policy','same-name','fenced-autoexec']);
  assert.equal(cells[6].options['html-autoexec'],undefined,'the fence-line html-autoexec is not read: the cell stays interactive');
  assert.equal(cells[4].options.policySelection&&cells[4].options.policySelection.name,'brief','a fence feedback-policy still selects the policy');
  doc.defaultView.close();
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
