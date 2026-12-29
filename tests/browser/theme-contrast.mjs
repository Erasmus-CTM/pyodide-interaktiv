import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium, firefox, webkit} from 'playwright';

const read = name => readFileSync(new URL(`../../_extensions/${name}`, import.meta.url), 'utf8');
const engine = {chromium, firefox, webkit}[process.env.BROWSER || 'chromium'];
const browser = await engine.launch(engine === chromium && process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
try {
  const page = await browser.newPage();
  await page.setContent(`<body style="--bs-body-color: #adb5bd; --bs-body-bg: #002b36; color: var(--bs-body-color); background: var(--bs-body-bg)">
    <div class="qpyodide-editor-toolbar qpyodide-toolbar-editable">
      <button class="ai-feedback-button ai-feedback-gear qpyodide-feedback-gear" aria-label="Settings">⚙</button>
    </div></body>`);
  await page.addStyleTag({content: read('ctm-libs/feedback/ai-feedback.css')});
  await page.addStyleTag({content: read('pyodide-interaktiv/qpyodide-styling.css')});
  for (const [theme, scheme] of [['quarto-dark', 'light'], ['', 'dark']]) {
    await page.emulateMedia({colorScheme: scheme});
    await page.evaluate(theme => { document.body.className = theme; }, theme);
    const contrast = await page.getByRole('button', {name: 'Settings'}).evaluate(gear => {
      const canvas = document.createElement('canvas').getContext('2d');
      const luminance = color => {
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
          .map(value => (value /= 255) < .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
          .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], .05);
      };
      const foreground = luminance(getComputedStyle(gear).color);
      const background = luminance(getComputedStyle(gear.parentElement).backgroundColor);
      return Math.max(foreground, background) / Math.min(foreground, background);
    });
    assert.ok(contrast >= 3, `Settings gear on a dark toolbar has contrast ${contrast.toFixed(2)}`);
  }
} finally { await browser.close(); }
