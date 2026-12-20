# Author your first activity

Start with [the rendered examples](https://erasmus-ctm.github.io/ctm-assessment/example.html). Choose the **Pyodide** tab. The extension setup is described
separately in [Installation and setup](installation.md).

[Example source — download and open in your editor](https://github.com/Erasmus-CTM/pyodide-interaktiv/blob/release/1.10/example.qmd).
Use GitHub’s **Download raw file** button and open the file in an editor such as
**VS Code**. [Getting all the accompanying files](example-source.md).

## Give students something to work on

Copy this activity into your Quarto page and adapt its task to your lesson.

````markdown
```{.pyodide-python}
#| task: Use the loop to add the values and print their total.
values = [3, 5, 2]
total = 0
for value in values:
    total = value  # TODO: keep the running total
print(total)
```
````

Write the opening as `{.pyodide-python}`, with a dot. Every Quarto version reads this form as a code block for the extension. Older pages write `{pyodide-python}` without the dot; both forms give the same cell, labels, saved work and notebook download. Put the label and every option in `#|` lines at the top of the cell, not on the fence line; the render warns about an id or an option written there.

Students can edit every line and use Run to see the output. The task line tells feedback what the experiment is about. Ask students to predict the result, run the code, then explain what they would change.

## Try it as a student

Make a plausible mistake, then correct it. Does the task give enough information?
Does the feedback help with the next step? Try a correct response as well as an
incomplete one. Adjust the instructions until the activity supports the learning
goal you had in mind.

## Stop a run and keep the draft

**Stop** keeps the text in the editor. An interruption can preserve the current
Python variables. If Python has to restart, the page warns the student that
the variables were reset. Hidden `context: setup` cells run again before the
next student run. An interactive cell stopped during automatic startup waits
for the student to press **Run**. Run a plot again to restore its controls.

## Continue in Jupyter

Change the loop above without running it. In **Settings**, open **Answers &
storage**, choose **Export my answers**, then **Download Jupyter notebook
(.ipynb)**. Open the file in Jupyter with a Python 3 kernel. Your edit is there.
The download uses the current editor text and starts with empty outputs.

Give setup cells an explicit `context: setup`. They appear at the start of the
notebook so students can run them first. Keep solutions out of setup. The
download skips `include: false` cells. Students may need to install packages
or supply data files in Jupyter. On a mixed lesson page they can follow links
back to the original exercises to check their work. Edits in Jupyter stay in
the file until students paste them back into the course.

## Choose the kind of help

A *feedback policy* is a named set of instructions for the help you want to offer.
For example, you might want a question during practice and a fuller explanation
afterwards. Put the instructions in a file such as `feedback.yml`:

```yaml
ai-feedback:
  policies:
    gentle-coach:
      max-words: 120
      steps:
        - step-prompt: Ask one useful question without giving the answer.
        - step-prompt: Explain the relevant idea and suggest a next step.
```

Load it in the page's front matter:

```yaml
ai-feedback:
  page-policy-files: feedback.yml
  page-policy: gentle-coach
```

Select it in an exercise with `#| feedback-policy: gentle-coach`.
Keep the instructions in YAML; the exercise contains only their name. You can
reuse the same instructions in many activities. Each successful Feedback request
moves to the next hint, and the final hint repeats. A new Check or Run starts
the sequence again by default.

## Help feedback stay close to your lesson

Feedback normally uses nearby explanatory text. Put the method or terminology
you have taught before the activity. For a particular definition or formula,
you can select a named passage instead. Use `context: none` when the activity
should stand on its own (on text activities, write `context="none"`). For
Python exploration, use `feedback-context` to distinguish this from execution
settings. [Detailed context options](reference.md).

## Let students ask for feedback

With the default **Copy prompt** setting, Feedback prepares a message containing
the task and current response. Copy it into an AI chat you already use. For a
reply inside the exercise page, use the AI service arranged for your course;
the connection details are in the [setup guide](installation.md).

[All options](reference.md) · [Project overview](../README.md)
