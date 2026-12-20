# Price Scan

A small phone web app for a family grocery shop in Saudi Arabia. You scan a product barcode with the phone camera and it shows that item's buying price, selling price, dates, supplier and invoice, all taken from the owner's **"Price Tracker" Google Sheet**. The app can also **add barcodes and prices back to the sheet** using the "+ Add barcode" button.

This README is written so that any person or AI can understand and change the app safely.

---

## 1. Files in this repo

| File | What it is |
|---|---|
| `index.html` | **The whole app**: HTML, CSS (in `<style>`) and JavaScript (in `<script>`). There is no build step, no framework and no npm. Edit it and push. |
| `apps-script.gs` | Google Apps Script code that **writes** to the sheet (used only by "+ Add barcode"). This repo only keeps a copy. The live version is inside the Google Sheet (Extensions → Apps Script, file `PriceScanWrite`). |
| `README.md` | This file. |

The app is a static page served from this GitHub repo. The owner opens it on his iPhone and has it saved to the Home Screen.

---

## 2. How data flows

```
             READ (every open)                          WRITE (+ Add barcode only)
Google Sheet ──gviz CSV links──► index.html  ──POST JSON──► Apps Script web app ──► Google Sheet
```

- **Reading:** `index.html` stores no data. Every time the page opens, it downloads 4 ranges of the sheet as CSV through Google's public `gviz` links (`sheetUrl()` → `loadAll()`). For this to work, **the sheet must be shared as "Anyone with the link: Viewer"**. A private sheet returns an HTML login page, and the app then shows an error.
- **Writing:** `addSave()` POSTs JSON to `CONFIG.WRITE_URL` (an Apps Script web app deployed as *Execute as: Me, Access: Anyone*). The script edits the sheet and returns `{ok:true,...}` or `{ok:false,error}`.

---

## 3. The Google Sheet (structure the app depends on)

Sheet ID: in `CONFIG.SHEET_ID` in `index.html`.

### Tab `Price tracker` (main price table)
Header is **row 7** and data starts at **row 8** (the app reads `A8:I`).

| Col | Meaning |
|---|---|
| A | Item Name (must match exactly; matching ignores case and extra spaces) |
| B | Unit |
| C | Per Piece Price |
| D | New Price (current buying price, SAR) |
| E | Old Price |
| F | Difference (formula `=D-E`) |
| G | New Price Date |
| H | Old Price Date |
| I | Supplier |

The sheet has its own `onEdit` script with a function `sortTable_` that sorts rows (red/green). The write script calls it if it exists.

### Tab `Barcodes`
Row 1 holds headers. The app reads `A2:H`.

| Col | Meaning |
|---|---|
| A | Barcode (stored as text) |
| B | Item Name (must equal a name in `Price tracker` column A) |
| C | Unit |
| D | Note (shown under the result) |
| E | **Selling Price** (typed by the owner, can be a range like `60-62`; blank = not shown) |
| F:G | **Settings table** (`Setting | YES/NO`), see section 6. Never touched by code. |
| H | **Buy Price when Sell set** = the New Price at the moment the selling price was set |

### Tab `Log` (invoices)
The app reads `C2:J`. **C** = Supplier (several can be joined with `/`). **J** (hidden, text) = the invoice date (for example `3 Dec`) followed by one or more invoice URLs separated by spaces.

---

## 4. What the user sees (screen top to bottom)

1. **Title "Price Scan"**
2. **Status line** shows `N items, M barcodes · time`, or an error in red. On the right are two small buttons:
   - **+ Add barcode**: opens the add flow (section 8).
   - **Refresh**: **reloads the whole page** (`location.href = pathname + "?r=" + timestamp`). The app returns to its empty start state (no result card, no search text, camera off) and downloads the newest sheet data. Dark mode stays as it was, because it is saved in localStorage. *(Changed on 20 Dec 2026. Before that, Refresh only re-read the sheet and kept the current screen.)*
