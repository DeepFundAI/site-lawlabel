// 100-Row Offline Batch CSV Parser & Shared-Header Merger (zero row wipe, persistent csvRowErrors)
import { createBlankState, evaluateLawLabel, FIELD_LIMITS } from './lawlabel-engine.mjs';
import { buildLawLabelLayout } from './label-layout.mjs';
import { findNonWinAnsiChars } from './winansi.mjs';

export const MAX_CSV_ROWS = 100;

export function parseCsvMatrix(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 1; }
        else inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c || '').trim() !== ''));
}

function parseFillingsCell(str) {
  const raw = String(str || '').trim();
  if (!raw) return { fillings: [], parseError: 'Missing fillings column (e.g., "80% COTTON BATTING; 20% POLYESTER FIBERS").' };
  const parts = raw.split(/[;|]/).map((p) => p.trim()).filter(Boolean);
  const fillings = [];
  for (const p of parts) {
    const m = p.match(/^(\d+(?:\.\d+)?)\s*%\s+(.+)$/);
    if (m) {
      fillings.push({ pct: m[1].trim(), material: m[2].trim() });
    } else {
      fillings.push({ pct: '', material: p });
    }
  }
  return { fillings, parseError: null };
}

function parseBoolCell(val, fallback = false) {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return fallback;
  if (s === 'true' || s === 'yes' || s === '1') return true;
  if (s === 'false' || s === 'no' || s === '0') return false;
  return null;
}

export function parseLawLabelCsv(rawText) {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) {
    return { ok: false, globalError: 'CSV must include a header row and at least 1 SKU row.', headers: [], rows: [] };
  }
  const headers = matrix[0].map((h) => String(h || '').trim().toLowerCase().replace(/\s+/g, '_'));
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    return { ok: false, globalError: `CSV has ${dataRows.length} rows, exceeding the free offline cap of ${MAX_CSV_ROWS} rows per batch.`, headers, rows: [] };
  }

  const parsedRows = dataRows.map((cells, idx) => {
    const csvRowErrors = [];
    if (cells.length !== headers.length) {
      csvRowErrors.push({ code: 'CSV_COL_MISMATCH', message: `Column count mismatch: expected ${headers.length}, got ${cells.length}.`, citation: 'CSV Format' });
    }
    const obj = {};
    headers.forEach((h, i) => { obj[h] = String(cells[i] ?? '').trim(); });
    const { fillings, parseError } = parseFillingsCell(obj.fillings);
    if (parseError) csvRowErrors.push({ code: 'CSV_FILLINGS_PARSE', message: parseError, citation: 'CSV Fillings' });

    const sku = obj.sku || `ROW-${idx + 1}`;
    if (sku.length > FIELD_LIMITS.sku) {
      csvRowErrors.push({
        code: 'CSV_SKU_TOO_LONG',
        message: `SKU exceeds ${FIELD_LIMITS.sku} characters (got ${sku.length}). Shorten SKU so it fits within the 2" sew margin.`,
        citation: 'FIELD_LIMITS'
      });
    }
    const badSkuChars = findNonWinAnsiChars(sku);
    if (badSkuChars.length) {
      csvRowErrors.push({
        code: 'CSV_SKU_NON_WINANSI',
        message: `SKU "${sku}" contains unsupported non-WinAnsi characters: ${badSkuChars.join(' ')}.`,
        citation: 'PDF Type1 WinAnsi'
      });
    }

    const sterilizedBool = parseBoolCell(obj.sterilized, false);
    if (sterilizedBool === null) csvRowErrors.push({ code: 'CSV_BOOL_INVALID', message: `Invalid sterilized boolean "${obj.sterilized}" (use true/false).`, citation: 'CSV Format' });
    const tb117Bool = parseBoolCell(obj.include_tb117, false);
    if (tb117Bool === null) csvRowErrors.push({ code: 'CSV_BOOL_INVALID', message: `Invalid include_tb117 boolean "${obj.include_tb117}" (use true/false).`, citation: 'CSV Format' });
    const dateOfDeliveryBool = parseBoolCell(obj.date_of_delivery, false);
    if (dateOfDeliveryBool === null) csvRowErrors.push({ code: 'CSV_BOOL_INVALID', message: `Invalid date_of_delivery boolean "${obj.date_of_delivery}" (use true/false).`, citation: 'CSV Format' });

    return {
      rowIndex: idx + 1,
      sku,
      raw: obj,
      fillings,
      sterilizedBool: Boolean(sterilizedBool),
      tb117Bool: Boolean(tb117Bool),
      dateOfDeliveryBool: Boolean(dateOfDeliveryBool),
      csvRowErrors
    };
  });

  return { ok: true, globalError: null, headers, rows: parsedRows };
}

export function evaluateBatchRows(parsedRows, sharedHeader, rulesDict, templatesDict) {
  const sh = sharedHeader || {};
  return parsedRows.map((r) => {
    const raw = r.raw || {};
    const state = {
      ...createBlankState(),
      templateId: raw.template_id || sh.templateId || '2x375',
      sewAllowanceIn: raw.sew_allowance_in || sh.sewAllowanceIn || '0.375',
      articleType: raw.article_type || sh.articleType || 'stuffed_toy',
      productLabel: raw.product_label || r.sku,
      fillings: r.fillings,
      urn: raw.urn || sh.urn || '',
      entityRole: (raw.entity_role || sh.entityRole || 'MADE FOR').toUpperCase(),
      companyName: raw.company_name || sh.companyName || '',
      companyAddress: raw.company_address || sh.companyAddress || '',
      countryOfOrigin: raw.country_of_origin || sh.countryOfOrigin || '',
      finishedSizeW: raw.finished_size_w || '',
      finishedSizeL: raw.finished_size_l || '',
      netWeightLb: raw.net_wt_lb || '',
      netWeightOz: raw.net_wt_oz || '',
      sterilized: r.sterilizedBool,
      sterilizationPermit: raw.sterilization_permit || sh.sterilizationPermit || '',
      includeTb117: r.tb117Bool,
      rnNumber: raw.rn_number || sh.rnNumber || '',
      dateOfDelivery: r.dateOfDeliveryBool
    };

    const evalRes = evaluateLawLabel(state, rulesDict, templatesDict);
    const layoutRes = buildLawLabelLayout(evalRes, rulesDict, templatesDict);

    // Persistently merge csvRowErrors — never wash away parse errors on shared-header edits!
    const mergedErrors = [
      ...(r.csvRowErrors || []),
      ...evalRes.errors,
      ...(layoutRes.overflowError ? [layoutRes.overflowError] : [])
    ];

    return {
      rowIndex: r.rowIndex,
      sku: r.sku,
      productLabel: state.productLabel,
      templateId: state.templateId,
      status: mergedErrors.length === 0 && layoutRes.status === 'READY' ? 'READY' : 'BLOCKED',
      errors: mergedErrors,
      warnings: evalRes.warnings,
      state,
      evalRes,
      layoutRes
    };
  });
}
