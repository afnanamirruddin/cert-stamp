// Browser-only tests for js/stamp.js (needs the PDFLib and fontkit globals from vendor/).
import { stampCertificates, checkFontFile, widestName } from '../js/stamp.js';
import * as pdfjsLib from '../vendor/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';
import { eq } from './cases.js';

const { PDFDocument } = window.PDFLib;

async function template(width = 842, height = 595) {
  const doc = await PDFDocument.create();
  doc.addPage([width, height]);
  return doc.save();
}

const opts = { x: 421, y: 300, size: 36, maxWidth: 600, color: [0.1, 0.1, 0.1], font: 'TimesRomanBold' };

async function pageCount(bytes) {
  return (await PDFDocument.load(bytes)).getPageCount();
}

async function render(bytes) {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 0.5 });
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
  await page.render({ canvasContext: c.getContext('2d'), viewport }).promise;
  pdf.destroy();
  return c.getContext('2d').getImageData(0, 0, c.width, c.height);
}

export const cases = [
  { name: 'stamp makes one single-page PDF per name, plus ALL with every page', async fn() {
    const out = await stampCertificates(await template(), ['Ali', 'Siti', 'Chong Wei'], opts);
    eq(out.pages.length, 3, 'pages');
    for (const p of out.pages) eq(await pageCount(p), 1, 'page count');
    eq(await pageCount(out.all), 3, 'ALL pages');
  } },
  { name: 'stamp keeps a landscape template landscape', async fn() {
    const out = await stampCertificates(await template(842, 595), ['Ali'], opts);
    const { width, height } = (await PDFDocument.load(out.pages[0])).getPage(0).getSize();
    eq([width, height], [842, 595]);
  } },
  { name: 'stamp turns a rotated template into an upright page of the size you see', async fn() {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]).setRotation(window.PDFLib.degrees(90));
    const out = await stampCertificates(await doc.save(), ['Ali'], opts);
    const page = (await PDFDocument.load(out.pages[0])).getPage(0);
    eq([page.getWidth(), page.getHeight(), page.getRotation().angle], [842, 595, 0]);
  } },
  { name: 'stamp moves a template whose page box does not start at 0,0', async fn() {
    const doc = await PDFDocument.create();
    doc.addPage([842, 595]).setMediaBox(50, 50, 842, 595);
    const out = await stampCertificates(await doc.save(), ['Ali'], opts);
    const page = (await PDFDocument.load(out.pages[0])).getPage(0);
    const box = page.getMediaBox();
    eq([box.x, box.y, box.width, box.height], [0, 0, 842, 595]);
  } },
  { name: 'stamp shares the template between pages of ALL.pdf', async fn() {
    // A noisy image does not compress, like a photo background.
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 400 });
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(400, 400);
    for (let i = 0; i < img.data.length; i++) img.data[i] = (i * 2654435761) >>> 24;
    ctx.putImageData(img, 0, 0);
    const png = await (await fetch(c.toDataURL('image/png'))).arrayBuffer();
    const doc = await PDFDocument.create();
    const page = doc.addPage([842, 595]);
    page.drawImage(await doc.embedPng(png), { x: 0, y: 0, width: 842, height: 595 });
    const tpl = await doc.save();
    const out = await stampCertificates(tpl, Array.from({ length: 10 }, (_, i) => `Person ${i}`), opts);
    if (out.all.length > tpl.length * 1.5) throw new Error(`ALL.pdf is ${out.all.length} bytes for a ${tpl.length}-byte template`);
  } },
  { name: 'stamp names the person a built-in font cannot draw', async fn() {
    let message = 'no error';
    try {
      await stampCertificates(await template(), ['Ali', '陈伟'], { ...opts, font: 'HelveticaBold' });
    } catch (e) {
      message = e.message;
    }
    if (!message.includes('陈伟') || !message.includes('.ttf')) throw new Error(`message was: ${message}`);
  } },
  { name: 'stamp draws with an uploaded TTF font', async fn() {
    const font = new Uint8Array(await (await fetch('tests/fixtures/GreatVibes-Regular.ttf')).arrayBuffer());
    const out = await stampCertificates(await template(), ['Zoë'], { ...opts, font });
    eq(await pageCount(out.pages[0]), 1);
  } },
  { name: 'stamp reports progress after each name', async fn() {
    const seen = [];
    await stampCertificates(await template(), ['Ali', 'Siti'], opts, (done, total) => seen.push([done, total]));
    eq(seen, [[1, 2], [2, 2]]);
  } },
  { name: 'checkFontFile explains a file that is not a font', async fn() {
    let message = 'no error';
    try {
      checkFontFile(new TextEncoder().encode('just some text'));
    } catch (e) {
      message = e.message;
    }
    eq(message, "That file isn't a letter style this page can use. It needs a .ttf or .otf file. This part is optional, so you can skip it.");
  } },
  { name: 'widestName measures printed width, not letter count', async fn() {
    eq(await widestName(['iiiiiiiiii', 'WWWWWW'], 'HelveticaBold'), 'WWWWWW');
  } },
  { name: 'stamp keeps a Canva-style template looking the same', async fn() {
    // Like a Canva export: odd page size, photo background, embedded font, see-through shapes, bleed boxes.
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 425 });
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 600, 425);
    g.addColorStop(0, '#f3e9d2');
    g.addColorStop(1, '#c9b48a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 600, 425);
    const jpg = await (await fetch(c.toDataURL('image/jpeg', 0.9))).arrayBuffer();
    const doc = await PDFDocument.create();
    doc.registerFontkit(window.fontkit);
    const script = await doc.embedFont(new Uint8Array(await (await fetch('tests/fixtures/GreatVibes-Regular.ttf')).arrayBuffer()), { subset: true });
    const page = doc.addPage([877.92, 631.5]);
    page.drawImage(await doc.embedJpg(jpg), { x: 0, y: 0, width: 877.92, height: 631.5 });
    page.drawRectangle({ x: 60, y: 60, width: 757.92, height: 511.5, borderColor: window.PDFLib.rgb(0.48, 0.18, 0.13), borderWidth: 4, opacity: 0.6, borderOpacity: 0.8 });
    page.drawText('Certificate of Appreciation', { x: 210, y: 470, size: 48, font: script, color: window.PDFLib.rgb(0.2, 0.15, 0.1) });
    page.setTrimBox(18, 18, 841.92, 595.5);
    page.setBleedBox(0, 0, 877.92, 631.5);
    doc.setProducer('Canva');
    const tpl = await doc.save();
    const out = await stampCertificates(tpl, [' '], opts);
    const [a, b] = [await render(tpl), await render(out.pages[0])];
    eq([b.width, b.height], [a.width, a.height], 'size');
    let differ = 0;
    for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) > 40) differ++;
    if (differ > a.width * a.height * 0.001) throw new Error(`${differ} pixels differ`);
  } },
  { name: 'stamp explains a template that is not a PDF', async fn() {
    let message = 'no error';
    try {
      await stampCertificates(new TextEncoder().encode('not a pdf'), ['Ali'], opts);
    } catch (e) {
      message = e.message;
    }
    eq(message, "This PDF can't be opened. Ask for the certificate again as a normal PDF, not locked with a password.");
  } },
];
