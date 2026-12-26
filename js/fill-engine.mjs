// US IABFLO Filling Material Engine: 100% integer math, OAC Cotton, USA-2000 Down, Animal Origin, PA Act 30/2024
import { findNonWinAnsiChars, findNonAsciiEnglishChars } from './winansi.mjs';

export const MAX_FILLINGS = 6;

const OFFICIAL_COTTON_RE = /\b(STAPLE COTTON|COTTON BATTING|COTTON FELT|BLENDED COTTON FELT|COTTON LINTERS|COTTON BY-?PRODUCTS?|COTTON WASTE|COTTON MILL SWEEPINGS|COTTON FIBER PAD|COTTON PAD|COTTON FLOCK|COTTON SHODDY)\b/i;
const ANIMAL_ORIGIN_RE = /\b(DOWN|FEATHERS?|WATERFOWL|GOOSE|DUCK|WOOL|HAIR|HORSEHAIR|HOG HAIR|CATTLE HAIR|GOAT HAIR|CASHMERE|ALPACA|MOHAIR|SILK)\b/i;
const SECONDHAND_RE = /\b(SECONDHAND|SECOND-HAND|SECOND HAND|USED MATERIAL|USED FILLING|PREVIOUSLY USED)\b/i;
const RECYCLED_RE = /\b(RECYCLED|RECLAIMED|POST-CONSUMER|PRE-CONSUMER|REPROCESSED)\b/i;
const SUPERIOR_CLAIM_RE = /\b(PRIME|SUPER|NORTHERN)\b/i;
const CANADA_PROVINCIAL_RE = /\b(PERMIS\s*NO\.?|QUEBEC\s*PERMIT|ONTARIO\s*PERMIT|MANITOBA\s*PERMIT|TSSA\s*REG|QC-\d+|ON-\d+|MB-\d+)\b/i;

export function classifyUsa2000Plumage(downClusterPct) {
  const n = Number(downClusterPct);
  if (!Number.isFinite(n) || n < 0 || n > 100) return { valid: false, term: '' };
  if (n >= 75) return { valid: true, tier: 'down', term: `DOWN (MINIMUM ${Math.floor(n)}% DOWN)`, citation: 'USA-2000 / Utah R70-101-10(4)' };
  if (n >= 50) return { valid: true, tier: 'down_feathers', term: 'DOWN & WATERFOWL FEATHERS', citation: 'USA-2000 / Utah R70-101-10(4)' };
  if (n >= 5) return { valid: true, tier: 'feathers_down', term: 'WATERFOWL FEATHERS & DOWN', citation: 'USA-2000 / Utah R70-101-10(4)' };
  return { valid: true, tier: 'feathers', term: 'WATERFOWL FEATHERS', citation: 'USA-2000 / Utah R70-101-10(4)' };
}

