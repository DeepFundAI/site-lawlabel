// Main controller for LawLabel Local Workbench (/) — strict CSP connect-src 'none'
import { LAWLABEL_RULES, LAWLABEL_TEMPLATES, LAWLABEL_PRESETS } from './data-bundle.mjs';
import { createBlankState, evaluateLawLabel } from './lawlabel-engine.mjs';
import { buildLawLabelLayout } from './label-layout.mjs';
import { renderLawLabelSvg } from './label-svg-renderer.mjs';
import { generateIndividualTagPdf, generateLetterMultiUpPdf } from './pdf-generator.mjs';
import {
  downloadSvgFile, downloadPng300Dpi, downloadPdfBytes, downloadJsonFile,
  sanitizeFilename, parseImportedLawLabelJson
} from './export-utils.mjs';
import { populateFormFromState, bindFormListeners } from './app-main-form.mjs';

const el = (id) => document.getElementById(id);
const state = Object.assign(createBlankState(), structuredClone(LAWLABEL_PRESETS[0].state));
let activePresetId = LAWLABEL_PRESETS[0].id;
let lastEval = null;
let lastLayout = null;
let lastSvgObj = null;

function setExportStatus(msg, kind = 'ok') {
  const box = el('exportStatus');
  if (!box) return;
  box.textContent = msg;
  box.classList.remove('hidden', 'warn-banner', 'danger-banner');
  if (kind === 'warn') box.classList.add('warn-banner');
  if (kind === 'danger') box.classList.add('danger-banner');
}

function populateFillingDatalist() {
  const dl = el('officialFillingList');
  if (!dl) return;
  dl.textContent = '';
  for (const term of LAWLABEL_RULES.officialFillingExamples) {
    const opt = document.createElement('option');
    opt.value = term;
    dl.appendChild(opt);
  }
}

