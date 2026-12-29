# pyodide-interaktiv: Let students explore with Python

Put an editable Python experiment beside your explanation in Quarto. Students change a value, run the code and examine the result. Use it for numerical investigations, small simulations, plots and open-ended practice.

[Try the Python exploration activities](https://erasmus-ctm.github.io/ctm-assessment/example.html) · [Authoring guide](docs/authoring.md)

## Try it, then make it yours

To use these examples in your own project, install the notebook from the release branch.

```sh
quarto add Erasmus-CTM/pyodide-interaktiv@release/1.10
```

Choose the **Pyodide** tab.

Try completing the running total, then ask students to predict what happens when they change the list. Feedback can help them reason about their draft while they keep control of the experiment.

Begin with code that produces something worth discussing. Ask students to predict a result before running it, change one part, and explain what they observe.

## Ideas for your teaching

- Explore how changing a parameter changes a plot.
- Compare a numerical result with a hand calculation.
- Let students [import local files and download Python results](docs/reference.md#file-import-and-export) with `#| files: true`. Students can drop multiple files, download a selection as a ZIP and delete working copies. Configure extensions, per-file limits and the total quota for the page. Files are temporary unless you set `persist-files: true` under `pyodide`.
- [Compare two synthetic recordings](measurements.qmd) or read your own Measurement CSV in Python. [Setup and file scope](docs/reference.md#measurement-csv).
- Complete a short loop and explain its output.
- Let students add their own experiment after a worked example.

## Choose the kind of help

A useful hint leaves the student something to do. You can ask for one question,
a short explanation, or a review focused on a particular skill. The same task
can offer different help at different stages of learning.

**Feedback** can prepare a message to paste into an AI chat you already use.
If your course has an AI service set up, it can show the reply on the exercise
page. AI advice is for discussion and revision; it does not replace your
judgment or the exercise's checks.

## Open an example in your editor

[Example source — download and open in your editor](https://github.com/Erasmus-CTM/pyodide-interaktiv/blob/release/1.10/example.qmd).

On GitHub, choose **Download raw file**, then open the saved `.qmd` in your
editor—for example, **VS Code**. The link above is editable Quarto source; use
the example link at the top of this README to try the rendered page.

## Take the next step

- [Adapt your first activity](docs/authoring.md)
- [Install and configure the extension](docs/installation.md)
- [Look up a specific option](docs/reference.md)

These guides assume you can edit and render a Quarto document. The authoring
guide starts with the teaching task; setup details are kept separately.

## License

CTM additions: AGPL-3.0-or-later. See the [origin and licensing notes](docs/acknowledgements.md) for inherited code.

Developed by the **CTM team** for the Erasmus+ project
**“Computational Thinking makes sense of Mathematics”**
(**2023-1-NO01-KA220-HED-000166744**).
[Funding and acknowledgements](docs/acknowledgements.md).
