// Wires the page: read the files, show a live preview, place the name, build the zip.
import * as pdfjsLib from '../vendor/pdf.min.mjs';
import { readNames, pastedRows, safeFileNames, canvasToPdf, fitSize, textOrigin } from './certs.js';
import { stampCertificates, templateSize, checkFontFile, widestName } from './stamp.js';
import { readSheetRows } from './sheet.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';

const $ = (id) => document.getElementById(id);
const SAMPLE_NAME = 'Nur Aisyah binti Abdullah';

const state = {
  template: null, // Uint8Array
  pageW: 0,
  pageH: 0,
  names: [], // the names in use: from the file or the text box, whichever is chosen
  fileNames: [],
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
  // On a phone the note sits far below the step that caused it, so bring it into view.
  if (isError && text) $('message').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function readFile(input) {
  return new Uint8Array(await input.files[0].arrayBuffer());
}

function refreshButton() {
  const ready = state.template && state.names.length > 0;
  $('generate').disabled = !ready;
  const missing = [!state.template && 'the certificate (step 1)', !state.names.length && 'the list of names (step 2)'].filter(Boolean);
  $('generate-help').textContent = ready
    ? `${state.names.length} certificates will be made.`
    : `Still needed: ${missing.join(' and ')}.`;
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
    if (run !== previewRun || dragging) return; // a newer preview has started, or the name is being dragged
    state.scale = scale;
    state.previewName = longest;
    canvas.width = scratch.width;
    canvas.height = scratch.height;
    canvas.getContext('2d').drawImage(scratch, 0, 0);
    canvas.hidden = false;
    $('preview-hint').textContent = state.names.length
      ? `Click on the certificate where the name should go. It shows the longest name, “${longest}”, so you can check it fits.`
      : 'Click on the certificate where the name should go. This is a sample name.';
    if ($('message').classList.contains('error')) say('');
    if (state.bgScale !== scale) await renderBackground(scale);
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

// The template alone, at the preview's scale, kept for the quick redraw while dragging.
async function renderBackground(scale) {
  const pdf = await pdfjsLib.getDocument({ data: state.template.slice() }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale });
  const bg = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
  await page.render({ canvasContext: bg.getContext('2d'), viewport }).promise;
  pdf.destroy();
  if (scale === state.scale) Object.assign(state, { bg, bgScale: scale });
}

// Close browser look-alikes of the PDF fonts, for the quick redraw only.
const QUICK_FONTS = {
  TimesRomanBold: 'bold PXpx "Times New Roman", Times, serif',
  TimesRomanBoldItalic: 'italic bold PXpx "Times New Roman", Times, serif',
  HelveticaBold: 'bold PXpx Arial, Helvetica, sans-serif',
  custom: 'PXpx cert-stamp-custom',
};

// Redraw the preview at once, with the browser drawing the name, so it follows the pointer.
// The exact PDF preview replaces it when the pointer is let go.
function drawQuick() {
  const canvas = $('canvas');
  if (canvas.hidden || state.bgScale !== state.scale) return;
  const ctx = canvas.getContext('2d');
  const o = options();
  const s = state.scale;
  const name = state.previewName;
  const widthAt = (pt) => {
    ctx.font = QUICK_FONTS[$('font').value].replace('PX', pt * s);
    return ctx.measureText(name).width / s;
  };
  const size = fitSize(widthAt, o.size, o.maxWidth);
  const { x, y } = textOrigin(o.x, o.y, widthAt(size), size);
  ctx.drawImage(state.bg, 0, 0);
  ctx.fillStyle = $('color').value;
  ctx.fillText(name, x * s, (state.pageH - y) * s);
}

// Show a change now, and the exact preview shortly after.
function previewSoon() {
  previewRun++; // drop any exact preview still on its way, it has the old position
  drawQuick();
  schedulePreview();
}

// Press anywhere on the preview to put the name there, and drag to move it.
let dragging = false;

function placeAt(e) {
  const canvas = $('canvas');
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
  Object.assign(state, canvasToPdf(px, py, state.scale, state.pageH));
  clearTimeout(previewTimer);
  previewRun++;
  drawQuick();
}

$('canvas').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  e.currentTarget.setPointerCapture(e.pointerId);
  e.currentTarget.classList.add('dragging');
  placeAt(e);
});
$('canvas').addEventListener('pointermove', (e) => {
  if (dragging) placeAt(e);
});
for (const type of ['pointerup', 'pointercancel']) {
  $('canvas').addEventListener(type, (e) => {
    if (!dragging) return;
    dragging = false;
    e.currentTarget.classList.remove('dragging');
    announcePlace();
    renderPreview();
  });
}

// Arrow keys nudge the name 5 pt (Shift: 20 pt), so placing works without a mouse.
$('canvas').addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 20 : 5;
  const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (!move) return;
  e.preventDefault();
  state.x += move[0];
  state.y += move[1];
  announcePlace();
  previewSoon();
});

