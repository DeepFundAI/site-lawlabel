// Batch CSV Studio controller (/batch-csv/) — 100 SKUs free offline, persistent shared-header merge & csvRowErrors guard
import { LAWLABEL_RULES, LAWLABEL_TEMPLATES, CSV_SAMPLES } from './data-bundle.mjs';
import { parseLawLabelCsv, evaluateBatchRows } from './csv-batch.mjs';
import { generateBatchSheetPdf } from './pdf-generator.mjs';
import { downloadPdfBytes, downloadCsvText } from './export-utils.mjs';

const el = (id) => document.getElementById(id);
let activeSampleId = CSV_SAMPLES.samples[0].id;
let activeTemplateId = CSV_SAMPLES.samples[0].templateId;
let parsedRows = [];
let evaluatedRows = [];
let csvDirty = false;
let globalCsvError = '';

const SHARED_FIELDS = [
  ['bSewAllowance', 'sewAllowanceIn'],
  ['bUrn', 'urn'],
  ['bEntityRole', 'entityRole'],
  ['bCompanyName', 'companyName'],
  ['bCompanyAddress', 'companyAddress'],
  ['bCountryOfOrigin', 'countryOfOrigin']
];

function readSharedHeader() {
  const hdr = { templateId: activeTemplateId };
  for (const [id, key] of SHARED_FIELDS) {
    if (el(id)) hdr[key] = el(id).value || '';
  }
  return hdr;
}

function renderTemplateBar() {
  const bar = el('batchTemplateBar');
  bar.textContent = '';
  for (const t of LAWLABEL_TEMPLATES.templates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip${t.id === activeTemplateId ? ' active' : ''}`;
    btn.dataset.templateId = t.id;
    btn.textContent = t.shortLabel;
    btn.title = t.name;
    btn.addEventListener('click', () => {
      activeTemplateId = t.id;
      renderTemplateBar();
      reEvaluateWithoutWipingRows();
    });
    bar.appendChild(btn);
  }
}

function renderSampleBar() {
  const bar = el('packBar');
  bar.textContent = '';
  for (const s of CSV_SAMPLES.samples) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip${s.id === activeSampleId ? ' active' : ''}`;
    btn.dataset.packId = s.id;
    btn.textContent = s.name;
    btn.addEventListener('click', () => loadSample(s.id));
    bar.appendChild(btn);
  }
}

function loadSample(sampleId) {
  const sample = CSV_SAMPLES.samples.find((s) => s.id === sampleId) || CSV_SAMPLES.samples[0];
  activeSampleId = sample.id;
  activeTemplateId = sample.templateId;
  el('csvInput').value = sample.csv;
  csvDirty = false;
  renderSampleBar();
  renderTemplateBar();
  runFullParse();
}

function runFullParse() {
  const res = parseLawLabelCsv(el('csvInput').value);
  csvDirty = false;
  if (!res.ok) {
    globalCsvError = res.globalError;
    parsedRows = [];
    evaluatedRows = [];
  } else {
    globalCsvError = '';
    parsedRows = res.rows;
    evaluatedRows = evaluateBatchRows(parsedRows, readSharedHeader(), LAWLABEL_RULES, LAWLABEL_TEMPLATES);
  }
  renderQueue();
}

function reEvaluateWithoutWipingRows() {
  if (csvDirty) {
    renderQueue();
    return;
  }
  if (parsedRows.length) {
    evaluatedRows = evaluateBatchRows(parsedRows, readSharedHeader(), LAWLABEL_RULES, LAWLABEL_TEMPLATES);
    renderQueue();
  }
}

