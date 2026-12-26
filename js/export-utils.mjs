// Pure client-side export & strict whitelist JSON import helpers (zero network calls, zero silent truncation)
import { createBlankState, FIELD_LIMITS, VALID_ENTITY_ROLES, VALID_SEW_ALLOWANCES } from './lawlabel-engine.mjs';
import { MAX_FILLINGS } from './fill-engine.mjs';

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSvgFile(svgString, filename) {
  triggerBlobDownload(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }), filename);
}
export function downloadPdfBytes(pdfBytes, filename) {
  triggerBlobDownload(new Blob([pdfBytes], { type: 'application/pdf' }), filename);
}
export function downloadCsvText(csvString, filename) {
  triggerBlobDownload(new Blob([csvString], { type: 'text/csv;charset=utf-8' }), filename);
}
export function downloadJsonFile(dataObj, filename) {
  triggerBlobDownload(new Blob([JSON.stringify(dataObj, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }), filename);
}

export function downloadPng300Dpi(svgString, widthPt, heightPt, filename) {
  return new Promise((resolve, reject) => {
    const pxPerPt = 300 / 72;
    const targetW = Math.max(480, Math.round(widthPt * pxPerPt));
    const targetH = Math.max(360, Math.round(heightPt * pxPerPt));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('PNG_ENCODE_FAILED'));
        triggerBlobDownload(blob, filename);
        resolve({ width: targetW, height: targetH, dpi: 300 });
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('SVG_IMAGE_DECODE_FAILED'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
  });
}

export function sanitizeFilename(name, fallback = 'lawlabel') {
  const cleaned = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const parts = cleaned.split('-').filter(Boolean);
  let out = '';
  for (const p of parts) {
    if (out.length + p.length + 1 > 44) break;
    out = out ? `${out}-${p}` : p;
  }
  return out || fallback;
}

function isPlainObject(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }

function checkStr(val, fieldName, maxLen) {
  if (val !== undefined && typeof val !== 'string') throw new Error(`Import rejected: ${fieldName} must be a string.`);
  const s = (val || '').trim();
  if (s.length > maxLen) throw new Error(`Import rejected: ${fieldName} exceeds ${maxLen} characters (got ${s.length}).`);
  return s;
}

function checkScalarNumStr(val, fieldName, maxLen = 12) {
  if (val === undefined || val === null) return '';
  if (typeof val !== 'string' && typeof val !== 'number') {
    throw new Error(`Import rejected: ${fieldName} must be a string or number.`);
  }
  if (typeof val === 'number' && !Number.isFinite(val)) {
    throw new Error(`Import rejected: ${fieldName} must be a finite number.`);
  }
  const s = String(val).trim();
  if (s.length > maxLen) {
    throw new Error(`Import rejected: ${fieldName} exceeds ${maxLen} characters (got ${s.length}).`);
  }
  return s;
}

function checkBool(val, fieldName) {
  if (val === undefined) return false;
  if (typeof val !== 'boolean') throw new Error(`Import rejected: ${fieldName} must be a boolean.`);
  return val;
}

export function parseImportedLawLabelJson(text, rulesDict, templatesDict) {
  if (typeof text !== 'string' || text.length > 150000) {
    throw new Error('File exceeds 150 KB limit or is invalid. Current label preserved.');
  }
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('Malformed JSON syntax. Current label preserved.'); }
  if (!isPlainObject(obj) || obj.format !== 'lawlabel-local-v1' || !isPlainObject(obj.state)) {
    throw new Error('Unrecognized file format. Import a JSON backup exported by LawLabel Local.');
  }
  const s = obj.state;
  const blank = createBlankState();
  const validTemplates = new Set(templatesDict.templates.map((t) => t.id));
  const templateId = s.templateId === undefined ? '2x375' : s.templateId;
  if (!validTemplates.has(templateId)) throw new Error('Import rejected: invalid templateId.');
  const sewAllowanceIn = s.sewAllowanceIn === undefined ? '0.375' : checkScalarNumStr(s.sewAllowanceIn, 'sewAllowanceIn', 8);
  if (!VALID_SEW_ALLOWANCES.includes(sewAllowanceIn)) throw new Error('Import rejected: invalid sewAllowanceIn.');
  const articleType = s.articleType === undefined ? 'stuffed_toy' : s.articleType;
  if (typeof articleType !== 'string' || !rulesDict.articleTypes[articleType]) throw new Error('Import rejected: invalid articleType.');
  const entityRole = s.entityRole === undefined ? 'MADE FOR' : s.entityRole;
  if (typeof entityRole !== 'string' || !VALID_ENTITY_ROLES.includes(entityRole)) throw new Error('Import rejected: invalid entityRole.');

  if (s.fillings !== undefined && (!Array.isArray(s.fillings) || s.fillings.length > MAX_FILLINGS)) {
    throw new Error(`Import rejected: fillings must be an array (1-${MAX_FILLINGS} components).`);
  }
  const fillings = (s.fillings || blank.fillings).map((r, idx) => {
    if (!isPlainObject(r)) throw new Error(`Import rejected: fillings[${idx}] invalid.`);
    return {
      material: checkStr(r.material, `fillings[${idx}].material`, FIELD_LIMITS.material),
      pct: checkScalarNumStr(r.pct, `fillings[${idx}].pct`, 12)
    };
  });

  return {
    format: obj.format,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    state: {
      ...blank,
      templateId,
      sewAllowanceIn,
      articleType,
      entityRole,
      productLabel: checkStr(s.productLabel, 'productLabel', FIELD_LIMITS.productLabel),
      omitToyPercentages: checkBool(s.omitToyPercentages, 'omitToyPercentages'),
      fillings,
      sterilized: checkBool(s.sterilized, 'sterilized'),
      sterilizationPermit: checkStr(s.sterilizationPermit, 'sterilizationPermit', FIELD_LIMITS.sterilizationPermit),
      urn: checkStr(s.urn, 'urn', FIELD_LIMITS.urn),
      companyName: checkStr(s.companyName, 'companyName', FIELD_LIMITS.companyName),
      companyAddress: checkStr(s.companyAddress, 'companyAddress', FIELD_LIMITS.companyAddress),
      countryOfOrigin: checkStr(s.countryOfOrigin, 'countryOfOrigin', FIELD_LIMITS.countryOfOrigin),
      dateOfDelivery: checkBool(s.dateOfDelivery, 'dateOfDelivery'),
      rnNumber: checkStr(s.rnNumber, 'rnNumber', FIELD_LIMITS.rnNumber),
      finishedSizeW: checkScalarNumStr(s.finishedSizeW, 'finishedSizeW', 12),
      finishedSizeL: checkScalarNumStr(s.finishedSizeL, 'finishedSizeL', 12),
      netWeightLb: checkScalarNumStr(s.netWeightLb, 'netWeightLb', 12),
      netWeightOz: checkScalarNumStr(s.netWeightOz, 'netWeightOz', 12),
      includeTb117: checkBool(s.includeTb117, 'includeTb117'),
      enableCanadaTlar: checkBool(s.enableCanadaTlar, 'enableCanadaTlar'),
      caOuterShellFr: checkStr(s.caOuterShellFr, 'caOuterShellFr', FIELD_LIMITS.caOuterShell),
      caOuterShellEn: checkStr(s.caOuterShellEn, 'caOuterShellEn', FIELD_LIMITS.caOuterShell),
      caFillingFr: checkStr(s.caFillingFr, 'caFillingFr', FIELD_LIMITS.caFilling),
      caFillingEn: checkStr(s.caFillingEn, 'caFillingEn', FIELD_LIMITS.caFilling),
      caNumber: checkStr(s.caNumber, 'caNumber', FIELD_LIMITS.caNumber),
      caDealer: checkStr(s.caDealer, 'caDealer', FIELD_LIMITS.caDealer)
    }
  };
}
