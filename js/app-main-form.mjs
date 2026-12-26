// Form synchronization & listeners for LawLabel Local Workbench (/)
// Zero maxlength, zero .slice(), strict validity.badInput -> '__BAD_INPUT__' -> BLOCKED
import { MAX_FILLINGS } from './fill-engine.mjs';

const el = (id) => document.getElementById(id);

const TEXT_FIELDS = [
  ['fProductLabel', 'productLabel'],
  ['fUrn', 'urn'],
  ['fSterilizationPermit', 'sterilizationPermit'],
  ['fCompanyName', 'companyName'],
  ['fCompanyAddress', 'companyAddress'],
  ['fCountryOfOrigin', 'countryOfOrigin'],
  ['fRnNumber', 'rnNumber'],
  ['fCaOuterShellFr', 'caOuterShellFr'],
  ['fCaOuterShellEn', 'caOuterShellEn'],
  ['fCaFillingFr', 'caFillingFr'],
  ['fCaFillingEn', 'caFillingEn'],
  ['fCaNumber', 'caNumber'],
  ['fCaDealer', 'caDealer']
];

const NUM_FIELDS = [
  ['fFinishedSizeW', 'finishedSizeW'],
  ['fFinishedSizeL', 'finishedSizeL'],
  ['fNetWeightLb', 'netWeightLb'],
  ['fNetWeightOz', 'netWeightOz']
];

const SELECT_FIELDS = [
  ['fArticleType', 'articleType'],
  ['fSewAllowance', 'sewAllowanceIn'],
  ['fEntityRole', 'entityRole']
];

const CHECK_FIELDS = [
  ['fOmitToyPct', 'omitToyPercentages'],
  ['fSterilized', 'sterilized'],
  ['fDateOfDelivery', 'dateOfDelivery'],
  ['fIncludeTb117', 'includeTb117'],
  ['fEnableCanadaTlar', 'enableCanadaTlar']
];

export function renderFillingRows(state, onChange) {
  const host = el('fillingEditor');
  if (!host) return;
  host.textContent = '';
  const disablePct = state.articleType === 'stuffed_toy' && state.omitToyPercentages;

  state.fillings.forEach((row, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'fill-row';

    const matInput = document.createElement('input');
    matInput.type = 'text';
    matInput.setAttribute('list', 'officialFillingList');
    matInput.placeholder = 'Official generic term (e.g. POLYESTER FIBERS)';
    matInput.value = row.material || '';
    matInput.dataset.fillIdx = String(idx);
    matInput.addEventListener('input', () => {
      row.material = matInput.value;
      onChange();
    });

    const pctInput = document.createElement('input');
    pctInput.type = 'number';
    pctInput.step = '1';
    pctInput.placeholder = '% wt';
    pctInput.disabled = disablePct;
    pctInput.value = row.pct === '__BAD_INPUT__' ? '' : (row.pct ?? '');
    pctInput.addEventListener('input', () => {
      row.pct = pctInput.validity?.badInput ? '__BAD_INPUT__' : pctInput.value;
      onChange();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm';
    delBtn.textContent = 'Remove';
    delBtn.disabled = state.fillings.length <= 1;
    delBtn.addEventListener('click', () => {
      if (state.fillings.length > 1) {
        state.fillings.splice(idx, 1);
        renderFillingRows(state, onChange);
        onChange();
      }
    });

    wrap.append(matInput, pctInput, delBtn);
    host.appendChild(wrap);
  });

  const addBtn = el('btnAddFilling');
  if (addBtn) addBtn.disabled = state.fillings.length >= MAX_FILLINGS;
}

export function syncConditionalPanels(state) {
  const omitWrap = el('omitToyPctWrap');
  if (omitWrap) omitWrap.classList.toggle('hidden', state.articleType !== 'stuffed_toy');
  const permitWrap = el('sterilizationPermitWrap');
  if (permitWrap) permitWrap.classList.toggle('hidden', !state.sterilized);
  const caBox = el('canadaTlarPanel');
  if (caBox) caBox.classList.toggle('hidden', !state.enableCanadaTlar);
}

export function populateFormFromState(state, onChange) {
  for (const [id, key] of TEXT_FIELDS) {
    if (el(id)) el(id).value = state[key] ?? '';
  }
  for (const [id, key] of NUM_FIELDS) {
    if (el(id)) el(id).value = state[key] === '__BAD_INPUT__' ? '' : (state[key] ?? '');
  }
  for (const [id, key] of SELECT_FIELDS) {
    if (el(id)) el(id).value = String(state[key] ?? '');
  }
  for (const [id, key] of CHECK_FIELDS) {
    if (el(id)) el(id).checked = Boolean(state[key]);
  }
  syncConditionalPanels(state);
  renderFillingRows(state, onChange);
}

export function bindFormListeners(state, onChange) {
  for (const [id, key] of TEXT_FIELDS) {
    el(id)?.addEventListener('input', (e) => {
      state[key] = e.target.value;
      onChange();
    });
  }
  for (const [id, key] of NUM_FIELDS) {
    el(id)?.addEventListener('input', (e) => {
      state[key] = e.target.validity?.badInput ? '__BAD_INPUT__' : e.target.value;
      onChange();
    });
  }
  for (const [id, key] of SELECT_FIELDS) {
    el(id)?.addEventListener('change', (e) => {
      state[key] = e.target.value;
      if (key === 'articleType' && state.articleType !== 'stuffed_toy') {
        state.omitToyPercentages = false;
        if (el('fOmitToyPct')) el('fOmitToyPct').checked = false;
      }
      syncConditionalPanels(state);
      renderFillingRows(state, onChange);
      onChange();
    });
  }
  for (const [id, key] of CHECK_FIELDS) {
    el(id)?.addEventListener('change', (e) => {
      state[key] = Boolean(e.target.checked);
      syncConditionalPanels(state);
      if (key === 'omitToyPercentages') renderFillingRows(state, onChange);
      onChange();
    });
  }
  el('btnAddFilling')?.addEventListener('click', () => {
    if (state.fillings.length < MAX_FILLINGS) {
      state.fillings.push({ material: '', pct: '' });
      renderFillingRows(state, onChange);
      onChange();
    }
  });
}
