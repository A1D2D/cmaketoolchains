const vscode = acquireVsCodeApi();
window.onerror = (message) => vscode.postMessage({ type: 'error', message: String(message) });

const $ = (id) => document.getElementById(id);
const list = $('target-list');
const fields = [...document.querySelectorAll('#editor .field-input :is(input, select, textarea)[id]')];
const maps = ['environment', 'debugOptions.sourceMappings'];
let draft = [];
let selected = 0;
let dirty = false;
let version = 0;
const requests = new Map();
// Text that can't be parsed yet, per configuration
const invalid = new Map();

function read(config, path) {
   return path.split('.').reduce((o, k) => o?.[k], config);
}

function write(config, path, value) {
   const [first, second] = path.split('.');
   const owner = second ? (config[first] ??= {}) : config;
   if (value === undefined) {
      delete owner[second ?? first];
   } else {
      owner[second ?? first] = value;
   }
}

function setValue(config, key, input) {
   let value = input.type === 'checkbox' ? input.checked || undefined : input.value || undefined;
   if (key === 'name' || key === 'target') {
      value = input.value;
   } else if (key === 'programArgs') {
      const args = input.value.split('\n').filter(Boolean);
      value = args.length ? args : undefined;
   } else if (maps.includes(key)) {
      const rows = input.value.split('\n').filter((r) => r.trim());
      const bad = invalid.get(config) ?? {};
      if (rows.some((r) => r.indexOf('=') < 1)) {
         bad[key] = input.value;
         invalid.set(config, bad);
         return changed();
      }
      delete bad[key];
      if (!Object.keys(bad).length) {
         invalid.delete(config);
      }
      value = rows.length
         ? Object.fromEntries(rows.map((r) => [r.slice(0, r.indexOf('=')).trim(), r.slice(r.indexOf('=') + 1)]))
         : undefined;
   } else if (key === 'debugger' && value) {
      config.debugger = value;
   }
   write(config, key, value);
   changed();
}

function show(input, config, key) {
   let value = read(config, key);
   if (input.type === 'checkbox') {
      input.checked = !!value;
      return;
   }
   if (maps.includes(key)) {
      value = invalid.get(config)?.[key] ?? Object.entries(value ?? {}).map(([k, v]) => `${k}=${v}`).join('\n');
   } else if (key === 'programArgs') {
      value = (value ?? []).join('\n');
   }
   value ??= '';
   if (input.tagName === 'SELECT' && ![...input.options].some((o) => o.value === value)) {
      input.add(new Option(value, value));
   }
   input.value = value;
}

