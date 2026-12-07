# cert-stamp

[![tests](https://github.com/afnanamirruddin/cert-stamp/actions/workflows/tests.yml/badge.svg)](https://github.com/afnanamirruddin/cert-stamp/actions/workflows/tests.yml)

Put every name from a spreadsheet, or a list you type or paste, onto a certificate
template, and get one PDF per person.

**Use it:** https://afnanamirruddin.github.io/cert-stamp/

![cert-stamp with a sample certificate in the preview](docs/screenshot.jpg)

## Why

Event certificates are often made by copying a Canva page once per person,
typing each name by hand and printing the pages one at a time. With 200
participants that is an afternoon gone, and a typo or a missed name is easy.
cert-stamp does the copying and typing for you.

## How to use it

1. **Template:** export the certificate from Canva (or anything else) as a PDF,
   with the name line left empty. Only the first page is used.
2. **Names:** an Excel (`.xlsx`) or CSV file. The column headed `Name` or
   `Nama` (or `Full Name`, `Nama Penuh` and the like, even under a title row) is
   used; with no such header, the first column with letters in it (so a `Bil`
   column of 1, 2, 3 is skipped). Blank rows, error cells like `#N/A` and rows
   hidden by a filter are skipped.

   No Excel file? Choose **I'll type or paste the names** and type one name per
   line, or paste cells copied from Excel, Google Sheets or a message. Pasted
   columns are read the same way as a file, so with a `Nama` header only that
   column is used and IC numbers are left out. List numbers and bullets such as
   `1.` or `•` at the start of a line are dropped. Only the choice you pick is
   used; switching keeps the other list for later.
3. **Place the name:** click or drag on the preview where the name should sit
   (or use the arrow keys). Pick a font, size and colour. The preview always shows
   the widest name, so you can see it fits; longer names shrink to fit the width
   you set.
4. **Make the certificates:** you get `certificates.zip` with
   - `certificates/<Full Name>.pdf` for each person, and
   - `ALL.pdf`, every certificate in one file, to print in one go.

   When it's done, the page explains how to open the zip and offers `ALL.pdf`
   on its own, which is handy on a phone. You can also drop files anywhere on
   the page, and a file in the wrong step gets a message saying where it goes.

Picked the wrong file? **Remove this certificate** and **Remove these names**
clear a step after asking you to confirm. When a batch is done, **Make another
batch of certificates** clears everything (it asks first, so you can download
the zip before it goes).

Two people with the same name both get a file (`Ali bin Abu.pdf`,
`ALI BIN ABU (2).pdf`). Characters Windows does not allow in file names, like
the `/` in `A/L`, are left out of the file name but kept on the certificate.

The built-in fonts cover English and Malay letters and accents such as `é`
and `ë`. For names in other scripts, upload a `.ttf` font that has those
letters; if a name can't be drawn, cert-stamp names the person and makes
nothing, so no certificate goes out with a blank.

## Privacy

Everything runs in your browser tab. The template and the names are never
uploaded anywhere.

## Run it on your own computer

```
python -m http.server 8000
```

Then open http://localhost:8000. Any static file server works; there is no
build step. Try it with `samples/template.pdf` and `samples/names.csv`.

## How it is built

| File | Job |
|---|---|
| `js/certs.js` | Pure helpers: reading the name column, splitting typed or pasted text into rows, decoding CSV text, safe file names, shrinking to fit, click position to PDF points |
| `js/sheet.js` | Reads the first sheet of an Excel or CSV file with SheetJS |
| `js/stamp.js` | Draws each name on a copy of the template with pdf-lib |
| `js/ui.js` | File inputs, the type-or-paste box, the remove and start-over buttons, live preview with pdf.js, the zip with JSZip |
| `vendor/` | pdf-lib 1.17.1, fontkit 1.1.1, pdf.js 4.10.38, SheetJS 0.20.3, JSZip 3.10.1, kept in the repo so the page never depends on a CDN |

## Tests

- In a browser: serve the folder and open `tests.html` (helpers and PDF stamping).
- On the command line: `npm test` runs the helper tests with Node 20, and
  `npm run test:browser` runs all of `tests.html` in headless Chrome (set `CHROME`
  to the browser's path if it isn't `google-chrome`). CI runs both.

The test font `tests/fixtures/GreatVibes-Regular.ttf` is under the SIL Open
Font License (`tests/fixtures/OFL.txt`).

## Copyright

© Afnan Amirruddin. All rights reserved. Shared for viewing and learning.
