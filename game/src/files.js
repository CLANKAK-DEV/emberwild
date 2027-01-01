// Writes a small text file to the player's downloads, and reads one the player picks. Nothing is sent anywhere.

export function saveText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // phones may ask first, and read it only then
}

let chooser = null;
/** Opens the browser's file chooser, which works only inside a click or key press. Calls done with the text, or null if it cannot be read. */
export function pickText(max, done) {
  const input = document.createElement('input'); chooser?.remove(); chooser = input; input.type = 'file'; input.hidden = true; // no "accept": some phones would grey out a good file
  input.onchange = () => { const f = input.files[0]; if (f) (f.size > max ? Promise.resolve(null) : f.text()).then(done, () => done(null)); };
  document.body.append(input); input.click(); // kept in the page, or older iPhones forget it
}
