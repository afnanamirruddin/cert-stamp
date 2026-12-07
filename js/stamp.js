// Stamps names onto the first page of a template PDF. Needs the PDFLib and fontkit
// globals (vendor/pdf-lib.min.js, vendor/fontkit.umd.min.js).
import { fitSize, textOrigin } from './certs.js';

const BUILT_IN = {
  TimesRomanBold: 'Times-Bold',
  TimesRomanBoldItalic: 'Times-BoldItalic',
  HelveticaBold: 'Helvetica-Bold',
};

// opts: { x, y (centre of the name, PDF points), size, maxWidth, color: [r,g,b] 0-1,
//         font: one of BUILT_IN's keys, or the bytes of a .ttf/.otf }
// onProgress(done, total), if given, is called after each name.
// Returns { pages: one-page PDF bytes per name (same order), all: every page in one PDF }.
export async function stampCertificates(templateBytes, names, opts, onProgress) {
  const { PDFDocument, rgb } = window.PDFLib;
  let template;
  try {
    template = await PDFDocument.load(templateBytes);
  } catch {
    throw new Error("This PDF can't be opened (it may be password-protected).");
  }
  checkDrawable(names, opts.font);

  const color = rgb(...opts.color);
  async function addCertificate(doc, font, name) {
    const [page] = await doc.copyPages(template, [0]);
    doc.addPage(page);
    const size = fitSize((s) => font.widthOfTextAtSize(name, s), opts.size, opts.maxWidth);
    const { x, y } = textOrigin(opts.x, opts.y, font.widthOfTextAtSize(name, size), size);
    page.drawText(name, { x, y, size, font, color });
  }
  async function newDoc() {
    const doc = await PDFDocument.create();
    doc.registerFontkit(window.fontkit);
    const font = typeof opts.font === 'string'
      ? await doc.embedFont(BUILT_IN[opts.font])
      : await doc.embedFont(opts.font, { subset: true });
    return { doc, font };
  }

  const pages = [];
  const all = await newDoc();
  for (const name of names) {
    const one = await newDoc();
    await addCertificate(one.doc, one.font, name);
    pages.push(await one.doc.save());
    await addCertificate(all.doc, all.font, name);
    onProgress?.(pages.length, names.length);
  }
  return { pages, all: await all.doc.save() };
}

// Fail before making anything if any name has a letter the font lacks.
function checkDrawable(names, font) {
  const fits = typeof font === 'string'
    ? (ch) => winAnsi(ch)
    : ((f) => (ch) => f.hasGlyphForCodePoint(ch.codePointAt(0)))(window.fontkit.create(font));
  const bad = names.find((n) => ![...n].every(fits));
  if (bad !== undefined) {
    throw new Error(`Can't draw the name "${bad}" with this font. Upload a .ttf font that has these letters.`);
  }
}

// The built-in PDF fonts only cover the Windows-1252 (WinAnsi) characters.
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function winAnsi(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.includes(ch);
}
