// Vector PDF 1.4 generators for LawLabel Local v1.0.1:
// 1) 1:1 Print-Ready Individual Tag PDF (crop marks + sew-in dashed line + optional adjacent Canada TLAR tag)
// 2) US Letter Multi-Up Sheet PDF (auto grid + 0-6 in & 0-150 mm dual calibration rulers + compliance summary)
// 3) Batch CSV Multi-Up Sheet PDF (up to 100 SKUs)
import { assemblePdfDocument, drawLinePdf, drawRectPdf, drawTextPdf } from './pdf-primitives.mjs';
import { measureTextPt } from './text-metrics.mjs';

const MM_TO_PT = 72 / 25.4;
const LETTER_W = 612;
const LETTER_H = 792;

function drawCropMarks(ops, ox, oy, w, h, pageH) {
  const len = 8;
  const off = 3;
  const c = '#000000';
  // Top-left
  drawLinePdf(ops, ox - off - len, oy, ox - off, oy, 0.5, c, pageH);
  drawLinePdf(ops, ox, oy - off - len, ox, oy - off, 0.5, c, pageH);
  // Top-right
  drawLinePdf(ops, ox + w + off, oy, ox + w + off + len, oy, 0.5, c, pageH);
  drawLinePdf(ops, ox + w, oy - off - len, ox + w, oy - off, 0.5, c, pageH);
  // Bottom-left
  drawLinePdf(ops, ox - off - len, oy + h, ox - off, oy + h, 0.5, c, pageH);
  drawLinePdf(ops, ox, oy + h + off, ox, oy + h + off + len, 0.5, c, pageH);
  // Bottom-right
  drawLinePdf(ops, ox + w + off, oy + h, ox + w + off + len, oy + h, 0.5, c, pageH);
  drawLinePdf(ops, ox + w, oy + h + off, ox + w, oy + h + off + len, 0.5, c, pageH);
}

function fitSewCaption(caption, maxWidthPt, baseFs = 5.6) {
  let text = String(caption || '');
  let fs = baseFs;
  if (measureTextPt(text, fs, false) <= maxWidthPt) return { text, fs };
  const compact = text.replace(/^SEW\s*\([^)]*\)\s*·\s*/, 'SEW · ');
  if (compact !== text) {
    text = compact;
    if (measureTextPt(text, fs, false) <= maxWidthPt) return { text, fs };
  }
  const wAtBase = measureTextPt(text, fs, false);
  if (wAtBase > maxWidthPt && wAtBase > 0) {
    fs = Math.max(3.4, Number((fs * (maxWidthPt / wAtBase) - 0.05).toFixed(2)));
    while (fs > 2.8 && measureTextPt(text, fs, false) > maxWidthPt) {
      fs = Number((fs - 0.1).toFixed(2));
    }
  }
  return { text, fs };
}

function drawTagIntoOps(ops, tag, ox, oy, pageH, sewCaption) {
  const { sewPt, liveBox, widthPt, heightPt, items, rules } = tag;
  const stitchY = oy + sewPt - 3.5;
  // Pure white outer stock cut box
  drawRectPdf(ops, ox, oy, widthPt, heightPt, { fill: '#FFFFFF', stroke: '#000000', strokeWidth: 0.85 }, pageH);
  // Visible dashed stitch line strictly inside top sew allowance (above statutory live area)
  drawLinePdf(ops, ox + 1, stitchY, ox + widthPt - 1, stitchY, 0.75, '#000000', pageH, '3.5 2.5');
  const fittedSew = fitSewCaption(sewCaption, widthPt - 8, 5.6);
  drawTextPdf(ops, ox + widthPt / 2, oy + (sewPt - 3.5) / 2 + fittedSew.fs * 0.36, fittedSew.text, fittedSew.fs, false, '#000000', pageH, 'center');
  // Statutory live box solid pure-black border (>= 144x216 pt exclusive of sew allowance)
  drawRectPdf(ops, ox + liveBox.x, oy + liveBox.y, liveBox.w, liveBox.h, { stroke: '#000000', strokeWidth: 1.0 }, pageH);
  // Horizontal divider rules
  for (const r of rules) {
    drawLinePdf(ops, ox + r.x1, oy + r.y, ox + r.x2, oy + r.y, r.width, '#000000', pageH);
  }
  // Text spans (#000000 pure black ink)
  for (const it of items) {
    drawTextPdf(ops, ox + it.x, oy + it.y, it.text, it.fs, it.bold, '#000000', pageH, it.align, it.italic);
  }
}