function parseStrictPositiveInt(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return NaN;
  if (!/^\d+$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : NaN;
}

export function evaluateFillings(rawFillings, { articleType = 'stuffed_toy', omitToyPercentages = false, maxMaterialLen = 80 } = {}) {
  const errors = [];
  const warnings = [];
  const list = Array.isArray(rawFillings) ? rawFillings : [];
  const allowOmitPct = articleType === 'stuffed_toy' && Boolean(omitToyPercentages);

  if (list.length === 0) {
    errors.push({ code: 'FILL_EMPTY', message: 'At least one filling material is required (4 CCR § 1125).', citation: '4 CCR § 1125' });
    return { items: [], sortedLines: [], totalPct: 0, hasAnimalOrigin: false, hasPlumage: false, errors, warnings };
  }
  if (list.length > MAX_FILLINGS) {
    errors.push({ code: 'FILL_TOO_MANY', message: `Maximum ${MAX_FILLINGS} filling components supported (got ${list.length}).`, citation: '4 CCR § 1125' });
  }

  let totalPct = 0;
  let hasAnimalOrigin = false;
  let hasPlumage = false;
  let pureDownPctSum = 0;
  let plumagePctSum = 0;
  const parsed = [];

  list.forEach((row, idx) => {
    const num = idx + 1;
    const matRaw = String(row?.material ?? '').trim();
    const matUpper = matRaw.replace(/\s+/g, ' ').toUpperCase();
    if (!matUpper) {
      errors.push({ code: 'FILL_NAME_REQUIRED', message: `Filling #${num}: material description is required.`, citation: '4 CCR § 1125' });
      return;
    }
    if (matUpper.length > maxMaterialLen) {
      errors.push({ code: 'FILL_NAME_TOO_LONG', message: `Filling #${num}: exceeds ${maxMaterialLen} characters (got ${matUpper.length}).`, citation: 'FIELD_LIMITS' });
    }
    const badWin = findNonWinAnsiChars(matUpper);
    if (badWin.length) {
      errors.push({ code: 'NON_WINANSI', message: `Filling #${num} contains unsupported characters: ${badWin.join(' ')}`, citation: 'PDF Type1 WinAnsi' });
    }
    const nonAscii = findNonAsciiEnglishChars(matUpper);
    if (nonAscii.length) {
      errors.push({ code: 'US_FACE_ENGLISH_ONLY', message: `Filling #${num} contains non-English characters (${nonAscii.join(' ')}). US law label face must be English only (4 CCR § 1126(e)(3)).`, citation: '4 CCR § 1126(e)(3)' });
    }
    if (CANADA_PROVINCIAL_RE.test(matUpper)) {
      errors.push({ code: 'CANADA_PROVINCIAL_REPEALED', message: `Filling #${num}: repealed Canadian provincial permit text is prohibited (ON 2019 / MB 2020 / QC 2021).`, citation: 'Canada Repeal Ledger' });
    }
    if (SECONDHAND_RE.test(matUpper)) {
      errors.push({ code: 'SECONDHAND_NOT_SUPPORTED', message: `Filling #${num}: "${matUpper}" indicates secondhand/used material. LawLabel Local v1.0.1 outputs WHITE "ALL NEW MATERIAL" tags only (CA requires RED tags under 4 CCR § 1126(c)(2); UT requires double-sided YELLOW tags under R70-101-14(1)(b)).`, citation: '4 CCR § 1126(c)(2) / Utah R70-101-14' });
    }
    if (RECYCLED_RE.test(matUpper)) {
      errors.push({ code: 'RECYCLED_INTERSTATE_CONFLICT', message: `Filling #${num}: "${matUpper}" conflicts with the mandatory "ALL NEW MATERIAL" header. PA Act 30 of 2024 (35 P.S. § 5209.1, eff. Aug 27 2024) permits recycled toy fill in PA with separate recycled/mix wording, but OH and MA still mandate ALL NEW MATERIAL (and Utah R70-101-10(2) requires GRS/RCS/ISO 17065 proof for recycled down/feather).`, citation: 'PA Act 30/2024 (35 P.S. § 5209.1)' });
    }
    // Ohio OAC 4101:6-1-11(B): bare "COTTON" prohibited
    if (/\bCOTTON\b/i.test(matUpper) && !OFFICIAL_COTTON_RE.test(matUpper)) {
      errors.push({ code: 'OHIO_BARE_COTTON_BLOCKED', message: `Filling #${num}: bare "COTTON" is prohibited under OAC 4101:6-1-11(B). Specify an official generic term: STAPLE COTTON, COTTON BATTING, COTTON FELT, BLENDED COTTON FELT, or COTTON LINTERS.`, citation: 'OAC 4101:6-1-11(B)' });
    }
    if (SUPERIOR_CLAIM_RE.test(matUpper)) {
      warnings.push({ code: 'UTAH_SUPERIOR_CLAIM', message: `Filling #${num}: qualifying terms "PRIME", "SUPER", or "NORTHERN" require substantiated superior-quality proof under Utah R70-101-10(8).`, citation: 'Utah R70-101-10(8)' });
    }

    let pct = null;
    if (!allowOmitPct) {
      pct = parseStrictPositiveInt(row?.pct);
      if (!Number.isInteger(pct)) {
        errors.push({ code: 'FILL_PCT_INVALID', message: `Filling #${num} (${matUpper}): percentage must be a whole integer 1-100 by avoirdupois weight (4 CCR § 1125).`, citation: '4 CCR § 1125' });
      } else {
        totalPct += pct;
      }
    }

    const isAnimal = ANIMAL_ORIGIN_RE.test(matUpper);
    if (isAnimal) hasAnimalOrigin = true;

    const hasDownWord = /\bDOWN\b/.test(matUpper);
    const hasFeatherWord = /\bFEATHERS?\b/.test(matUpper);
    if (hasDownWord || hasFeatherWord) {
      hasPlumage = true;
      if (Number.isInteger(pct)) {
        plumagePctSum += pct;
        if (hasDownWord && !hasFeatherWord) pureDownPctSum += pct;
      }
      const minMatch = matUpper.match(/MINIMUM\s+(\d+)\s*%\s*DOWN/);
      if (minMatch) {
        const declaredMin = Number(minMatch[1]);
        if (declaredMin < 75) {
          errors.push({ code: 'USA2000_DOWN_MIN_BELOW_75', message: `Filling #${num}: USA-2000 requires at least 75% down cluster for "DOWN (MINIMUM XX% DOWN)" with zero negative tolerance (got ${declaredMin}%). Use DOWN & WATERFOWL FEATHERS (50-74%) or WATERFOWL FEATHERS & DOWN (5-49%).`, citation: 'USA-2000 / Utah R70-101-10(4)' });
        } else if (declaredMin > 100) {
          errors.push({ code: 'USA2000_MIN_INVALID', message: `Filling #${num}: declared MINIMUM ${declaredMin}% DOWN cannot exceed 100%.`, citation: 'USA-2000 / Utah R70-101-10(4)' });
        }
      }
    }

    parsed.push({ idx, material: matUpper, pct, isAnimal, hasDownWord, hasFeatherWord });
  });

  if (!allowOmitPct && parsed.length > 0 && errors.every((e) => e.code !== 'FILL_PCT_INVALID')) {
    if (totalPct !== 100) {
      errors.push({ code: 'FILL_PCT_SUM_NOT_100', message: `Filling percentages must sum to exactly 100% by avoirdupois weight (currently ${totalPct}%).`, citation: '4 CCR § 1125' });
    }
  }

  // USA-2000 plumage blend check: if plumage components exist and a line claims pure "DOWN" (without FEATHERS)
  // while down share of plumage is < 75%, hard-block per USA-2000
  if (hasPlumage && plumagePctSum > 0 && pureDownPctSum > 0) {
    const downShareOfPlumage = (pureDownPctSum / plumagePctSum) * 100;
    if (downShareOfPlumage < 75) {
      const rec = classifyUsa2000Plumage(downShareOfPlumage);
      errors.push({
        code: 'USA2000_DOWN_CLUSTER_BELOW_75',
        message: `USA-2000 plumage violation: Down accounts for ${Math.round(downShareOfPlumage)}% of plumage fill (< 75% floor, zero negative tolerance). Use "${rec.term}" instead of standalone DOWN.`,
        citation: 'USA-2000 / Utah R70-101-10(4)'
      });
    }
  }

  if (articleType === 'stuffed_toy' && parsed.length > 0) {
    const hasPellet = parsed.some((p) => /\b(PELLETS?|BEADS?|STIFFENER|WIRE|FOAM)\b/.test(p.material));
    if (!hasPellet) {
      warnings.push({ code: 'TOY_HIDDEN_FILL_REMINDER', message: 'Stuffed toy reminder (IABFLO 2018 Toy Guide): disclose any hidden polyethylene pellets, foam stiffeners, or beads if present inside the plush.', citation: 'IABFLO 2018 Toy Guide' });
    }
  }

  const sorted = [...parsed].sort((a, b) => {
    if (allowOmitPct) return a.idx - b.idx;
    return (b.pct ?? 0) - (a.pct ?? 0) || a.idx - b.idx;
  });

  const sortedLines = sorted.map((item) => (
    allowOmitPct ? item.material : `${item.pct}% ${item.material}`
  ));

  return { items: sorted, sortedLines, totalPct, hasAnimalOrigin, hasPlumage, allowOmitPct, errors, warnings };
}