// --- inputs --------------------------------------------------------------

// People often mix up the two files, so name the right step for each kind.
const NOT_PDF = "That isn't a PDF. Step 1 needs the certificate PDF. The Excel list of names goes in step 2.";
const NOT_SHEET = "That isn't an Excel file. Step 2 needs the list of names (.xlsx). The certificate PDF goes in step 1.";
const isPdf = (bytes) => String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';

$('template').addEventListener('change', async (e) => {
  if (!e.target.files.length) return;
  try {
    const bytes = await readFile(e.target);
    if (!isPdf(bytes)) throw new Error(NOT_PDF);
    const { width, height } = await templateSize(bytes);
    Object.assign(state, { template: bytes, pageW: width, pageH: height, x: width / 2, y: height / 2, bgScale: 0 });
    $('template-status').textContent = e.target.files[0].name;
    $('template-title').textContent = 'Certificate chosen. Click here to change it.';
    $('template-status').parentElement.classList.add('done');
    $('remove-template').hidden = false;
    say('');
    refreshButton();
    renderPreview();
  } catch (err) {
    say(err.message, true);
  }
});

$('names').addEventListener('change', async (e) => {
  if (!e.target.files.length) return;
  const bytes = await readFile(e.target);
  if (!/\.(xlsx|xls|csv)$/i.test(e.target.files[0].name)) {
    say(isPdf(bytes) ? NOT_SHEET : "That isn't an Excel file. Step 2 needs the list of names (.xlsx or .csv).", true);
    return;
  }
  const wasTyped = $('source-typed').checked;
  $('source-file').checked = true; // a file dropped on the page while typing switches to the file
  try {
    state.fileNames = readNames(readSheetRows(bytes, e.target.files[0].name));
    $('names-status').textContent = `${e.target.files[0].name}: ${state.fileNames.length} names found. Empty rows, rows hidden in Excel and cells with errors like #N/A are left out.`;
    $('names-status').parentElement.classList.toggle('done', state.fileNames.length > 0);
    $('names-title').textContent = 'List chosen. Click here to change it.';
    useNames();
    if (!state.fileNames.length) say('No names found in that file. Check the names are in the first sheet, under a column called Nama or Name.', true);
    else say(wasTyped ? "Now using the names from the Excel file. The names you typed are kept under “I'll type or paste the names”." : '');
  } catch {
    useNames();
    say("That file can't be opened. Open it in Excel, choose Save As, pick Excel Workbook (.xlsx), and choose the new file here.", true);
  }
});

// Only the chosen source is shown and used; the other keeps its names for if you switch back.
function useNames() {
  const typed = $('source-typed').checked;
  $('from-file').hidden = typed;
  $('from-typed').hidden = !typed;
  state.names = typed ? readNames(pastedRows($('names-text').value)) : state.fileNames;
  if (typed) {
    $('names-text').classList.toggle('done', state.names.length > 0);
    $('typed-status').textContent = state.names.length
      ? `${state.names.length} ${state.names.length === 1 ? 'name' : 'names'} found.`
      : 'Type a name and press Enter for the next one. Or copy the names from Excel, Google Sheets or a message and paste them here. Only the names are printed; other columns, like IC numbers, are not used.';
  }
  const peek = $('name-peek');
  peek.replaceChildren(...state.names.slice(0, 5).map((n) => Object.assign(document.createElement('li'), { textContent: n })));
  if (state.names.length > 5) peek.append(Object.assign(document.createElement('li'), { className: 'more-names', textContent: `…and ${state.names.length - 5} more` }));
  $('peek-title').hidden = state.names.length === 0;
  $('remove-names').hidden = state.names.length === 0;
  refreshButton();
  schedulePreview();
}
for (const id of ['source-file', 'source-typed']) $(id).addEventListener('change', () => { say(''); useNames(); });
// Jump into the box on a click only: arrow keys also fire change, and must stay in the choice.
$('source-typed').closest('label').addEventListener('click', (e) => { if (e.detail) setTimeout(() => $('names-text').focus()); });
$('names-text').addEventListener('input', useNames);

// --- remove and start over ------------------------------------------------

// The words each step shows before anything is chosen, to put back on Remove.
const blank = Object.fromEntries(['template-title', 'template-status', 'names-title', 'names-status'].map((id) => [id, $(id).textContent]));
const putBack = (...ids) => ids.forEach((id) => { $(id).textContent = blank[id]; });

$('remove-template').addEventListener('click', () => {
  if (!confirm(`Remove the certificate “${$('template-status').textContent}”?\n\nYou will need to choose the certificate PDF again.`)) return;
  Object.assign(state, { template: null, pageW: 0, pageH: 0, bg: null, bgScale: 0 });
  previewRun++; // drop any preview still on its way
  $('template').value = '';
  putBack('template-title', 'template-status');
  $('template-status').parentElement.classList.remove('done');
  $('remove-template').hidden = true;
  $('canvas').hidden = true;
  $('preview-hint').textContent = 'Your certificate shows up here after step 1.';
  say('Certificate removed. Choose the certificate PDF again in step 1.');
  refreshButton();
  $('template').focus();
});

