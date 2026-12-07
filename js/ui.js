// Wires the page: read the files, show a live preview, place the name, build the zip.
import * as pdfjsLib from '../vendor/pdf.min.mjs';
import { readNames, safeFileNames, canvasToPdf } from './certs.js';
import { stampCertificates, templateSize, checkFontFile, widestName } from './stamp.js';
import { readSheetRows } from './sheet.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';

const $ = (id) => document.getElementById(id);
const SAMPLE_NAME = 'Nur Aisyah binti Abdullah';

const state = {
  template: null, // Uint8Array
  pageW: 0,
  pageH: 0,
  names: [],
  fontBytes: null, // uploaded font
  x: 0,
  y: 0,
  scale: 1,
};

function options() {
  const hex = $('color').value;
  const font = $('font').value === 'custom' ? state.fontBytes : $('font').value;
  return {
    x: state.x,
    y: state.y,
    size: Number($('size').value) || 36,
    maxWidth: (state.pageW * Number($('width').value)) / 100,
    color: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
    font,
  };
}

function say(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

async function readFile(input) {
  return new Uint8Array(await input.files[0].arrayBuffer());
}

function refreshButton() {
  const ready = state.template && state.names.length > 0;
  $('generate').disabled = !ready;
  $('generate-help').textContent = ready
    ? `${state.names.length} certificates will be made.`
    : 'Choose a template and a list of names first.';
}

// --- preview -------------------------------------------------------------

let previewTimer = 0;
let previewRun = 0;

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(renderPreview, 200);
}

async function renderPreview() {
  if (!state.template) return;
  const run = ++previewRun;
  try {
    const longest = state.names.length ? await widestName(state.names, options().font) : SAMPLE_NAME;
    const { pages } = await stampCertificates(state.template, [longest], options());
    const pdf = await pdfjsLib.getDocument({ data: pages[0] }).promise;
    const page = await pdf.getPage(1);
    const canvas = $('canvas');
    const scale = ((canvas.parentElement.clientWidth - 32) / state.pageW) * (window.devicePixelRatio || 1);
    const viewport = page.getViewport({ scale });
    // Render off-screen: previews can overlap, and pdf.js must not draw two at once on one canvas.
    const scratch = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
    await page.render({ canvasContext: scratch.getContext('2d'), viewport }).promise;
    pdf.destroy();
    if (run !== previewRun) return; // a newer preview has started
    state.scale = scale;
    canvas.width = scratch.width;
    canvas.height = scratch.height;
    canvas.getContext('2d').drawImage(scratch, 0, 0);
    canvas.hidden = false;
    $('preview-hint').textContent = state.names.length
      ? `Showing the widest name, “${longest}”. Click where the name should go.`
      : 'Showing a sample name. Click where the name should go.';
    if ($('message').classList.contains('error')) say('');
  } catch (e) {
    if (run === previewRun) say(e.message, true); // an older preview's error must not hide a newer one
  }
}

// Tell screen reader users where the name now sits, as a share of the page.
function announcePlace() {
  const across = Math.round((state.x / state.pageW) * 100);
  const up = Math.round((state.y / state.pageH) * 100);
  $('place').textContent = `Name centre moved to ${across}% across, ${up}% up the page`;
}

$('canvas').addEventListener('click', (e) => {
  const canvas = e.currentTarget;
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
  Object.assign(state, canvasToPdf(px, py, state.scale, state.pageH));
  announcePlace();
  renderPreview();
});

// Arrow keys nudge the name 5 pt (Shift: 20 pt), so placing works without a mouse.
$('canvas').addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 20 : 5;
  const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (!move) return;
  e.preventDefault();
  state.x += move[0];
  state.y += move[1];
  announcePlace();
  schedulePreview();
});

// --- inputs --------------------------------------------------------------

$('template').addEventListener('change', async (e) => {
  if (!e.target.files.length) return;
  try {
    const bytes = await readFile(e.target);
    const { width, height } = await templateSize(bytes);
    Object.assign(state, { template: bytes, pageW: width, pageH: height, x: width / 2, y: height / 2 });
    $('template-status').textContent = e.target.files[0].name;
    $('template-status').parentElement.classList.add('done');
    say('');
    refreshButton();
    renderPreview();
  } catch (err) {
    say(err.message, true);
  }
});

$('names').addEventListener('change', async (e) => {
  if (!e.target.files.length) return;
  try {
    const bytes = await readFile(e.target);
    state.names = readNames(readSheetRows(bytes, e.target.files[0].name));
    const peek = $('name-peek');
    peek.replaceChildren(...state.names.slice(0, 5).map((n) => Object.assign(document.createElement('li'), { textContent: n })));
    if (state.names.length > 5) peek.append(Object.assign(document.createElement('li'), { textContent: `…and ${state.names.length - 5} more` }));
    $('names-status').textContent = `${e.target.files[0].name}: ${state.names.length} names`;
    $('names-status').parentElement.classList.add('done');
    say(state.names.length ? '' : 'No names found in that file', state.names.length === 0);
    refreshButton();
    schedulePreview();
  } catch {
    say("That file can't be read. Save it as .xlsx or .csv and try again.", true);
  }
});

$('font-file').addEventListener('change', async (e) => {
  if (!e.target.files.length) return;
  const bytes = await readFile(e.target);
  try {
    checkFontFile(bytes);
  } catch (err) {
    e.target.value = ''; // keep the font that was there before
    say(err.message, true);
    return;
  }
  state.fontBytes = bytes;
  say('');
  const custom = $('font').querySelector('option[value="custom"]');
  custom.disabled = false;
  custom.textContent = e.target.files[0].name;
  $('font').value = 'custom';
  schedulePreview();
});

for (const id of ['font', 'size', 'color', 'width']) $(id).addEventListener('input', schedulePreview);
$('width').addEventListener('input', () => { $('width-out').textContent = `${$('width').value}%`; });

// --- generate ------------------------------------------------------------

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const bar = $('progress');
  // Snapshot the inputs and lock them, so picking a new list mid-way can't mix up names and pages.
  const { template, names } = state;
  const controls = [...$('form').querySelectorAll('input, select, button')];
  controls.forEach((c) => { c.disabled = true; });
  bar.hidden = false;
  say(`Making 0 of ${names.length}…`);
  try {
    const { pages, all } = await stampCertificates(template, names, options(), (done, total) => {
      bar.value = done / total;
      if (done % 10 === 0 || done === total) say(`Making ${done} of ${total}…`);
    });
    const zip = new window.JSZip();
    // Per-person files go in a folder so a person named "ALL" can't replace ALL.pdf.
    safeFileNames(names).forEach((file, i) => zip.file(`certificates/${file}`, pages[i]));
    zip.file('ALL.pdf', all);
    const blob = await zip.generateAsync({ type: 'blob' });
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'certificates.zip' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    say(`Done: ${pages.length} certificates in certificates.zip, plus ALL.pdf for printing`);
  } catch (err) {
    say(err.message, true);
  } finally {
    bar.hidden = true;
    controls.forEach((c) => { c.disabled = false; });
    $('font').querySelector('option[value="custom"]').disabled = !state.fontBytes;
    refreshButton();
  }
});

window.addEventListener('resize', schedulePreview);
