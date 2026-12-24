/* =====================================================================
   PRICE SCAN - WRITE ENDPOINT (Google Apps Script)
   Used by the web app's "+ Add item" button (barcode is optional).
   Setup (once): Price Tracker sheet -> Extensions -> Apps Script ->
   add a new file, paste this code, Save -> Deploy -> New deployment ->
   type "Web app", Execute as "Me", Who has access "Anyone" -> Deploy ->
   copy the Web app URL into CONFIG.WRITE_URL in index.html.
   After changing this code: Deploy -> Manage deployments -> Edit -> New version.

   What it does:
   - Price tracker (header row 7, data from row 8; A Name, B Unit,
     C Per Piece, D New, E Old, F Diff formula, G New Date, H Old Date, I Supplier):
     * new item  -> new row at row 8, supplier "Added by App"
     * existing item with a different buying price -> old price/date move to E/H,
       new price/today go to D/G, supplier "Added by App"
   - Barcodes tab (A Barcode, B Item Name, E Selling Price, H Buy Price when
     Sell set; F:G are settings and are never touched):
     * same barcode + same item already there -> that row is updated
     * same item saved earlier without a barcode -> the barcode goes on that row
     * no barcode (fish etc.) -> only the selling price is saved, by item name
     * otherwise -> first empty row
   ===================================================================== */
const PS = { PRICE_TAB: "Price tracker", FIRST_ROW: 8, BARCODE_TAB: "Barcodes", APP_SUPPLIER: "Added by App" };

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    if (d.action !== "addBarcode") throw new Error("Unknown action");
    return out(addBarcode(d));
  } catch (err) {
    return out({ ok: false, error: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

const normName = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
const codeKey = s => String(s || "").replace(/\D/g, "").replace(/^0+/, "");

/* Same formula as the rest of column C: price / pack count in the name (4x10kg -> /4) */
const perPieceFormula = r => '=IF(D' + r + '="","",IF(B' + r + '="Pcs",D' + r + ',IFERROR(ROUND(D' + r +
  '/VALUE(REGEXEXTRACT(A' + r + ',"(\\d+)\\s*x\\s*[\\d.]+")),2),D' + r + ')))';

function addBarcode(d) {
  const name = String(d.name || "").trim(), code = String(d.barcode || "").replace(/\D/g, "");
  const buy = Number(d.buy), sell = String(d.sell || "").trim();
  if (!name) throw new Error("Item name is required");
  if (!(buy > 0)) throw new Error("Buying price is required");

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const today = new Date(); today.setHours(0, 0, 0, 0);

  /* ---------- Price tracker ---------- */
  const pt = ss.getSheetByName(PS.PRICE_TAB);
  const last = pt.getLastRow();
  const names = last >= PS.FIRST_ROW ? pt.getRange(PS.FIRST_ROW, 1, last - PS.FIRST_ROW + 1, 1).getValues() : [];
  let idx = names.findIndex(r => normName(r[0]) === normName(name));
  let priceNote = "";
  if (idx < 0) {
    const r = PS.FIRST_ROW;
    pt.insertRowBefore(r);
    pt.getRange(r + 1, 1, 1, 9).copyTo(pt.getRange(r, 1, 1, 9), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    pt.getRange(r, 1, 1, 9).setValues([[name, d.unit || "Pcs", "", buy, buy, "", today, "", PS.APP_SUPPLIER]]);
    pt.getRange(r, 3).setFormula(perPieceFormula(r));
    pt.getRange(r, 6).setFormulaR1C1("=RC[-2]-RC[-1]");
    priceNote = "new item";
  } else {
    const r = PS.FIRST_ROW + idx;
    const row = pt.getRange(r, 1, 1, 9).getValues()[0];
    const oldNew = Number(row[3]);
    if (!(Math.abs(oldNew - buy) < 0.001)) {
      pt.getRange(r, 5).setValue(row[3]);          // E Old Price  <- old New Price
      pt.getRange(r, 8).setValue(row[6]);          // H Old Date   <- old New Date
      pt.getRange(r, 4).setValue(buy);             // D New Price
      pt.getRange(r, 7).setValue(today);           // G New Date
      pt.getRange(r, 9).setValue(PS.APP_SUPPLIER); // I Supplier
      pt.getRange(r, 3).setFormula(perPieceFormula(r)); // C Per Piece
      priceNote = "price changed";
    }
  }

  if (priceNote && typeof sortTable_ === "function") sortTable_(pt);   // same red/green sort as the onEdit script

  /* ---------- Barcodes ---------- */
  const bc = ss.getSheetByName(PS.BARCODE_TAB);
  const bl = Math.max(bc.getLastRow(), 2);
  const ab = bc.getRange(2, 1, bl - 1, 2).getValues();
  const hasName = r => normName(r[1]) === normName(name), noCode = r => !String(r[0]).trim();
  let rows = [];                                        // sheet rows to write
  if (code) {
    let i = ab.findIndex(r => hasName(r) && codeKey(r[0]) === codeKey(code));
    if (i < 0) i = ab.findIndex(r => hasName(r) && noCode(r));
    if (i >= 0) rows = [i + 2];
  } else {
    ab.forEach((r, i) => { if (hasName(r)) rows.push(i + 2); });
  }
  if (!rows.length && (code || sell)) {
    const i = ab.findIndex(r => noCode(r) && !String(r[1]).trim());
    rows = [i < 0 ? bl + 1 : i + 2];
  }
  rows.forEach(row => {
    if (code) bc.getRange(row, 1).setNumberFormat("@").setValue(code);
    bc.getRange(row, 2).setValue(name);
    if (sell) {
      bc.getRange(row, 5).setNumberFormat("@").setValue(sell);   // text, so "60-62" never becomes a date
      bc.getRange(row, 8).setValue(buy);   // buy price when the selling price was set
    }
  });
  SpreadsheetApp.flush();
  return { ok: true, row: rows[0] || 0, price: priceNote };
}