$('remove-names').addEventListener('click', () => {
  const typed = $('source-typed').checked;
  const n = state.names.length;
  if (!confirm(`Remove ${n === 1 ? 'the 1 name' : n === 2 ? 'both names' : `all ${n} names`}${typed ? ' you typed' : ' from the Excel file'}?\n\n${typed ? 'The names you typed will be gone.' : 'You will need to choose the Excel file again.'}`)) return;
  if (typed) {
    $('names-text').value = '';
  } else {
    state.fileNames = [];
    $('names').value = '';
    putBack('names-title', 'names-status');
    $('names-status').parentElement.classList.remove('done');
  }
  useNames();
  say('Names removed.');
  (typed ? $('names-text') : $('names')).focus();
});

// A fresh page load clears every file, name and setting at once.
$('start-over').addEventListener('click', () => {
  if (confirm('Start a new batch?\n\nThe certificate, the names and the settings will be cleared. Make sure you have certificates.zip first.')) location.assign(location.pathname);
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
  // Also load it into the page, so the quick redraw while dragging uses it.
  await new FontFace('cert-stamp-custom', bytes).load().then((f) => document.fonts.add(f), () => {}); // if it can't, the quick redraw uses a stand-in
  say('');
  const custom = $('font').querySelector('option[value="custom"]');
  custom.disabled = false;
  custom.textContent = e.target.files[0].name;
  $('font').value = 'custom';
  schedulePreview();
});

for (const id of ['font', 'size', 'color', 'width']) $(id).addEventListener('input', previewSoon);
$('width').addEventListener('input', () => { $('width-out').textContent = `${$('width').value}%`; });
// An empty or silly size goes back to something sensible, so the box always shows what is used.
$('size').addEventListener('change', () => {
  const n = Number($('size').value);
  $('size').value = n ? Math.min(200, Math.max(8, Math.round(n))) : 36;
  previewSoon();
});

// A file dropped anywhere on the page goes to the step it belongs to, instead of the
// browser leaving the page to open it.
function dropFile(file) {
  const id = /\.pdf$/i.test(file.name) ? 'template' : /\.(xlsx|xls|csv)$/i.test(file.name) ? 'names' : /\.(ttf|otf)$/i.test(file.name) ? 'font-file' : null;
  if (!id) return say(`“${file.name}” isn't a PDF or an Excel file, so it wasn't used.`, true);
  const list = new DataTransfer();
  list.items.add(file);
  $(id).files = list.files;
  $(id).dispatchEvent(new Event('change'));
}
window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragover'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragover'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragover');
  if ($('progress').hidden) [...e.dataTransfer.files].forEach(dropFile); // not while certificates are being made
});

// --- generate ------------------------------------------------------------

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const bar = $('progress');
  // Snapshot the inputs and lock them, so picking a new list mid-way can't mix up names and pages.
  const { template, names } = state;
  const controls = [...$('form').querySelectorAll('input, select, button, textarea')];
  controls.forEach((c) => { c.disabled = true; });
  bar.hidden = false;
  $('done').hidden = true;
  const making = (done) => say(`Making certificate ${done} of ${names.length}… Please keep this page open.`);
  making(0);
  window.addEventListener('beforeunload', stayOpen);
  try {
    const { pages, all } = await stampCertificates(template, names, options(), (done, total) => {
      bar.value = done / total;
      making(done);
    });
    const zip = new window.JSZip();
    // Per-person files go in a folder so a person named "ALL" can't replace ALL.pdf.
    safeFileNames(names).forEach((file, i) => zip.file(`certificates/${file}`, pages[i]));
    zip.file('ALL.pdf', all);
    const blob = await zip.generateAsync({ type: 'blob' });
    // Keep both files on offer until the next run, for the "download again" links.
    for (const [id, data, type] of [['download-zip', blob], ['download-all', all, 'application/pdf']]) {
      if ($(id).href) URL.revokeObjectURL($(id).href);
      $(id).href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
    }
    $('download-zip').click();
    say(`${pages.length} certificates are ready.`);
    $('done').hidden = false;
    $('done').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('done').focus({ preventScroll: true });
  } catch (err) {
    say(err.message, true);
  } finally {
    window.removeEventListener('beforeunload', stayOpen);
    bar.hidden = true;
    controls.forEach((c) => { c.disabled = false; });
    $('font').querySelector('option[value="custom"]').disabled = !state.fontBytes;
    refreshButton();
  }
});

// While certificates are being made, ask before the page is closed or reloaded.
function stayOpen(e) {
  e.preventDefault();
  e.returnValue = '';
}

window.addEventListener('resize', schedulePreview);
