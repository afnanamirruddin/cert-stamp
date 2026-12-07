// Browser-only tests for js/sheet.js (needs the XLSX global from vendor/).
import { readSheetRows } from '../js/sheet.js';
import { eq } from './cases.js';

function xlsx(rows, hiddenRow) {
  const ws = window.XLSX.utils.aoa_to_sheet(rows);
  ws['!rows'] = [];
  ws['!rows'][hiddenRow] = { hidden: true };
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return new Uint8Array(window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}

export const cases = [
  { name: 'readSheetRows leaves out rows hidden by a filter', fn() {
    eq(readSheetRows(xlsx([['Name'], ['Ali'], ['Hidden Person'], ['Siti']], 2), 'list.xlsx'), [['Name'], ['Ali'], ['Siti']]);
  } },
  { name: 'readSheetRows reads a Windows-1252 CSV', fn() {
    eq(readSheetRows(new Uint8Array([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x5a, 0x6f, 0xeb]), 'list.csv'), [['Name'], ['Zoë']]);
  } },
];
