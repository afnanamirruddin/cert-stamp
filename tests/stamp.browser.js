// Browser-only tests for js/stamp.js (needs the PDFLib and fontkit globals from vendor/).
import { stampCertificates } from '../js/stamp.js';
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
  { name: 'stamp explains a template that is not a PDF', async fn() {
    let message = 'no error';
    try {
      await stampCertificates(new TextEncoder().encode('not a pdf'), ['Ali'], opts);
    } catch (e) {
      message = e.message;
    }
    eq(message, "This PDF can't be opened (it may be password-protected).");
  } },
];