3. **📷 Scan barcode**: big blue button. It opens the back camera with a white guide box and a **Stop camera** button.
4. **Result card**: appears after a scan or search (section 5).
5. **Add barcode card**: hidden unless the add flow is open.
6. **Search card** (light green):
   - "Type or paste a barcode number" + Search button (Enter also works).
   - "Or search by item name": a live list as you type (2+ characters, every word must match, maximum 25 results). Each row shows the name, the New Price in **red** and the supplier. Tapping a row opens its result card.
7. **Dark switch**: a tiny toggle at the very bottom. The choice is remembered in `localStorage` key `ps_dark`.

---

## 5. Result card (`showItem`)

Lookup: barcode → `Barcodes` row (compared with `codeKey`, which keeps only the digits and **ignores leading zeros**, so UPC-A and EAN-13 match) → Item Name → `Price tracker` row with the same name.

Lines in order (each one can be hidden by a setting, section 6):

1. **Item name** (big, bold)
2. **Selling Price**: from `Barcodes` E, shown in **orange** (`.sellprice`, `#fb8c00`), big.
   - If the scanned barcode row has no selling price, the app uses any `Barcodes` row with the same item name that has one.
   - **Stale-price rule:** if column H (buy price when the selling price was set) ≠ the current New Price, the selling price is **not shown**. A red message is shown instead: *"Buying price changed (old → new). Set a new selling price."* The owner then updates E and H.
   - If there is no selling price, the line is not shown at all.
3. **Per Piece Price**: big, green
4. **New Price**
5. **Old Price**
6. **Difference**: ▲ red / ▼ green / "No change". **Hidden by the owner's choice** (setting is NO).
7. **New Price Date** / **Old Price Date**: always shown as e.g. `16 Dec`, whatever format the sheet uses (`dayMon()` / `niceDate()`).
8. **Invoice**: links found in the `Log` tab where the supplier matches and the day+month matches the New Price Date. Shows "Open invoice", or "Invoice 1, Invoice 2…" when there are several.
9. **Supplier**
10. **Note** (from `Barcodes` D) and the scanned barcode number
11. **📷 Scan again** button

**Not found card:** red "Not found in Price Tracker", the number in big text, a **Copy number** button, and help text. If the barcode exists but its name is not in `Price tracker`, it says so (a spelling problem).

---

## 6. Settings (change the sheet, not the code)

`Barcodes!F2:G30`: each row is `Setting name | YES/NO`. A setting that is missing counts as YES. Names used by the code (`show("...")`):

`Show Selling Price`, `Show Per Piece Price`, `Show New Price`, `Show Old Price`, `Show Price Difference`, `Show New Price Date`, `Show Old Price Date`, `Show Invoice`, `Show Supplier`, `Show Note`

To add a new optional line: write `if (show("Show Something")) addField(...)` in `showItem()` and add a row to the sheet.

---

## 7. Scanner

- Engine: **zxing-wasm 2.2.4** (ZXing-C++ in WebAssembly) loaded from jsDelivr in a `<script type="module">`, which puts `readBarcodes` on `window.zxingReadBarcodes`.
- Back camera, asking for 1920×1080 with continuous autofocus.
- Loop (`scanLoop`, every 80 ms): copy a video frame to a hidden canvas (downscaled to at most 1280 px wide) and decode it.
- Formats: EAN-13, UPC-A, EAN-8, UPC-E, Code128, Code39 (`SCAN_FORMATS`). `tryHarder: true`.
- On a good read: stop the camera, vibrate, then either show the result (`scanMode = "find"`) or continue the add flow (`scanMode = "add"`).
- If the camera is blocked, the status line shows how to allow it on iPhone (Settings → Safari → Camera).

---

## 8. + Add barcode flow (owner's rules)

1. Tap **+ Add barcode**. The camera opens right away (you can also type the code, or tap 📷 again).
2. **Barcode already exists?** A confirm box appears: *"This barcode already exists (item). Add it again for this item?"* Yes continues, No stops.
3. **Item name:** type it, and a live list from `Price tracker` appears (same search as the name search). Tap the right item.
   - If nothing matches: *"⚠️ Item not found, seems like a new item."*
   - There is always a **➕ Add "typed text" as a new item** row. New items also ask for **Unit** (default `Pcs`).
