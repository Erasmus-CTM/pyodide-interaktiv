/* Browser-only page export. Text and copy remain primary when downloads are blocked. */
(function () {
  'use strict';
  if (window.CTMExport) return;
  function escape(value) { return String(value == null ? '' : value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function image(value) { return /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value || ''); }
  function fence(value,language) {
    value=String(value == null ? '' : value);
    var tick=String.fromCharCode(96), runs=value.match(new RegExp(tick+'+','g')) || [], size=3;
    runs.forEach(function(run){size=Math.max(size,run.length+1);});
    return tick.repeat(size)+(language || '')+'\n'+value+'\n'+tick.repeat(size);
  }
  function serialize(items,info) {
    var markdown=['# '+info.course,'## '+info.title,info.at], html=[
      '<!doctype html><html><head><meta charset="utf-8"><title>'+escape(info.title)+'</title>',
      '<style>body{font:1rem system-ui;max-width:70rem;margin:2rem auto;padding:0 1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%}</style></head><body>',
      '<h1>'+escape(info.course)+'</h1><h2>'+escape(info.title)+'</h2><p>'+escape(info.at)+'</p>'
    ], plots=0;
    items.forEach(function(item,index) {
      var title=item.title || String(index+1);
      markdown.push('### '+title); html.push('<section><h3>'+escape(title)+'</h3>');
      (item.parts || []).forEach(function(part) {
        if(part.label) {markdown.push(String(part.label));html.push('<p>'+escape(part.label)+'</p>');}
        if(part.kind==='image') {
          if(!image(part.dataURL))return;
          var filename='plot-'+(++plots)+'.png';
          markdown.push('!['+String(part.label || filename).replace(/[\[\]]/g,'')+']('+filename+')');
          html.push('<img alt="'+escape(part.label || filename)+'" src="'+escape(part.dataURL)+'">');
        } else if(part.kind==='code' || part.kind==='output' || part.kind==='answer') {
          markdown.push(fence(part.text,part.kind==='code'?'python':'text'));
          html.push('<pre><code>'+escape(part.text)+'</code></pre>');
        }
      });
      html.push('</section>');
    });
    html.push('</body></html>');
    return {markdown:markdown.join('\n\n')+'\n',html:html.join('\n')};
  }
  // This compatibility read is to be replaced by exportItem registration. It reads
  // live code from public cell objects, and output/plots from their current DOM.
  function legacyCells() {
    var container=window.qpyodideCellContainer, result=[];
    if(!container || !Array.isArray(container.cells))return result;
    container.cells.forEach(function(cell) {
      if(cell.options && cell.options.context==='setup')return;
      var units=cell.units || (cell.primaryUnit?[cell.primaryUnit]:[cell]);
      units.forEach(function(unit,index) {
        var host=unit.hostDiv || cell.insertionLocation,parts=[];
        if(unit.ctmStoreHandle)return;
        if(typeof unit.getCode==='function')parts.push({kind:'code',text:unit.getCode()});
        else if(typeof cell.code==='string')parts.push({kind:'code',text:cell.code});
        if(unit.outputCodeDiv && unit.outputCodeDiv.textContent.trim())parts.push({kind:'output',text:unit.outputCodeDiv.textContent});
        if(unit.outputGraphDiv)Array.prototype.forEach.call(unit.outputGraphDiv.querySelectorAll('img'),function(plot) {
          if(image(plot.src))parts.push({kind:'image',label:plot.alt || '',dataURL:plot.src});
        });
        if(parts.length)result.push({title:cell.options && (cell.options.title || cell.options.label) || String(cell.id)+(index?':'+(index+1):''),parts:parts,element:host});
      });
    });
    return result;
  }
  function items() {
    var result=window.CTMStore?CTMStore.exportItems():[];
    return result.concat(legacyCells()).sort(function(a,b) {
      if(!a.element || !b.element || a.element===b.element)return 0;
      return a.element.compareDocumentPosition(b.element)&2?1:-1;
    });
  }
  // Construct a new notebook on download. Never copy the page HTML,
  // execution output, stored grades or configuration into a notebook.
  const activities = '.ctm-stack,.math-exercise-cell,.py-exercise-cell,[data-ctm-component]';
  const excluded = 'script,style,template,noscript,nav,header,footer,aside,form,button,input,textarea,select,dialog,iframe,' +
    '[hidden],[aria-hidden="true"],.hidden,.solution,.hint,.answer,.ctm-solution,.ctm-hint,.ai-feedback,.ctm-save-bar,' +
    '.ctm-export-view,.ctm-progress,.cell-output,.ctm-settings-toolbar,.anchorjs-link,details:not(.reading-step)';
  function addAnchors() {
    document.querySelectorAll(activities).forEach(element => {
      const id = element.dataset.ctmRuntimeId;
      if (!element.id && id && !document.getElementById(id)) element.id = id;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addAnchors);
  else addAnchors();

  function markdownText(value) {
    return String(value).replace(/([\\`*_{}[\]<>#!|~$])/g, '\\$1');
  }
  const omittedText = excluded + ',' + activities +
    ',.callout-collapse,.cell,.ctm-feedback,.ai-feedback-ignore,[id^="qpyodide-insertion-location-"]';
  function omit(node) {
    return node.nodeType !== 1 || node.matches(omittedText) || node.style.display === 'none';
  }
  function prose(node, formulas) {
    if (node.nodeType === 3) return markdownText(node.data.replace(/\s+/g, ' '));
    if (omit(node)) return '';
    if (node.matches('br')) return '  \n';
    if (node.matches('code') && !node.children.length) {
      const ticks = '`'.repeat(1 + Math.max(0, ...(node.textContent.match(/`+/g) || []).map(v => v.length)));
      return ticks + ' ' + node.textContent + ' ' + ticks;
    }
    if (node.matches('.math')) {
      const tex = node.querySelector('annotation[encoding="application/x-tex"],script[type^="math/tex"]');
      const math = window.MathJax?.startup?.document;
      const item = math?.getMathItemsWithin?.([node])?.[0];
      const latex = node.querySelector('mjx-math[data-latex], [data-mml-node="math"][data-latex]');
      const value = (item?.math || latex?.getAttribute('data-latex') || (tex || node).textContent).trim().replace(/^\\[(\[]|\\[)\]]$/g, '');
      const delimiter = node.matches('.display') ? '$$' : '$';
      // In a Markdown table, escaping a literal bar as \| would turn
      // absolute value into a norm in TeX. Keep TeX line breaks intact.
      if (!formulas || !value.includes('|')) return delimiter + value + delimiter;
      // In an array specification a bar is a column rule. Keep the TeX
      // intact just below the table, with a matching number in the cell.
      if (/\\(?:begin\s*\{array\}|text\b|verb\b)/.test(value)) {
        const number = formulas.length + 1;
        formulas.push('(' + number + ') ' + delimiter + value + delimiter);
        return '(' + number + ')';
      }
      const body = value.replace(/\\\\|\\\||\|/g, (token, index) => {
        if (token === '\\\\') return token;
        const bar = token === '|' ? '\\vert' : '\\Vert';
        return /[a-z]/i.test(value.charAt(index + token.length)) ? bar + ' ' : bar;
      });
      return delimiter + body + delimiter;
    }
    const content = Array.from(node.childNodes, child => prose(child, formulas)).join('');
    if (node.matches('strong,b')) return '**' + content + '**';
    if (node.matches('em,i')) return '*' + content + '*';
    return content;
  }
  // Keep indentation and literal characters in printed examples. They are
  // reading material, so running all the notebook cells never executes them.
  function printedCode(pre) {
    function raw(node) {
      if (node.nodeType === 3) return node.data;
      if (omit(node)) return '';
      if (node.matches('br')) return '\n';
      return Array.from(node.childNodes, raw).join('');
    }
    const code = pre.querySelector(':scope > code');
    if (!code) return '';
    const text = raw(code).replace(/\n$/, '');
    if (!text.trim()) return '';
    const language = Array.from(code.classList).find(name =>
      name !== 'sourceCode' && /^[a-z][a-z0-9+-]*$/i.test(name)) || '';
    const fence = '`'.repeat(1 + Math.max(2, ...(text.match(/`+/g) || []).map(run => run.length)));
    return fence + language.replace(/^language-/, '') + '\n' + text + '\n' + fence;
  }

  function lessonTable(table) {
    const rows = [], formulas = [];
    let hasHeadings = false, group, occupied;
    for (const row of table.rows) {
      // Markdown has no merged cells. Keep empty positions under the
      // original headings, including when a span ends at the row group.
      if (row.parentElement !== group) {
        group = row.parentElement;
        occupied = [];
      }
      const hidden = omit(row) || omit(group);
      const cells = [];
      let column = 0;
      for (const cell of row.cells) {
        while (occupied[column] > row.sectionRowIndex) column++;
        cells[column] = hidden ? '' : prose(cell, formulas).trim()
          .replace(/\s*\n\s*/g, ' ').replace(/(?<!\\)\|/g, '\\|');
        for (let i = 0; i < cell.colSpan; i++) {
          occupied[column++] = cell.rowSpan ? row.sectionRowIndex + cell.rowSpan : Infinity;
        }
      }
      if (hidden) continue;
      cells.length = Math.max(column, occupied.length);
      if (cells.some(Boolean)) {
        if (!rows.length) hasHeadings = Array.from(row.cells).every(cell => cell.tagName === 'TH');
        rows.push(cells);
      }
    }
    if (!rows.length) return '';
    const width = Math.max(...rows.map(row => row.length));
    const header = hasHeadings ? rows.shift() : [];
    const line = values => '| ' + Array.from({length: width}, (_, i) => values[i] || '').join(' | ') + ' |';
    const caption = table.caption && prose(table.caption).trim();
    return (caption ? caption + '\n\n' : '') +
      [line(header), line(Array(width).fill('---')), ...rows.map(line)].join('\n') +
      (formulas.length ? '\n\n' + formulas.join('\n\n') : '');
  }

  function notebook(t) {
    const root = document.querySelector('main') || document.body;
    const cells = [], blocks = new Map(), setups = [];
    const page = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    function push(type, source) {
      if (type === 'markdown' && !source.trim()) return;
      const cell = {id: 'ctm-' + cells.length, cell_type: type, metadata: {}, source};
      if (type === 'code') Object.assign(cell, {execution_count: null, outputs: []});
      cells.push(cell);
    }
    const md = source => push('markdown', source);
    const code = source => push('code', source);
    function link(text, id) {
      if (!page) return markdownText(text);
      const url = page + (id ? '#' + encodeURIComponent(id) : '');
      return '[' + markdownText(text) + '](<' + url + '>)';
    }
    addAnchors();
    md('# ' + markdownText(document.querySelector('h1.title')?.textContent.trim() || document.title) +
      '\n\n' + link(t('notebookSource', 'Open the original lesson')));
    for (const cell of window.qpyodideCellContainer?.cells || []) {
      const host = cell.insertionLocation;
      if (!host || !root.contains(host) || host.closest(excluded + ',' + activities)) continue;
      if (cell.options.context === 'setup') {
        // Context setup is runnable in Jupyter. The notebook filter accepts
        // true and 1 (ignoring case), and defaults an omitted include to true.
        const include = String(cell.options.include ?? '').trim().toLowerCase();
        if (['', 'true', '1'].includes(include) && !host.closest('.callout-collapse')) setups.push(cell.code);
      } else if (cell.units) blocks.set(host, cell.units);
    }
    if (setups.length) {
      md('## ' + t('notebookSetup', 'Run this first'));
      setups.forEach(code);
    }
    const attempts = new Map();
    for (const item of window.CTMStore?.exportItems({identifyCodeEdits: true}) || []) {
      if (item.element?.matches('.py-exercise-cell')) {
        const part = item.parts.find(part => part.kind === 'code');
        if (part && (item.editedCode || !item.element.closest('.callout-collapse'))) attempts.set(item.element, part.text);
      }
    }
    function visit(element, editsOnly = false) {
      if (element.matches(excluded) || element.style.display === 'none') return;
      // Collapsible callouts may contain answers. Keep student edits in
      // place without exporting the surrounding explanation or starters.
      editsOnly = editsOnly || element.matches('.callout-collapse');
      if (blocks.has(element)) {
        for (const unit of blocks.get(element)) {
          const live = unit.getCode();
          if (!editsOnly || (!unit.isReadOnly && typeof unit.code === 'string' && live !== unit.code)) code(live);
        }
        return;
      }
      if (element.matches(activities)) {
        if (editsOnly && !attempts.has(element)) return;
        const label = element.dataset.ctmId || element.dataset.stackId || element.id;
        md(link(t('notebookExercise', 'Open exercise on the lesson page') + (label ? ' · ' + label : ''), element.id));
        if (attempts.has(element)) code(attempts.get(element));
        return;
      }
      if (element.matches('[id^="qpyodide-insertion-location-"],.cell,.ctm-feedback,.ai-feedback-ignore:not(.stack-question-group)')) return;
      if (editsOnly) {
        for (const child of element.children) visit(child, true);
        return;
      }
      if (element.matches('pre')) { md(printedCode(element)); return; }
      if (element.matches('table') &&
          !element.querySelector(activities + ',[id^="qpyodide-insertion-location-"],table')) {
        md(lessonTable(element));
        return;
      }
      // Quarto lists may contain paragraphs, editors and exercises
      // interleaved in one item. Keep each block in its original position.
      if (element.matches('li')) {
        const list = element.parentElement;
        const number = list.start + Array.from(list.children).indexOf(element);
        let prefix = list.matches('ol') ? number + '. ' : '- ';
        let inline = '';
        function writeLine() {
          if (inline.trim()) { md(prefix + inline.trim()); prefix = ''; }
          inline = '';
        }
        for (const child of element.childNodes) {
          if (child.nodeType === 1 && child.matches('div,section,ol,ul,details,table,pre,' + activities)) {
            writeLine();
            visit(child);
          } else {
            inline += prose(child);
            if (child.nodeName === 'P') writeLine();
          }
        }
        writeLine();
        return;
      }
      if (element.matches('h1,h2,h3,h4,h5,h6,p,summary') &&
          !element.querySelector(activities + ',[id^="qpyodide-insertion-location-"]')) {
        const text = prose(element).trim();
        if (text) md((/^H[1-6]$/.test(element.tagName) ? '#'.repeat(Number(element.tagName[1])) + ' ' : '') + text);
        return;
      }
      for (const child of element.children) visit(child);
    }
    visit(root);
    return {nbformat: 4, nbformat_minor: 5, metadata: {
      kernelspec: {display_name: 'Python 3', language: 'python', name: 'python3'},
      language_info: {name: 'python'}
    }, cells};
  }

  function open() {
    var node=document.getElementById('ctm-store-manifest'),config={};
    try{config=node?JSON.parse(node.textContent):{};}catch(error){/* defaults */}
    var messages=config.messages || {},t=function(key,fallback){return messages[key] || fallback;};
    var previous=document.activeElement,old=document.getElementById('ctm-export-view');
    if(previous && previous.closest('dialog#ctm-settings')) previous=document.querySelector('.ctm-settings-toolbar button');
    if(old)old.remove();
    var heading=document.querySelector('main h1') || document.querySelector('h1');
    var panel=document.createElement('section'),title=document.createElement('h2'),area=document.createElement('textarea'),actions=document.createElement('div');
    panel.id='ctm-export-view';panel.className='ctm-export-view';panel.setAttribute('role','region');
    panel.setAttribute('aria-label',t('exportTitle','Export my answers'));
    title.textContent=t('exportTitle','Export my answers');
    // The panel can stay open while editors change or a check completes.
    function refresh() {
      var data=serialize(items(),{course:window.CTMStore?CTMStore.course:location.pathname,title:heading?heading.textContent:document.title,at:new Date().toISOString()});
      area.value=data.markdown;
      return data;
    }
    area.readOnly=true;area.rows=20;area.setAttribute('aria-label',title.textContent);
    function button(label,action) {
      var element=document.createElement('button');element.type='button';element.textContent=label;element.setAttribute('aria-label',label);
      element.addEventListener('click',action);actions.appendChild(element);return element;
    }
    button(t('copyAll','Copy all'),function(){window.CTMCopy.text(refresh().markdown,{label:t('copyAll','Copy all')});});
    function download(content,mime,filename) {
      var url=URL.createObjectURL(new Blob([content],{type:mime})),link=document.createElement('a');
      link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
      setTimeout(function(){URL.revokeObjectURL(url);},10000);
    }
    button(t('downloadMarkdown','Download .md'),function(){download(refresh().markdown,'text/markdown;charset=utf-8','my-answers.md');});
    button(t('downloadHTML','Download .html'),function(){download(refresh().html,'text/html;charset=utf-8','my-answers.html');});
    if (config.export !== false && !window.qpyodideExamOutput &&
        document.querySelector('.py-exercise-cell,.qpyodide-interactive-area')) {
      button(t('downloadNotebook','Download Jupyter notebook (.ipynb)'), function () {
        download(JSON.stringify(notebook(t), null, 1), 'application/x-ipynb+json', 'lesson.ipynb');
      });
    }
    button(t('exportClose','Close'),function(){panel.remove();if(previous && previous.focus)previous.focus({preventScroll:true});});
    panel.append(title,actions,area);
    var bar=document.querySelector('.ctm-save-bar');
    if(bar && !bar.closest('dialog'))bar.insertAdjacentElement('afterend',panel);else(document.querySelector('main') || document.body).prepend(panel);
    if(window.CTMSettings)window.CTMSettings.close();
    var data=refresh();
    area.focus();area.select();area.addEventListener('focus',refresh);return data;
  }
  window.CTMExport={version:1,open:open,serialize:serialize};
  // Close the preview immediately after deleting the work it displays.
  document.addEventListener('ctm:store-clear',function(event) {
    var scope=event.detail || {}, store=window.CTMStore;
    if(store && ((scope.course && scope.course!==store.course) || (scope.page && scope.page!==store.page)))return;
    var panel=document.getElementById('ctm-export-view');
    if(panel)panel.remove();
  });
  document.addEventListener('click',function(event) {
    var button=event.target.closest && event.target.closest('[data-ctm-export]');
    if(button)open();
  });
})();
