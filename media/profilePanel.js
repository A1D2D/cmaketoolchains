const vscode = acquireVsCodeApi();
window.onerror = (message) => vscode.postMessage({ type: 'error', message: String(message) });

const $ = (id) => document.getElementById(id);
const list = $('profile-list');
let draft = [];
let selected = 0;
let dirty = false;
let version = 0;
const requests = new Map();
const fields = ['name', 'platform', 'buildType', 'toolchain', 'generator', 'buildDirectory',
   'cmakeOptions', 'buildOptions', 'environment'];
const optional = ['platform', 'buildDirectory', 'cmakeOptions', 'buildOptions'];
const lines = ['cmakeOptions', 'buildOptions'];
// Keeps environment text that can't be parsed yet
const invalidEnv = new Map();
let toolchains = [];

function updateButtons() {
   let error = '';
   const keys = draft.map((p) => `${(p.name || '').trim()}|${p.platform || ''}`);
   if (draft.some((p) => !(p.name || '').trim())) {
      error = 'Every profile needs a name.';
   } else if (new Set(keys).size !== keys.length) {
      error = 'Profile names must be unique per platform.';
   } else if (draft.some((p) => invalidEnv.has(p))) {
      error = 'Each variable line must look like KEY=VALUE.';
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
   vscode.postMessage({ type: 'draft', profiles: draft });
   updateButtons();
}

function renderList() {
   list.replaceChildren(...draft.map((t, i) => new Option(t.name || '(unnamed)', i)));
   list.selectedIndex = draft.length ? selected : -1;
}

function show(input, p, key) {
   let value = p[key] || '';
   if (key === 'environment') {
      const pairs = Object.entries(p.environment || {}).map(([k, v]) => `${k}=${v}`);
      value = invalidEnv.get(p) ?? pairs.join('\n');
   } else if (lines.includes(key)) {
      value = (p[key] || []).join('\n');
   }
   if (key === 'toolchain') {
      $('toolchain-options').replaceChildren(...toolchains.map((n) => new Option(n, n)));
   } else if (input.tagName === 'SELECT' && ![...input.options].some((o) => o.value === value)) {
      input.add(new Option(value, value));
   }
   input.value = value;
}

function setValue(p, key, text) {
   if (key === 'environment') {
      const rows = text.split('\n').filter((r) => r.trim());
      if (rows.some((r) => r.indexOf('=') < 1)) {
         invalidEnv.set(p, text);
      } else {
         invalidEnv.delete(p);
         p.environment = Object.fromEntries(
            rows.map((r) => [r.slice(0, r.indexOf('=')).trim(), r.slice(r.indexOf('=') + 1)]),
         );
         if (!rows.length) {
            delete p.environment;
         }
      }
   } else {
      const value = lines.includes(key) ? text.split('\n').map((s) => s.trim()).filter(Boolean) : text;
      if (optional.includes(key) && !value.length) {
         delete p[key];
      } else {
         p[key] = value;
      }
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
$('add').onclick = () => insert({ name: 'New profile', buildType: 'Debug', toolchain: toolchains[0] || '', generator: 'Ninja' });
$('duplicate').onclick = () => {
   const copy = structuredClone(draft[selected]);
   copy.name += ' copy';
   if (invalidEnv.has(draft[selected])) {
      invalidEnv.set(copy, invalidEnv.get(draft[selected]));
   }
   insert(copy);
};
$('remove').onclick = () => {
   draft.splice(selected, 1);
   selected = Math.max(0, Math.min(selected, draft.length - 1));
   changed();
   render();
};
$('save').onclick = () => vscode.postMessage({ type: 'save', profiles: draft, version });
$('reload').onclick = () => vscode.postMessage({ type: 'load' });

window.addEventListener('message', ({ data }) => {
   if (data.type === 'load') {
      draft = data.profiles;
      toolchains = data.toolchains;
      invalidEnv.clear();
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
   } else if (data.type === 'toolchains') {
      // Refresh the dropdown only, so unsaved profile edits survive
      toolchains = data.toolchains;
      render();
   }
});

vscode.postMessage({ type: 'load' });