4. **Buying price (required):** filled in automatically with the item's current New Price. If you change it, a confirm box appears on Save: *"This item already has a buying price (X SAR). Change it to Y SAR?"*
5. **Selling price (optional):** pre-filled if the item already has one. Free text (e.g. `60-62`).
6. **Save** POSTs `{action:"addBarcode", barcode, name, isNew, unit, buy, sell}`. On success the app closes the card, reloads the sheet, shows "Saved ✓" and opens the item's result card.

### What `apps-script.gs` does with it
- **New item:** inserts a row at row 8 of `Price tracker` (copies the formatting of the row below) with Name, Unit, New Price = buy, New Date = today, Supplier = **`Added by App`**, and F = `=D-E` formula.
- **Existing item with a different buy price:** old New Price → E, old New Date → H, buy → D, today → G, Supplier → `Added by App`, and Per Piece is rescaled in proportion.
- Same price → `Price tracker` is not touched.
- Then it calls `sortTable_(pt)` if that function exists in the sheet's scripts.
- **Barcodes tab:** if the same barcode + same item already has a row, that row is updated. Otherwise the first empty row (A and B empty) is used, or a new row at the end. It writes A (as text), B, and only if a selling price was given, E = sell and H = buy.
- Uses `LockService` so two saves can't clash.

"Added by App" lets the owner tell app entries apart from manual entries.

---

## 9. Auto-update on phones (IMPORTANT when editing)

Home Screen web apps keep an old copy of the page. On every open, the app downloads the newest `index.html`, reads `const APP_VERSION = "..."`, and if it differs, reloads once.

👉 **Every time you change `index.html`, increase `APP_VERSION`** (near the bottom of the script). Otherwise the owner's phone may keep the old version.

---

## 10. How to change common things

| Want to… | Do this |
|---|---|
| Use another sheet | Change `CONFIG.SHEET_ID` (the long code in the sheet URL). |
| Tab renamed / columns moved | Update `CONFIG` tab names and ranges, and the column indexes in `loadAll()` (`r[0]`, `r[1]`…). For writes, also update `apps-script.gs` and redeploy. |
| Hide or show a line | Set YES/NO in `Barcodes` F:G (no code change). |
| Add other spellings for name search | Add to `SEARCH_ALIASES` (`"word in item name": "spelling1, spelling2"`). |
| Change colors | CSS in `<style>`. Selling price = `.sellprice`, per piece = `.perpiece`, stale warning = `.sellchanged`. Dark mode rules start with `body.dark`. |
| Add a barcode format | Add to `SCAN_FORMATS`. |
| Change what Save writes | Edit `apps-script.gs`, paste it into the sheet's Apps Script file `PriceScanWrite`, then **Deploy → Manage deployments → Edit → New version** (keeps the same URL). A brand-new deployment gives a new URL → put it in `CONFIG.WRITE_URL`. |
| Publish any app change | Edit `index.html`, **bump `APP_VERSION`**, commit and push to the default branch. |

---

## 11. Owner's preferences (keep these)

- Simple, big, phone-friendly UI. The owner uses an iPhone.
- Prices are in **SAR**.
- The Selling Price is entered by the owner only (never calculated). It is plain **orange**.
- **Never show a stale selling price** (section 5 rule).
- The Difference line is hidden.
- Items added by the app are marked `Added by App` in the Supplier column.
- Don't add extra features he didn't ask for.

---

## 12. Change history (short)

- Barcode scan → price card from the Price Tracker sheet; manual number and name search fallbacks.
- Settings table in `Barcodes` F:G.
- Selling Price line (orange); Difference line hidden (13 Dec 2026).
- Stale selling price check with column H (16 Dec 2026).
- Invoice links from the `Log` tab; uniform date format; dark mode switch; name-search aliases; auto-update with `APP_VERSION`.
- **+ Add barcode** with the Apps Script write endpoint, live (20 Dec 2026).
- **Refresh** now reloads the page to the empty start screen (20 Dec 2026).