function drawDualCalibrationRulers(ops, x0, yIn, pageH) {
  // 0-6 inch ruler = 432.00 pt exact
  const w6in = 6 * 72;
  drawLinePdf(ops, x0, yIn, x0 + w6in, yIn, 0.9, '#000000', pageH);
  for (let i = 0; i <= 24; i += 1) {
    const tx = x0 + i * 18;
    const isInch = i % 4 === 0;
    const tickH = isInch ? 7 : (i % 2 === 0 ? 4.5 : 2.5);
    drawLinePdf(ops, tx, yIn - tickH, tx, yIn, 0.6, '#000000', pageH);
    if (isInch) drawTextPdf(ops, tx, yIn - 9, `${i / 4}"`, 6.2, false, '#000000', pageH, 'center');
  }
  drawTextPdf(ops, x0 + w6in + 8, yIn - 1, '6.00 in (100% scale check)', 6.5, true, '#000000', pageH, 'left');

  // 0-150 mm ruler = 425.20 pt exact
  const yMm = yIn + 22;
  const w150mm = 150 * MM_TO_PT;
  drawLinePdf(ops, x0, yMm, x0 + w150mm, yMm, 0.9, '#000000', pageH);
  for (let mm = 0; mm <= 150; mm += 10) {
    const tx = x0 + mm * MM_TO_PT;
    const major = mm % 50 === 0;
    drawLinePdf(ops, tx, yMm - (major ? 7 : 4), tx, yMm, 0.6, '#000000', pageH);
    if (major) drawTextPdf(ops, tx, yMm - 9, `${mm}mm`, 6.2, false, '#000000', pageH, 'center');
  }
  drawTextPdf(ops, x0 + w150mm + 8, yMm - 1, '150.0 mm (Print Actual Size)', 6.5, true, '#000000', pageH, 'left');
}

export function generateIndividualTagPdf(evalRes, layoutRes) {
  if (!layoutRes || layoutRes.status !== 'READY') throw new Error('Cannot export blocked law label.');
  const margin = 24;
  const pageW = Number((layoutRes.totalWidthPt + margin * 2).toFixed(2));
  const pageH = Number((layoutRes.totalHeightPt + margin * 2).toFixed(2));
  const ops = [];
  const sewIn = (layoutRes.usTag.sewPt / 72).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  drawTagIntoOps(ops, layoutRes.usTag, margin, margin, pageH, `SEW MARGIN (${sewIn}")`);
  drawCropMarks(ops, margin, margin, layoutRes.usTag.widthPt, layoutRes.usTag.heightPt, pageH);
  if (layoutRes.caTag) {
    const caX = margin + layoutRes.usTag.widthPt + layoutRes.gapPt;
    drawTagIntoOps(ops, layoutRes.caTag, caX, margin, pageH, `CA TLAR (${sewIn}" SEW)`);
    drawCropMarks(ops, caX, margin, layoutRes.caTag.widthPt, layoutRes.caTag.heightPt, pageH);
  }
  return assemblePdfDocument([{ w: pageW, h: pageH, ops }]);
}