function renderQueue() {
  const tbody = el('batchTbody');
  const statusEl = el('batchStatus');
  const btnExport = el('btnExportBatchPdf');
  const countBadge = el('batchCountBadge');
  tbody.textContent = '';
  statusEl.classList.remove('warn-banner', 'danger-banner');

  if (csvDirty) {
    btnExport.disabled = true;
    statusEl.classList.add('warn-banner');
    statusEl.textContent = 'UNPARSED CSV EDITS — Click "Parse & Audit CSV" to re-audit before exporting.';
    return;
  }
  if (globalCsvError) {
    btnExport.disabled = true;
    countBadge.textContent = '0 rows';
    countBadge.className = 'badge danger';
    statusEl.classList.add('danger-banner');
    statusEl.textContent = `LOCKED: ${globalCsvError}`;
    return;
  }

  const readyCount = evaluatedRows.filter((r) => r.status === 'READY').length;
  const blockedCount = evaluatedRows.length - readyCount;
  countBadge.textContent = `${readyCount}/${evaluatedRows.length} ready`;
  countBadge.className = `badge ${blockedCount === 0 && evaluatedRows.length > 0 ? 'ok' : 'danger'}`;

  for (const r of evaluatedRows) {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td');
    td1.textContent = `${r.rowIndex} (${r.sku})`;
    const td2 = document.createElement('td');
    td2.textContent = r.productLabel || '(blank)';
    const td3 = document.createElement('td');
    td3.textContent = `${r.state.urn || '(missing URN)'} | ${r.state.countryOfOrigin || '(missing origin)'}`;
    const td4 = document.createElement('td');
    td4.textContent = r.layoutRes?.usTag
      ? `${r.templateId} · ${r.layoutRes.usTag.usedLiveH}/${r.layoutRes.usTag.liveBox.h} pt · ${r.layoutRes.usTag.minMandatoryCapsFs}pt`
      : r.templateId;
    const td5 = document.createElement('td');
    td5.textContent = r.status === 'READY'
      ? 'PASS — Ready to print'
      : r.errors.map((e) => `[${e.code}] ${e.message}`).join(' | ');
    tr.append(td1, td2, td3, td4, td5);
    tbody.appendChild(tr);
  }

  const allReady = evaluatedRows.length > 0 && blockedCount === 0;
  btnExport.disabled = !allReady;
  if (allReady) {
    statusEl.textContent = `PASS: All ${evaluatedRows.length} SKU(s) passed IABFLO compliance and >= 12.6 pt (1/8" cap-height) geometry checks.`;
  } else {
    statusEl.classList.add('danger-banner');
    statusEl.textContent = `LOCKED: ${blockedCount} of ${evaluatedRows.length} SKU(s) failed compliance, CSV structure, or die-fit checks. Fix all rows to unlock Batch PDF.`;
  }
}

for (const [id] of SHARED_FIELDS) {
  const node = el(id);
  if (!node) continue;
  node.addEventListener(node.tagName === 'SELECT' ? 'change' : 'input', reEvaluateWithoutWipingRows);
}

el('csvInput')?.addEventListener('input', () => {
  csvDirty = true;
  renderQueue();
});
el('btnParseCsv')?.addEventListener('click', runFullParse);
el('btnDownloadSampleCsv')?.addEventListener('click', () => {
  try {
    downloadCsvText(el('csvInput').value, `lawlabel-${activeSampleId}.csv`);
  } catch (err) {
    const statusEl = el('batchStatus');
    if (statusEl) {
      statusEl.classList.remove('warn-banner');
      statusEl.classList.add('danger-banner');
      statusEl.textContent = `CSV download failed: ${err?.message || String(err)}`;
    }
  }
});
el('fileUploadCsv')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => {
    const statusEl = el('batchStatus');
    if (statusEl) {
      statusEl.classList.remove('warn-banner');
      statusEl.classList.add('danger-banner');
      statusEl.textContent = 'Failed to read CSV file. Previous batch state preserved.';
    }
  };
  reader.onload = () => {
    try {
      el('csvInput').value = String(reader.result || '');
      runFullParse();
    } catch (err) {
      const statusEl = el('batchStatus');
      if (statusEl) {
        statusEl.classList.remove('warn-banner');
        statusEl.classList.add('danger-banner');
        statusEl.textContent = `CSV parse failed: ${err?.message || String(err)}`;
      }
    }
  };
  reader.readAsText(file);
});
el('btnExportBatchPdf')?.addEventListener('click', () => {
  if (csvDirty || !evaluatedRows.length || evaluatedRows.some((r) => r.status !== 'READY')) return;
  const btn = el('btnExportBatchPdf');
  const statusEl = el('batchStatus');
  if (btn) btn.disabled = true;
  try {
    const bytes = generateBatchSheetPdf(evaluatedRows);
    downloadPdfBytes(bytes, `lawlabel-batch-${activeTemplateId}-${evaluatedRows.length}skus.pdf`);
    if (statusEl) {
      statusEl.classList.remove('warn-banner', 'danger-banner');
      statusEl.textContent = `Downloaded Multi-Up US Letter Batch PDF for ${evaluatedRows.length} SKU(s).`;
    }
  } catch (err) {
    if (statusEl) {
      statusEl.classList.remove('warn-banner');
      statusEl.classList.add('danger-banner');
      statusEl.textContent = `Batch PDF export failed: ${err?.message || String(err)}`;
    }
  } finally {
    if (btn) btn.disabled = csvDirty || !evaluatedRows.length || evaluatedRows.some((r) => r.status !== 'READY');
  }
});

loadSample(activeSampleId);
