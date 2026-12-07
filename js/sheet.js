// Reads the first sheet of a .xlsx/.xls/.csv file into rows of text cells. Needs the
// XLSX global (vendor/xlsx.full.min.js). Rows hidden by a filter are left out.
import { decodeCsv } from './certs.js';

export function readSheetRows(bytes, fileName) {
  const book = /\.csv$/i.test(fileName)
    ? window.XLSX.read(decodeCsv(bytes), { type: 'string' })
    : window.XLSX.read(bytes, { type: 'array', cellStyles: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  return window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', skipHidden: true });
}
