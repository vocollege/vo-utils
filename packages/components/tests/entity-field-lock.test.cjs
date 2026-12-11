const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, beforeEach, afterEach } = require('node:test');
const appRequire = require('node:module').createRequire(path.resolve(__dirname, '../../../../vo-admin/package.json'));
const { JSDOM } = appRequire('jsdom');
const dom = new JSDOM('<main></main>');
Object.assign(global, { window: dom.window, document: dom.window.document, navigator: dom.window.navigator });
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = appRequire('react');
const { act } = React;
const { createRoot } = appRequire('react-dom/client');

const modules = {};
const html = React.createElement;
let root, timers, requests, errors, inputs, buttons, rows;
let timerId = 0;

function Button(props) {
  const name = props['aria-label'] || props.children;
  buttons.set(name, props);
  return html('button', { disabled: props.disabled, onClick: props.onClick }, name);
}

function mock(name) {
  if (name === 'react') return React;
  if (name === 'clsx') return () => '';
  if (name === './styles') return { useStyles: () => ({}) };
  if (name === './EntityPickerDialog') return load('EntityPicker/EntityPickerDialog');
  if (name === '../EntityPicker') return load('EntityPicker/EntityPicker');
  if (name === '@apollo/client') return { useApolloClient: client => client };
  if (name === '@vocollege/app') return { SEARCH_CONTENT: {}, getTemporaryId: () => 'new' };
  if (name === 'react-toastify') return { toast: { error: error => errors.push(error) } };
  if (name.endsWith('/I18n')) return { get: { actions: { create: 'Create' }, entities: { label: { search: 'Search' } }, misc: {} } };
  if (name.endsWith('/Button') || name.endsWith('/IconButton')) return Button;
  if (name.endsWith('/VoTextField')) return props => {
    inputs.set(props.name, props);
    return html('input', { 'aria-label': props.name, ref: props.inputRef, value: props.value, readOnly: true });
  };
  if (name.endsWith('/ListItemText')) return props => props.primary;
  if (name.endsWith('/ListItem')) return props => {
    rows.push(props.onClick);
    return html('li', null, props.children);
  };
  return props => props.children || null;
}

function load(component) {
  if (modules[component]) return modules[component];
  const file = path.resolve(__dirname, '../dist/Form/fields', component + '.js');
  const mod = { exports: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: mod, exports: mod.exports, require: mock, window }, { filename: file });
  return modules[component] = mod.exports.default;
}

const Field = load('EntityField/EntityField');
const client = {
  query(options) {
    return new Promise((resolve, reject) => requests.push({
      term: options.variables.search,
      ok(title) { resolve({ data: { searchContent: [{ type: 'Group', id: title, title }] } }); },
      fail() { reject(Error('stale error')); },
    }));
  },
};

beforeEach(() => {
  timers = new Map();
  requests = [];
  errors = [];
  inputs = new Map();
  buttons = new Map();
  rows = [];
  window.setTimeout = callback => { timers.set(++timerId, callback); return timerId; };
  window.clearTimeout = id => timers.delete(id);
  root = createRoot(document.querySelector('main'));
});

afterEach(async () => {
  await act(() => root.unmount());
  assert.equal(timers.size, 0);
});

const flush = () => act(() => {
  for (const [id, callback] of [...timers]) {
    timers.delete(id);
    void callback();
  }
});
const click = key => act(() => buttons.get(key).onClick());
const type = value => act(() => inputs.get('entity_picker_field').onChange({ target: { value } }));
const render = (props = {}) => act(() => root.render(html(Field, {
  name: 'group', value: 'Original', dialog: { types: ['Group'], client }, ...props,
})));