function renderPresets() {
  const bar = el('presetBar');
  bar.textContent = '';
  for (const p of LAWLABEL_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip${p.id === activePresetId ? ' active' : ''}`;
    btn.dataset.presetId = p.id;
    btn.textContent = p.shortName;
    btn.title = p.name;
    btn.addEventListener('click', () => {
      activePresetId = p.id;
      Object.assign(state, createBlankState(), structuredClone(p.state));
      populateFormFromState(state, recomputeAndRender);
      renderPresets();
      recomputeAndRender();
    });
    bar.appendChild(btn);
  }
}

function renderTemplateBar(evalRes, layoutRes) {
  const bar = el('templateBar');
  bar.textContent = '';
  const fittingSet = new Set(layoutRes?.fittingTemplateIds || []);
  for (const t of LAWLABEL_TEMPLATES.templates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const fits = evalRes.status === 'READY' && fittingSet.has(t.id);
    const fitCls = evalRes.status === 'READY' ? (fits ? ' chip-fit' : ' chip-overflow') : '';
    btn.className = `chip${t.id === state.templateId ? ' active' : ''}${fitCls}`;
    btn.dataset.templateId = t.id;
    btn.title = t.useCase;
    btn.textContent = t.shortLabel + (evalRes.status === 'READY' && !fits ? ' (Overflow)' : '');
    btn.addEventListener('click', () => {
      state.templateId = t.id;
      recomputeAndRender();
    });
    bar.appendChild(btn);
  }
}

function renderAuditList(evalRes, layoutRes) {
  const panel = el('auditPanel');
  panel.textContent = '';
  const ul = document.createElement('ul');
  ul.className = 'alert-list';
  for (const err of evalRes.errors) {
    const li = document.createElement('li');
    li.className = 'alert-danger';
    li.textContent = `BLOCKED [${err.citation}]: ${err.message}`;
    ul.appendChild(li);
  }
  if (evalRes.status === 'READY' && layoutRes.overflowError) {
    const li = document.createElement('li');
    li.className = 'alert-danger';
    li.textContent = `OVERFLOW HARD-BLOCK [${layoutRes.overflowError.citation}]: ${layoutRes.overflowError.message}`;
    ul.appendChild(li);
  }
  for (const w of evalRes.warnings) {
    const li = document.createElement('li');
    li.className = 'alert-warn';
    li.textContent = `WARNING [${w.citation}]: ${w.message}`;
    ul.appendChild(li);
  }
  if (!ul.children.length) {
    const li = document.createElement('li');
    li.className = 'alert-info';
    li.textContent = 'PASS: 100% integer fill math, single URN lock, true 1/8" (9.05 pt cap-ht) bold caps, >= 2"x3" live print zone, and black-on-white one-sided English rules satisfied.';
    ul.appendChild(li);
  }
  panel.appendChild(ul);
}

function recomputeAndRender() {
  lastEval = evaluateLawLabel(state, LAWLABEL_RULES, LAWLABEL_TEMPLATES);
  lastLayout = buildLawLabelLayout(lastEval, LAWLABEL_RULES, LAWLABEL_TEMPLATES);

  const fillBadge = el('fillTotalBadge');
  if (fillBadge) {
    const omit = state.articleType === 'stuffed_toy' && state.omitToyPercentages;
    fillBadge.textContent = omit ? 'Toy % Omitted (IABFLO)' : `Fill Sum: ${lastEval.normalized.totalPct}%`;
    fillBadge.className = `badge ${omit || lastEval.normalized.totalPct === 100 ? 'ok' : 'danger'}`;
  }

  renderTemplateBar(lastEval, lastLayout);
  const stage = el('svgStage');
  stage.textContent = '';

  const canExport = lastEval.status === 'READY' && lastLayout.status === 'READY';
  const badge = el('statusBadge');
  if (canExport) {
    const u = lastLayout.usTag;
    const caText = lastLayout.caTag ? ' + Separate CA TLAR Tag' : '';
    badge.textContent = `READY · ${lastEval.normalized.template.shortLabel}${caText}`;
    badge.className = 'badge ok';
    el('geometrySummary').textContent =
      `Live Area: ${(u.liveBox.w / 72).toFixed(2)}"×${(u.liveBox.h / 72).toFixed(2)}" (+${lastEval.normalized.sewAllowanceIn}" sew) | Bold Caps: ${u.minMandatoryCapsFs} pt (${u.minMandatoryCapHeightPt} pt cap-ht > 9.00 pt = 1/8") | Ink: #000000`;
    lastSvgObj = renderLawLabelSvg(lastLayout);
    const parsed = new DOMParser().parseFromString(lastSvgObj.svg, 'image/svg+xml');
    stage.appendChild(document.importNode(parsed.documentElement, true));
  } else {
    lastSvgObj = null;
    el('exportStatus')?.classList.add('hidden');
    badge.textContent = lastEval.status === 'READY' ? 'BLOCKED (DIE OVERFLOW)' : 'BLOCKED (COMPLIANCE)';
    badge.className = 'badge danger';
    el('geometrySummary').textContent = 'Exports locked and stale preview cleared until all regulatory or die-fit blockers are fixed.';
    const box = document.createElement('div');
    box.className = 'blocked-stage';
    const st = document.createElement('strong');
    st.textContent = lastEval.status === 'READY' ? 'Die Overflow — 1/8" Bold Caps Protected' : 'Compliance Hard-Block — Stale Preview Cleared';
    const p = document.createElement('p');
    p.textContent = lastEval.status === 'READY'
      ? (lastLayout.overflowError?.message || 'Switch to a taller die size above.')
      : `${lastEval.errors.length} compliance error(s) detected. Resolve blockers below to unlock vector exports.`;
    box.append(st, p);
    stage.appendChild(box);
  }

  for (const id of ['btnExportSinglePdf', 'btnExportLetterPdf', 'btnExportSvg', 'btnExportPng', 'btnExportJson']) {
    if (el(id)) el(id).disabled = !canExport;
  }
  renderAuditList(lastEval, lastLayout);
}