function updateButtons() {
   const names = draft.map((c) => (c.name || '').trim());
   const points = draft.flatMap((c) => c.debugOptions?.breakpoints ?? []);
   let error = '';
   if (names.some((n) => !n)) {
      error = 'Every configuration needs a name.';
   } else if (new Set(names).size !== names.length) {
      error = 'Configuration names must be unique.';
   } else if (draft.some((c) => !(c.target || '').trim())) {
      error = 'Every configuration needs a target.';
   } else if (draft.some((c) => invalid.has(c))) {
      error = 'Environment and mapping lines must look like KEY=VALUE.';
   } else if (points.some((p) => (p.type === 'source' ? !p.file || !(p.line >= 1) : !p.name))) {
      error = 'Breakpoints need a file and line, or a function name.';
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
   vscode.postMessage({ type: 'draft', configs: draft });
   updateButtons();
}

function ask(item, key, value) {
   const request = String(Math.random());
   requests.set(request, { config: draft[selected], item, key });
   vscode.postMessage({ type: 'browse', key, request, value });
}

function box(point, key, placeholder, type = 'text') {
   const input = Object.assign(document.createElement('input'), { type, placeholder, title: placeholder });
   input.value = point[key] ?? '';
   input.oninput = () => {
      const value = type === 'number' ? Number(input.value) : input.value;
      if (value) {
         point[key] = value;
      } else {
         delete point[key];
      }
      changed();
   };
   return input;
}

function button(text, title, onclick) {
   return Object.assign(document.createElement('button'), { type: 'button', textContent: text, title, onclick });
}

function breakpointRow(point, index, points) {
   const row = Object.assign(document.createElement('div'), { className: 'breakpoint' });
   const enabled = Object.assign(document.createElement('input'), { type: 'checkbox', title: 'Enabled' });
   enabled.checked = point.enabled !== false;
   enabled.onchange = () => {
      point.enabled = enabled.checked;
      changed();
   };
   const type = document.createElement('select');
   type.append(new Option('source'), new Option('function'));
   type.value = point.type;
   type.onchange = () => {
      point.type = type.value;
      for (const key of point.type === 'source' ? ['name'] : ['file', 'line', 'logMessage']) {
         delete point[key];
      }
      render();
      changed();
   };
   row.append(enabled, type);
   if (point.type === 'source') {
      row.append(
         box(point, 'file', 'File'),
         button('📁', 'Browse', () => ask(point, 'file')),
         box(point, 'line', 'Line', 'number'),
         box(point, 'logMessage', 'Log message'),
      );
   } else {
      row.append(box(point, 'name', 'Function name'));
   }
   row.append(
      box(point, 'condition', 'Condition'),
      box(point, 'hitCondition', 'Hit condition'),
      button('–', 'Remove breakpoint', () => {
         points.splice(index, 1);
         render();
         changed();
      }),
   );
   return row;
}

function render() {
   list.replaceChildren(...draft.map((c) => new Option(c.name || '(unnamed)')));
   list.selectedIndex = draft.length ? selected : -1;
   const config = draft[selected];
   $('editor').hidden = !config;
   $('empty').hidden = !!config;
   if (config) {
      fields.forEach((input) => show(input, config, input.id));
      const points = config.debugOptions?.breakpoints ?? [];
      $('breakpoints').replaceChildren(...points.map(breakpointRow), $('addBreakpoint'));
   }
   updateButtons();
}

for (const input of fields) {
   input.oninput = () => {
      setValue(draft[selected], input.id, input);
      if (input.id === 'name') {
         list.options[selected].text = input.value || '(unnamed)';
      }
   };
}

for (const b of document.querySelectorAll('[data-browse]')) {
   b.onclick = () => ask(draft[selected], b.dataset.browse);
}

function update() {
   render();
   changed();
}

function insert(config) {
   draft.push(config);
   selected = draft.length - 1;
   update();
}

function move(step) {
   const to = selected + step;
   [draft[selected], draft[to]] = [draft[to], draft[selected]];
   selected = to;
   update();
}

list.onchange = () => {
   selected = list.selectedIndex;
   render();
};
$('up').onclick = () => move(-1);
$('down').onclick = () => move(1);
$('add').onclick = () =>
   insert({ name: 'New configuration', type: 'cmake-toolchains', request: 'launch', target: '', debugger: 'cppdbg' });
$('duplicate').onclick = () => {
   const copy = structuredClone(draft[selected]);
   copy.name += ' copy';
   if (invalid.has(draft[selected])) {
      invalid.set(copy, { ...invalid.get(draft[selected]) });
   }
   insert(copy);
};
$('remove').onclick = () => {
   draft.splice(selected, 1);
   selected = Math.max(0, Math.min(selected, draft.length - 1));
   update();
};
$('addBreakpoint').onclick = () => {
   const options = (draft[selected].debugOptions ??= {});
   (options.breakpoints ??= []).push({ type: 'source', enabled: true, file: '', line: 1 });
   update();
};
$('save').onclick = () => vscode.postMessage({ type: 'save', configs: draft, version });
$('reload').onclick = () => vscode.postMessage({ type: 'load' });

window.addEventListener('message', ({ data }) => {
   if (data.type === 'load') {
      draft = data.configs;
      selected = 0;
      dirty = false;
      $('target-options').replaceChildren(...[...new Set(data.targets ?? [])].map((t) => new Option(t, t)));
      invalid.clear();
      requests.clear();
      render();
   } else if (data.type === 'saved' && data.version === version) {
      dirty = false;
      updateButtons();
   } else if (data.type === 'picked') {
      const target = requests.get(data.request);
      requests.delete(data.request);
      if (target && draft.includes(target.config)) {
         write(target.item, target.key, data.path);
         update();
      }
   }
});

vscode.postMessage({ type: 'load' });
