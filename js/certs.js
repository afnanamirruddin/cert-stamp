// Pure helpers: no browser, no libraries, so they run under node --test too.

const NAME_HEADERS = ['name', 'nama'];

// rows: the sheet as arrays of cells (first row may be a header).
// Uses the column headed "name"/"nama"; with no such header, the first column.
export function readNames(rows) {
  if (rows.length === 0) return [];
  const header = rows[0].map((c) => String(c ?? '').trim().toLowerCase());
  const col = header.findIndex((h) => NAME_HEADERS.includes(h));
  const body = col === -1 ? rows : rows.slice(1);
  const at = col === -1 ? 0 : col;
  return body.map((r) => String(r[at] ?? '').trim()).filter(Boolean);
}

// CSV bytes to text. Excel saves "CSV UTF-8" (with a byte-order mark) or plain "CSV"
// in the Windows-1252 code page; try UTF-8 strictly, then fall back.
export function decodeCsv(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// One file name per name, same order. Repeats (ignoring case, like Windows does) get " (2)", " (3)",
// and the number keeps going until the name is unused, so a real "Ali (2)" can't be overwritten.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i; // Windows can't create these files

export function safeFileNames(names) {
  const used = new Set();
  const next = new Map();
  return names.map((n) => {
    let base = n.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim() || 'unnamed';
    if (RESERVED.test(base)) base += '_';
    const key = base.toLowerCase();
    let k = next.get(key) || 1;
    let file = k === 1 ? base : `${base} (${k})`;
    while (used.has(file.toLowerCase())) file = `${base} (${++k})`;
    next.set(key, k + 1);
    used.add(file.toLowerCase());
    return `${file}.pdf`;
  });
}

// Largest font size <= size whose text fits maxWidth, in 0.5 pt steps, never below 8.
export function fitSize(widthAt, size, maxWidth) {
  let s = size;
  while (s > 8 && widthAt(s) > maxWidth) s -= 0.5;
  return Math.max(s, 8);
}

// The name is centred on (cx, cy); pdf-lib draws from the left end of the baseline.
export function textOrigin(cx, cy, width, size) {
  return { x: cx - width / 2, y: cy - size * 0.35 };
}

// A click on the preview canvas (pixels, y down) to PDF points (y up).
export function canvasToPdf(px, py, scale, pageHeight) {
  return { x: px / scale, y: pageHeight - py / scale };
}
