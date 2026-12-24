const vscode = acquireVsCodeApi();
window.onerror = (message) => vscode.postMessage({ type: 'error', message: String(message) });

const $ = (id) => document.getElementById(id);
const list = $('toolchain-list');
let draft = [];
let selected = 0;
let dirty = false;
let version = 0;
const requests = new Map();
const fields = ['name', 'platform', 'toolsetFolder', 'environmentScript', 'cmake', 'buildTool',
   'ccompiler', 'cppcompiler', 'linker', 'debugger', 'cmakeOptions'];
const optional = ['platform', 'environmentScript', 'linker', 'debugger', 'cmakeOptions'];

function updateButtons() {
   let error = '';
   const names = draft.map((t) => (t.name || '').trim());
   if (names.some((n) => !n)) {
      error = 'Every toolchain needs a name.';
   } else if (new Set(names).size !== names.length) {
      error = 'Toolchain names must be unique.';
   }
   const item = draft[selected];
   $('error').textContent = error;
   $('save').disabled = !dirty || !!error;
   $('duplicate').disabled = $('remove').disabled = !item;
   $('up').disabled = !item || selected === 0;
   $('down').disabled = !item || selected === draft.length - 1;
}

function changed() {
   dirty = true;
   version++;
   vscode.postMessage({ type: 'draft', toolchains: draft });
   updateButtons();
}

function renderList() {
   list.replaceChildren(...draft.map((t, i) => new Option(t.name || '(unnamed)', i)));
   list.selectedIndex = draft.length ? selected : -1;
}

function show(input, t, key) {
   const value = key === 'cmakeOptions' ? (t[key] || []).join('\n') : t[key] || '';
   // Keep a saved value that is not in the dropdown, so it is not silently lost
   if (input.tagName === 'SELECT' && ![...input.options].some((o) => o.value === value)) {
      input.add(new Option(value, value));
   }
   input.value = value;
}

function setValue(t, key, text) {
   const value = key === 'cmakeOptions' ? text.split('\n').map((s) => s.trim()).filter(Boolean) : text;
   if (optional.includes(key) && !value.length) {
      delete t[key];
   } else {
      t[key] = value;
   }
   changed();
}

function render() {
   renderList();
   const item = draft[selected];
   $('editor').hidden = !item;
   $('empty').hidden = !!item;
   if (item) {
      for (const key of fields) {
         show($(key), item, key);
      }
   }
   updateButtons();
}

for (const key of fields) {
   $(key).oninput = () => {
      setValue(draft[selected], key, $(key).value);
      if (key === 'name') {
         renderList();
      }
   };
}

for (const button of document.querySelectorAll('[data-browse], [data-search]')) {
   button.onclick = () => {
      const { browse, search } = button.dataset;
      const key = browse || search;
      const request = String(Math.random());
      requests.set(request, { item: draft[selected], key });
      vscode.postMessage({ type: browse ? 'browse' : 'search', key, request, value: $(key).value });
   };
}

function insert(item) {
   draft.push(item);
   selected = draft.length - 1;
   changed();
   render();
}

function move(step) {
   const to = selected + step;
   [draft[selected], draft[to]] = [draft[to], draft[selected]];
   selected = to;
   changed();
   render();
}

list.onchange = () => {
   selected = list.selectedIndex;
   render();
};
$('up').onclick = () => move(-1);
$('down').onclick = () => move(1);
$('add').onclick = () => insert({ name: 'New toolchain', toolsetFolder: '', cmake: '', buildTool: '', ccompiler: '', cppcompiler: '' });
$('duplicate').onclick = () => {
   const copy = structuredClone(draft[selected]);
   copy.name += ' copy';
   insert(copy);
};
$('remove').onclick = () => {
   draft.splice(selected, 1);
   selected = Math.max(0, Math.min(selected, draft.length - 1));
   changed();
   render();
};
$('save').onclick = () => vscode.postMessage({ type: 'save', toolchains: draft, version });
$('reload').onclick = () => vscode.postMessage({ type: 'load' });

window.addEventListener('message', ({ data }) => {
   if (data.type === 'load') {
      draft = data.toolchains;
      selected = 0;
      dirty = false;
      requests.clear();
      render();
   } else if (data.type === 'saved' && data.version === version) {
      dirty = false;
      updateButtons();
   } else if (data.type === 'picked') {
      const target = requests.get(data.request);
      requests.delete(data.request);
      if (target && draft.includes(target.item)) {
         setValue(target.item, target.key, data.path);
         render();
      }
   }
});

vscode.postMessage({ type: 'load' });