test('A → B → A compares request identity even for identical terms and ignores stale errors', async () => {
  const selected = [];
  await render({ onChange: item => selected.push(item.title) });
  await click('Search');
  for (const term of ['Alpha', 'Bravo', 'Alpha']) {
    await type(term);
    await flush();
  }
  assert.deepEqual(requests.map(r => r.term), ['Alpha', 'Bravo', 'Alpha']);
  await act(() => requests[2].ok('latest'));
  const selectLatest = rows.at(-1);
  await act(() => requests[0].ok('old'));
  await act(() => requests[1].fail());
  assert.equal(document.querySelector('li').textContent, 'latest');
  assert.deepEqual(errors, []);
  await act(() => selectLatest());
  assert.deepEqual(selected, ['latest']);
  assert.equal(document.querySelector('li'), null);
});

test('locking closes the session, preserves display and discards its callbacks after unlocking', async () => {
  const writes = [];
  const props = {
    onChange: () => writes.push('override'), onReset: () => writes.push('reset'),
    createCallback: () => writes.push('create'),
    dialog: { types: ['Group'], client, onSelect: item => writes.push(item.title) },
  };
  await render(props);
  const openOld = buttons.get('Search').onClick;
  const reset = buttons.get('clear entity field').onClick;
  const create = buttons.get('Create').onClick;
  await click('Search');
  await type('first');
  await flush();
  await act(() => requests[0].ok('old row'));
  const selectOld = rows.at(-1);
  const closeOld = buttons.get('close').onClick;
  await type('second');
  await flush();
  await type('pending');
  const overrideValue = { id: 'stale', title: 'override', type: 'Group' };
  await render({ ...props, disabled: true, overrideValue });
  assert.equal(timers.size, 0);
  assert.equal(inputs.get('group').value, 'Original');
  assert.equal(document.querySelector('input[aria-label="entity_picker_field"]'), null);
  for (const name of ['clear entity field', 'Create', 'Search']) assert.equal(buttons.get(name).disabled, true);
  await act(() => { openOld(); reset(); create(); selectOld(); });
  await render({ ...props, overrideValue });
  await act(() => openOld());
  assert.equal(document.querySelector('input[aria-label="entity_picker_field"]'), null);
  await click('Search');
  await act(() => { selectOld(); closeOld(); reset(); create(); requests[1].ok('late'); });
  assert.equal(document.querySelector('li'), null);
  assert.ok(document.querySelector('input[aria-label="entity_picker_field"]'));
  assert.deepEqual(writes, []);
  await type('current');
  await flush();
  await act(() => requests[2].ok('current row'));
  await act(() => rows.at(-1)());
  assert.deepEqual(writes, ['current row']);
});

test('shortening input, closing, and unmounting discard scheduled work', async () => {
  await render();
  await click('Search');
  await type('query');
  await type('q');
  await flush();
  assert.equal(requests.length, 0);
  await type('before closing');
  await click('close');
  assert.equal(timers.size, 0);
  await click('Search');
  await type('before unmount');
  await act(() => root.render(null));
  assert.equal(timers.size, 0);
  assert.equal(requests.length, 0);
});

test('each open picker owns its debounce and older rows cannot commit after a new search', async () => {
  const selected = [];
  const dialog = { open: true, client, types: ['Group'], onSelect: item => selected.push(item.title) };
  const Dialog = load('EntityPicker/EntityPickerDialog');
  await act(() => root.render(html(Dialog, dialog)));
  await type('Alpha');
  const other = createRoot(document.createElement('div'));
  try {
    await act(() => other.render(html(Dialog, dialog)));
    await type('Bravo');
    await flush();
    assert.deepEqual(requests.map(request => request.term), ['Alpha', 'Bravo']);
    await act(() => requests[0].ok('first'));
    const selectFirst = rows.at(-1);
    await type('next');
    await act(() => selectFirst());
    assert.deepEqual(selected, []);
    await flush();
    await act(() => requests[2].ok('next result'));
    await act(() => rows.at(-1)());
    assert.deepEqual(selected, ['next result']);
  } finally {
    await act(() => other.unmount());
  }
});