export function generateLetterMultiUpPdf(evalRes, layoutRes) {
  if (!layoutRes || layoutRes.status !== 'READY') throw new Error('Cannot export blocked law label.');
  const norm = evalRes.normalized;
  const ops = [];
  const marginX = 36;
  const topY = 36;

  drawTextPdf(ops, marginX, topY, 'LawLabel Local v1.0.1 — 1:1 US Letter Proof & Multi-Up Print Sheet', 11.0, true, '#000000', LETTER_H, 'left');
  drawTextPdf(ops, marginX, topY + 13, `Die: ${norm.template.name} (Live >= 2"x3") | Sew: +${norm.sewAllowanceIn}" | Mandatory Bold Caps: ${layoutRes.usTag.minMandatoryCapsFs} pt (${layoutRes.usTag.minMandatoryCapHeightPt} pt cap-ht > 9.00 pt = 1/8")`, 7.2, false, '#000000', LETTER_H, 'left');
  drawTextPdf(ops, marginX, topY + 24, `URN: ${norm.urn} | Stock: White Tear-Resistant (Tyvek/Valeron) · Black Ink Only · Print ONE Side Only (Leave Back Blank)`, 7.0, false, '#000000', LETTER_H, 'left');

  const unitW = layoutRes.totalWidthPt;
  const unitH = layoutRes.totalHeightPt;
  const gapX = 18;
  const gapY = 18;
  const usableW = LETTER_W - marginX * 2;
  const gridStartY = 82;
  const footerReserve = 76;
  const usableH = LETTER_H - gridStartY - footerReserve;

  const cols = Math.max(1, Math.floor((usableW + gapX) / (unitW + gapX)));
  const rows = Math.max(1, Math.floor((usableH + gapY) / (unitH + gapY)));
  const sewIn = (layoutRes.usTag.sewPt / 72).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const ox = marginX + c * (unitW + gapX);
      const oy = gridStartY + r * (unitH + gapY);
      drawTagIntoOps(ops, layoutRes.usTag, ox, oy, LETTER_H, `SEW MARGIN (${sewIn}")`);
      drawCropMarks(ops, ox, oy, layoutRes.usTag.widthPt, layoutRes.usTag.heightPt, LETTER_H);
      if (layoutRes.caTag) {
        const caX = ox + layoutRes.usTag.widthPt + layoutRes.gapPt;
        drawTagIntoOps(ops, layoutRes.caTag, caX, oy, LETTER_H, `CA TLAR (${sewIn}" SEW)`);
        drawCropMarks(ops, caX, oy, layoutRes.caTag.widthPt, layoutRes.caTag.heightPt, LETTER_H);
      }
    }
  }

  drawDualCalibrationRulers(ops, marginX, LETTER_H - 48, LETTER_H);
  return assemblePdfDocument([{ w: LETTER_W, h: LETTER_H, ops }]);
}

export function generateBatchSheetPdf(readyItems) {
  if (!Array.isArray(readyItems) || readyItems.length === 0) throw new Error('No ready rows to export.');
  const pages = [];
  const marginX = 36;
  const gridStartY = 74;
  const footerReserve = 76;
  const gapX = 18;
  const gapY = 18;
  const usableW = LETTER_W - marginX * 2;
  const usableH = LETTER_H - gridStartY - footerReserve;

  let curOps = [];
  let curX = marginX;
  let curY = gridStartY;
  let rowMaxH = 0;
  let pageNum = 1;

  const startPage = () => {
    curOps = [];
    drawTextPdf(curOps, marginX, 34, `LawLabel Local v1.0.1 — Batch SKU Print Sheet (Page ${pageNum})`, 10.5, true, '#000000', LETTER_H, 'left');
    drawTextPdf(curOps, marginX, 47, `Total Ready SKUs: ${readyItems.length} | Mandatory Bold Caps >= 12.6 pt (>= 1/8" cap-height) | Print 100% Actual Size, One-Sided`, 7.0, false, '#000000', LETTER_H, 'left');
    curX = marginX;
    curY = gridStartY;
    rowMaxH = 0;
  };
  const finishPage = () => {
    drawDualCalibrationRulers(curOps, marginX, LETTER_H - 48, LETTER_H);
    pages.push({ w: LETTER_W, h: LETTER_H, ops: curOps });
  };

  startPage();
  for (const item of readyItems) {
    const lay = item.layoutRes;
    const uW = lay.totalWidthPt;
    const uH = lay.totalHeightPt;
    if (curX > marginX && curX + uW > marginX + usableW + 0.5) {
      curX = marginX;
      curY += rowMaxH + gapY;
      rowMaxH = 0;
    }
    if (curY + uH > gridStartY + usableH + 0.5) {
      finishPage();
      pageNum += 1;
      startPage();
    }
    const sewIn = (lay.usTag.sewPt / 72).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
    drawTagIntoOps(curOps, lay.usTag, curX, curY, LETTER_H, `SEW (${sewIn}") · ${item.sku}`);
    drawCropMarks(curOps, curX, curY, lay.usTag.widthPt, lay.usTag.heightPt, LETTER_H);
    curX += uW + gapX;
    rowMaxH = Math.max(rowMaxH, uH);
  }
  finishPage();
  return assemblePdfDocument(pages);
}
