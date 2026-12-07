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
