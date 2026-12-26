// Interactive IABFLO & Canada TLAR Guide controller (/iabflo-law-label-guide/)
import { LAWLABEL_RULES } from './data-bundle.mjs';
import { validateUrn } from './lawlabel-engine.mjs';
import { classifyUsa2000Plumage } from './fill-engine.mjs';

const el = (id) => document.getElementById(id);

function renderUrnStatesTable() {
  const tbody = el('urnStatesTbody');
  if (!tbody) return;
  tbody.textContent = '';
  for (const j of LAWLABEL_RULES.urnJurisdictions) {
    const tr = document.createElement('tr');
    const c1 = document.createElement('td');
    c1.textContent = `${j.code} — ${j.name}`;
    const c2 = document.createElement('td');
    c2.textContent = j.agency;
    const c3 = document.createElement('td');
    c3.textContent = j.toys ? 'YES (Stuffed Toys)' : 'Bedding / Furniture';
    const c4 = document.createElement('td');
    c4.textContent = j.clothing ? 'YES (Filled Clothing)' : '—';
    tr.append(c1, c2, c3, c4);
    tbody.appendChild(tr);
  }
}

function renderRepealedTable() {
  const tbody = el('repealedTbody');
  if (!tbody) return;
  tbody.textContent = '';
  for (const r of LAWLABEL_RULES.repealedJurisdictions) {
    const tr = document.createElement('tr');
    const c1 = document.createElement('td');
    c1.textContent = `${r.code} — ${r.region}`;
    const c2 = document.createElement('td');
    c2.textContent = r.repealedDate;
    const c3 = document.createElement('td');
    c3.textContent = r.note;
    tr.append(c1, c2, c3);
    tbody.appendChild(tr);
  }
}

function renderCottonList() {
  const ul = el('cottonTermsList');
  if (!ul) return;
  ul.textContent = '';
  for (const term of LAWLABEL_RULES.officialCottonTerms) {
    const li = document.createElement('li');
    li.textContent = term;
    ul.appendChild(li);
  }
}

function runUrnTester() {
  const input = el('urnTestInput');
  const out = el('urnTestOutput');
  if (!input || !out) return;
  const res = validateUrn(input.value);
  out.classList.remove('warn-banner', 'danger-banner');
  if (res.ok) {
    out.textContent = `VALID SINGLE URN (${res.stateCode}): REG. NO. ${res.normalized} — Accepted across reciprocal IABFLO states.`;
  } else {
    out.classList.add('danger-banner');
    out.textContent = `BLOCKED [${res.error.code}]: ${res.error.message}`;
  }
}

function runDownTester() {
  const input = el('downPctInput');
  const out = el('downTestOutput');
  if (!input || !out) return;
  const val = input.validity?.badInput ? NaN : Number(input.value);
  const res = classifyUsa2000Plumage(val);
  out.classList.remove('warn-banner', 'danger-banner');
  if (!res.valid) {
    out.classList.add('danger-banner');
    out.textContent = 'Enter a down cluster percentage between 0 and 100.';
  } else {
    out.textContent = `USA-2000 Mandatory Term (${val}% cluster): ${res.term} — ${res.citation} (0% negative tolerance).`;
  }
}

renderUrnStatesTable();
renderRepealedTable();
renderCottonList();
el('urnTestInput')?.addEventListener('input', runUrnTester);
el('downPctInput')?.addEventListener('input', runDownTester);
runUrnTester();
runDownTester();
