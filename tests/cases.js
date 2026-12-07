// Test cases shared by tests/certs.test.js (node --test) and tests.html (browser).
// Plain functions that throw on failure, so they run in both places without a library.

import { readNames, safeFileNames, fitSize, textOrigin, canvasToPdf, decodeCsv } from '../js/certs.js';

export function eq(actual, expected, what = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what} expected ${e}, got ${a}`);
}

function approx(actual, expected, what = '') {
  if (Math.abs(actual - expected) > 1e-6) throw new Error(`${what} expected ${expected}, got ${actual}`);
}

export const cases = [
  { name: 'decodeCsv reads UTF-8 and drops the byte-order mark', fn() {
    eq(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x5a, 0x6f, 0xc3, 0xab])), 'Zoë');
  } },
  { name: 'decodeCsv falls back to Windows-1252 (old Excel "CSV")', fn() {
    eq(decodeCsv(new Uint8Array([0x5a, 0x6f, 0xeb])), 'Zoë');
  } },
  { name: 'readNames picks the Name column, skips blanks, keeps numbers as text', fn() {
    eq(readNames([['No', 'Name', 'Dept'], [1, '  Ali bin Abu ', 'IT'], [2, '', ''], [3, 'Siti', ''], [4, 1234, '']]),
      ['Ali bin Abu', 'Siti', '1234']);
  } },
  { name: 'readNames accepts a NAMA header', fn() {
    eq(readNames([['NAMA'], ['Ali'], ['Siti']]), ['Ali', 'Siti']);
  } },
  { name: 'readNames uses the first column when there is no name header', fn() {
    eq(readNames([['Ali'], ['Siti']]), ['Ali', 'Siti']);
  } },
  { name: 'readNames joins a name split over lines in one cell', fn() {
    eq(readNames([['Name'], ['Ali\nbin   Abu']]), ['Ali bin Abu']);
  } },
  { name: 'readNames skips Excel error values like #N/A', fn() {
    eq(readNames([['Name'], ['#N/A'], ['Siti'], ['#REF!'], ['#VALUE!']]), ['Siti']);
  } },
  { name: 'readNames finds the header under a title row', fn() {
    eq(readNames([['Senarai Peserta'], ['Bil', 'Nama Penuh', 'Kelas'], [1, 'Ali', '5A']]), ['Ali']);
  } },
  { name: 'readNames skips a title like "Senarai Nama" above the real header', fn() {
    eq(readNames([['Senarai Nama'], [], ['Bil', 'Nama Penuh'], ['1', 'Ali'], ['2', 'Siti']]), ['Ali', 'Siti']);
  } },
  { name: 'readNames accepts headers like Full Name and Participant Name', fn() {
    eq(readNames([['No', 'Full Name'], [1, 'Ali']]), ['Ali']);
    eq(readNames([['No', 'Participant Name'], [1, 'Siti']]), ['Siti']);
  } },
  { name: 'readNames does not take Username as the name header', fn() {
    eq(readNames([['Username', 'Name'], ['ali99', 'Ali']]), ['Ali']);
  } },
  { name: 'readNames of an empty sheet is empty', fn() {
    eq(readNames([]), []);
  } },
  { name: 'safeFileNames removes characters Windows does not allow', fn() {
    eq(safeFileNames(['Ali A/L Abu', 'Dr. Lim.', '???', 'C:\\Temp']), ['Ali AL Abu.pdf', 'Dr. Lim.pdf', 'unnamed.pdf', 'CTemp.pdf']);
  } },
  { name: 'safeFileNames numbers repeats, ignoring case', fn() {
    eq(safeFileNames(['Ali', 'ALI', 'ali', 'Siti']), ['Ali.pdf', 'ALI (2).pdf', 'ali (3).pdf', 'Siti.pdf']);
  } },
  { name: 'safeFileNames never repeats a file name, even against a real "Ali (2)"', fn() {
    eq(safeFileNames(['Ali', 'Ali', 'Ali (2)']), ['Ali.pdf', 'Ali (2).pdf', 'Ali (2) (2).pdf']);
  } },
  { name: 'safeFileNames avoids Windows reserved names', fn() {
    eq(safeFileNames(['CON', 'nul', 'Com1', 'Conan']), ['CON_.pdf', 'nul_.pdf', 'Com1_.pdf', 'Conan.pdf']);
  } },
  { name: 'fitSize shrinks to the max width, never below 8', fn() {
    eq(fitSize((s) => s * 10, 40, 300), 30);
    eq(fitSize((s) => s * 10, 40, 500), 40);
    eq(fitSize((s) => s * 100, 40, 300), 8);
  } },
  { name: 'textOrigin turns a centre point into a baseline start', fn() {
    eq(textOrigin(400, 300, 200, 20), { x: 300, y: 293 });
  } },
  { name: 'canvasToPdf scales and flips the y axis', fn() {
    const p = canvasToPdf(150, 100, 1.5, 595);
    approx(p.x, 100, 'x');
    approx(p.y, 595 - 100 / 1.5, 'y');
  } },
];
