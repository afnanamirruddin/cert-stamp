// Stamps names onto the first page of a template PDF. Needs the PDFLib and fontkit
// globals (vendor/pdf-lib.min.js, vendor/fontkit.umd.min.js).
import { fitSize, textOrigin } from './certs.js';

const BUILT_IN = {
  TimesRomanBold: 'Times-Bold',
  TimesRomanBoldItalic: 'Times-BoldItalic',
  HelveticaBold: 'Helvetica-Bold',
};

// The template page as seen on screen: its crop box, turned by its /Rotate.
// Every certificate is a fresh upright page of this size starting at 0,0, so the
// preview, a click and the drawn name all use the same coordinates.
function templateView(page) {
  const box = page.getCropBox();
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const turned = angle === 90 || angle === 270;
  return { box, angle, width: turned ? box.height : box.width, height: turned ? box.width : box.height };
}

// Width and height (PDF points) of the template as it is seen.
export async function templateSize(templateBytes) {
  const page = (await loadTemplate(templateBytes)).getPage(0);
  const { width, height } = templateView(page);
  return { width, height };
}

async function loadTemplate(bytes) {
  try {
    return await window.PDFLib.PDFDocument.load(bytes);
  } catch {
    throw new Error("This PDF can't be opened. Ask for the certificate again as a normal PDF, not locked with a password.");
  }
}

// opts: { x, y (centre of the name, PDF points), size, maxWidth, color: [r,g,b] 0-1,
//         font: one of BUILT_IN's keys, or the bytes of a .ttf/.otf }
// onProgress(done, total), if given, is called after each name.
// Returns { pages: one-page PDF bytes per name (same order), all: every page in one PDF }.
export async function stampCertificates(templateBytes, names, opts, onProgress) {
  const { PDFDocument, rgb, degrees } = window.PDFLib;
  const templatePage = (await loadTemplate(templateBytes)).getPage(0);
  checkDrawable(names, opts.font);

  const view = templateView(templatePage);
  const { box } = view;
  // Where the embedded (unrotated) page goes so that, turned clockwise by its angle, it fills the new page.
  const place = {
    0: { x: 0, y: 0 },
    90: { x: 0, y: box.width },
    180: { x: box.width, y: box.height },
    270: { x: box.height, y: 0 },
  }[view.angle];
  const color = rgb(...opts.color);

  // One document with the template embedded once; every page in it reuses that copy.
  async function newDoc() {
    const doc = await PDFDocument.create();
    doc.registerFontkit(window.fontkit);
    const font = typeof opts.font === 'string'
      ? await doc.embedFont(BUILT_IN[opts.font])
      : await doc.embedFont(opts.font, { subset: true });
    // A blank page (say, for pre-printed certificate card) has nothing to embed.
    const background = templatePage.node.Contents() && await doc.embedPage(templatePage, {
      left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height,
    });
    return { doc, font, background };
  }
  function addCertificate({ doc, font, background }, name) {
    const page = doc.addPage([view.width, view.height]);
    if (background) page.drawPage(background, { ...place, rotate: degrees(-view.angle) });
    const size = fitSize((s) => font.widthOfTextAtSize(name, s), opts.size, opts.maxWidth);
    const { x, y } = textOrigin(opts.x, opts.y, font.widthOfTextAtSize(name, size), size);
    page.drawText(name, { x, y, size, font, color });
  }

  const pages = [];
  const all = await newDoc();
  for (const name of names) {
    const one = await newDoc();
    addCertificate(one, name);
    pages.push(await one.doc.save());
    addCertificate(all, name);
    onProgress?.(pages.length, names.length);
  }
  return { pages, all: await all.doc.save() };
}

// The bytes of an uploaded font, opened with fontkit; a friendly error if they aren't one.
export function checkFontFile(bytes) {
  let font;
  try {
    font = window.fontkit.create(bytes);
  } catch {
    font = null;
  }
  if (!font?.hasGlyphForCodePoint) throw new Error("That file isn't a letter style this page can use. It needs a .ttf or .otf file. This part is optional, so you can skip it.");
  return font;
}

// The name that prints widest in this font (used for the preview).
export async function widestName(names, font) {
  const doc = await window.PDFLib.PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  const f = typeof font === 'string' ? await doc.embedFont(BUILT_IN[font]) : await doc.embedFont(font);
  const width = (n) => { try { return f.widthOfTextAtSize(n, 1); } catch { return 0; } };
  return names.reduce((a, b) => (width(b) > width(a) ? b : a), names[0] ?? '');
}

// Fail before making anything if any name has a letter the font lacks.
function checkDrawable(names, font) {
  const fits = typeof font === 'string'
    ? (ch) => winAnsi(ch)
    : ((f) => (ch) => f.hasGlyphForCodePoint(ch.codePointAt(0)))(checkFontFile(font));
  const bad = names.find((n) => ![...n].every(fits));
  if (bad !== undefined) {
    throw new Error(`The name "${bad}" has a letter this letter style can't show. Try another letter style in step 3. If none work, ask someone for a letter style file (.ttf) that has it.`);
  }
}

// The built-in PDF fonts only cover the Windows-1252 (WinAnsi) characters.
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function winAnsi(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.includes(ch);
}
