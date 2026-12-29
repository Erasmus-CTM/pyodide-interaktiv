// SPDX-License-Identifier: AGPL-3.0-or-later
// Call from the user gesture itself. Only the caller reads or stores files.
window.CTMFilePicker = Object.freeze({
  pick({accept = "", multiple = false} = {}) {
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.hidden = true;
      input.accept = accept;
      input.multiple = multiple;
      function cleanup() {
        input.onchange = input.oncancel = input.onerror = null;
        input.remove();
      }
      input.onchange = () => {
        cleanup();
        resolve(Array.from(input.files));
      };
      input.oncancel = () => {
        cleanup();
        resolve([]);
      };
      input.onerror = () => {
        cleanup();
        reject(new Error("Could not open the file picker."));
      };
      try {
        document.body.append(input);
        if (input.showPicker) input.showPicker();
        else input.click();
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }
});
