// Pure helpers: no browser, no libraries, so they run under node --test too.

// Name headers, best first: the usual ones, then any phrase starting or ending with
// Name/Nama, like "Participant Name" (but not "Username"). A loose match only counts
// when no usual header is found, so a title like "Senarai Nama" can't beat "Nama Penuh".
const NAME_HEADERS = [/^(full name|name|nama|nama penuh)$/, /^(name|nama)( .*)?$|^.* (name|nama)$/];
const HEADER_ROWS = 5; // look this far down for the header, past a title row or two
const EXCEL_ERROR = /^#(N\/A|VALUE!|REF!|DIV\/0!|NAME\?|NUM!|NULL!|SPILL!|CALC!)$/;

const clean = (cell) => String(cell ?? '').replace(/\s+/g, ' ').trim();

// rows: the sheet as arrays of cells. Uses the column under the first name header in
// the top rows (rows above it are dropped); with no such header, the first column that
// has letters in it, so a pasted "Bil" column of 1, 2, 3 isn't printed as names.
export function readNames(rows) {
  let headerRow = -1;
  let col = 0;
  NAME_HEADERS.forEach((header, loose) => {
    for (let r = 0; r < Math.min(rows.length, HEADER_ROWS) && headerRow === -1; r++) {
      if (loose && rows[r].filter((cell) => clean(cell)).length < 2) continue; // a title row like "SENARAI NAMA"
      const c = rows[r].findIndex((cell) => header.test(clean(cell).toLowerCase()));
      if (c !== -1) [headerRow, col] = [r, c];
    }
  });
  if (headerRow === -1) {
    const width = Math.max(0, ...rows.map((r) => r.length));
    col = Math.max(0, [...Array(width).keys()].findIndex((c) => rows.some((r) => /\p{L}/u.test(clean(r[c])))));
  }
  return rows
    .slice(headerRow + 1)
    .map((r) => clean(r[col]))
    .filter((n) => n && !EXCEL_ERROR.test(n));
}

// Typed or pasted text to rows: one per line, cells split at tabs, the way Excel and Google
// Sheets copy cells, so readNames can find a Nama column in a pasted block. A copied cell
// holding a line break ("Muhammad Hafiz<Alt+Enter>bin Rahman") comes in quotes; keep it whole.
// A list number or bullet from a message ("1. Ali", "• Ali") is dropped.
export function pastedRows(text) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && cell === '' && text.indexOf('"', i + 1) !== -1) quoted = true;
    else if (ch === '\t') { rows.at(-1).push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1).push(cell); rows.push([]); cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  rows.at(-1).push(cell);
  return rows.map(([first, ...rest]) => [first.replace(/^\s*(\d+[.)]|[•*-])\s+/, ''), ...rest]);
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