el('btnExportSinglePdf')?.addEventListener('click', () => {
  if (!lastEval || !lastLayout || lastEval.status !== 'READY' || lastLayout.status !== 'READY') return;
  try {
    const bytes = generateIndividualTagPdf(lastEval, lastLayout);
    downloadPdfBytes(bytes, `${sanitizeFilename(state.productLabel || state.urn)}-1to1-tag.pdf`);
    setExportStatus('Downloaded 1:1 Print-Ready Individual Tag PDF with crop marks & dashed sew-in line.');
  } catch (err) {
    setExportStatus(`1:1 Tag PDF export failed: ${err?.message || String(err)}`, 'danger');
  }
});

el('btnExportLetterPdf')?.addEventListener('click', () => {
  if (!lastEval || !lastLayout || lastEval.status !== 'READY' || lastLayout.status !== 'READY') return;
  try {
    const bytes = generateLetterMultiUpPdf(lastEval, lastLayout);
    downloadPdfBytes(bytes, `${sanitizeFilename(state.productLabel || state.urn)}-letter-multiup.pdf`);
    setExportStatus('Downloaded US Letter Multi-Up Sheet PDF with 6-in / 150-mm calibration rulers.');
  } catch (err) {
    setExportStatus(`US Letter PDF export failed: ${err?.message || String(err)}`, 'danger');
  }
});

el('btnExportSvg')?.addEventListener('click', () => {
  if (!lastSvgObj?.svg) return;
  try {
    downloadSvgFile(lastSvgObj.svg, `${sanitizeFilename(state.productLabel || state.urn)}.svg`);
    setExportStatus('Downloaded exact-inch vector SVG.');
  } catch (err) {
    setExportStatus(`SVG export failed: ${err?.message || String(err)}`, 'danger');
  }
});

el('btnExportPng')?.addEventListener('click', async () => {
  if (!lastSvgObj?.svg) return;
  const btn = el('btnExportPng');
  if (btn) btn.disabled = true;
  try {
    await downloadPng300Dpi(lastSvgObj.svg, lastSvgObj.widthPt, lastSvgObj.heightPt, `${sanitizeFilename(state.productLabel || state.urn)}-300dpi.png`);
    setExportStatus('Downloaded 300 DPI pure-white PNG.');
  } catch (err) {
    setExportStatus(`300 DPI PNG export failed: ${err?.message || String(err)}`, 'danger');
  } finally {
    if (btn) btn.disabled = !(lastEval?.status === 'READY' && lastLayout?.status === 'READY');
  }
});

el('btnExportJson')?.addEventListener('click', () => {
  if (!lastEval || !lastLayout || lastEval.status !== 'READY' || lastLayout.status !== 'READY') return;
  try {
    downloadJsonFile({ format: 'lawlabel-local-v1', exportedAt: new Date().toISOString(), state }, `${sanitizeFilename(state.productLabel || state.urn)}-backup.json`);
    setExportStatus('Saved offline JSON backup.');
  } catch (err) {
    setExportStatus(`JSON backup export failed: ${err?.message || String(err)}`, 'danger');
  }
});

el('fileImportJson')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => setExportStatus('Failed to read JSON file. Current label preserved.', 'danger');
  reader.onload = () => {
    try {
      const parsed = parseImportedLawLabelJson(String(reader.result || ''), LAWLABEL_RULES, LAWLABEL_TEMPLATES);
      activePresetId = '';
      Object.assign(state, createBlankState(), parsed.state);
      populateFormFromState(state, recomputeAndRender);
      renderPresets();
      recomputeAndRender();
      setExportStatus('Restored Law Label state from JSON backup.');
    } catch (err) {
      setExportStatus(err?.message || 'Import failed. Current label preserved.', 'danger');
    }
  };
  reader.readAsText(file);
});

populateFillingDatalist();
renderPresets();
populateFormFromState(state, recomputeAndRender);
bindFormListeners(state, recomputeAndRender);
recomputeAndRender();
