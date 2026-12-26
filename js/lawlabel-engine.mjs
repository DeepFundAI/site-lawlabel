// US IABFLO Uniform Law Label + Canada Federal TLAR Companion Validation Engine
import { findNonWinAnsiChars, findNonAsciiEnglishChars } from './winansi.mjs';
import { evaluateFillings } from './fill-engine.mjs';

export const FIELD_LIMITS = {
  sku: 28,
  productLabel: 80,
  material: 80,
  urn: 28,
  sterilizationPermit: 28,
  companyName: 72,
  companyAddress: 110,
  countryOfOrigin: 48,
  rnNumber: 20,
  caOuterShell: 80,
  caFilling: 120,
  caNumber: 20,
  caDealer: 110
};

export const VALID_ENTITY_ROLES = ['MADE BY', 'MADE FOR', 'DISTRIBUTED BY', 'IMPORTED BY'];
export const VALID_URN_STATES = new Set(['CA', 'CT', 'DE', 'MI', 'MA', 'NY', 'NC', 'OH', 'OK', 'PA', 'RI', 'UT', 'VA', 'WV']);
export const VALID_SEW_ALLOWANCES = ['0.25', '0.375', '0.50'];

const SINGLE_URN_RE = /^(CA|CT|DE|MI|MA|NY|NC|OH|OK|PA|RI|UT|VA|WV)-[A-Z0-9]{2,14}(?:\([A-Z]{2,3}\))?$/;
const ANY_URN_TOKEN_RE = /\b[A-Z]{2}-[A-Z0-9]{2,14}(?:\([A-Z]{2,3}\))?/g;
const PERMIT_RE = /^[A-Z0-9-]{2,20}(?:\([A-Z]{2,3}\))?$/;
const CA_PROVINCIAL_RE = /\b(PERMIS\s*NO\.?|QUEBEC\s*PERMIT|ONTARIO\s*PERMIT|MANITOBA\s*PERMIT|TSSA|CQLR\s*c\.?\s*M-5|QC-\d+|ON-\d+|MB-\d+)\b/i;

export function createBlankState() {
  return {
    templateId: '2x375',
    sewAllowanceIn: '0.375',
    articleType: 'stuffed_toy',
    productLabel: '',
    omitToyPercentages: false,
    fillings: [{ material: 'POLYESTER FIBERS', pct: '100' }],
    sterilized: false,
    sterilizationPermit: '',
    urn: '',
    entityRole: 'MADE FOR',
    companyName: '',
    companyAddress: '',
    countryOfOrigin: '',
    dateOfDelivery: false,
    rnNumber: '',
    finishedSizeW: '',
    finishedSizeL: '',
    netWeightLb: '',
    netWeightOz: '',
    includeTb117: false,
    enableCanadaTlar: false,
    caOuterShellFr: '',
    caOuterShellEn: '',
    caFillingFr: '',
    caFillingEn: '',
    caNumber: '',
    caDealer: ''
  };
}

function parsePositiveNum(raw, allowZero = false) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return NaN;
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  if (allowZero ? n < 0 : n <= 0) return NaN;
  return n;
}

function checkTextField(errors, val, label, maxLen, { englishOnly = true, required = false, codePrefix = 'FIELD' } = {}) {
  const s = String(val ?? '').trim();
  if (required && !s) {
    errors.push({ code: `${codePrefix}_REQUIRED`, message: `${label} is required.`, citation: '4 CCR § 1126(d)' });
    return '';
  }
  if (s.length > maxLen) {
    errors.push({ code: `${codePrefix}_TOO_LONG`, message: `${label} exceeds ${maxLen} characters (got ${s.length}).`, citation: 'FIELD_LIMITS' });
  }
  const badWin = findNonWinAnsiChars(s);
  if (badWin.length) {
    errors.push({ code: 'NON_WINANSI', message: `${label} contains unsupported characters: ${badWin.join(' ')}`, citation: 'PDF Type1 WinAnsi' });
  }
  if (englishOnly) {
    const nonAscii = findNonAsciiEnglishChars(s);
    if (nonAscii.length) {
      errors.push({ code: 'US_FACE_ENGLISH_ONLY', message: `${label} contains non-English characters (${nonAscii.join(' ')}). US law label must be English only (4 CCR § 1126(e)(3)).`, citation: '4 CCR § 1126(e)(3)' });
    }
  }
  if (CA_PROVINCIAL_RE.test(s)) {
    errors.push({ code: 'CANADA_PROVINCIAL_REPEALED', message: `${label}: Ontario (2019), Manitoba (2020), and Quebec (2021 Bill 103) repealed provincial law-label permits. Do NOT print repealed provincial Permis No.`, citation: 'Canada Repeal Ledger' });
  }
  return s;
}

export function validateUrn(rawUrn) {
  const cleaned = String(rawUrn ?? '').trim().replace(/^REG\.?\s*NO\.?\s*/i, '').replace(/^URN\s*[:#]?\s*/i, '').toUpperCase();
  if (!cleaned) {
    return { ok: false, normalized: '', error: { code: 'URN_REQUIRED', message: 'Uniform Registry Number (URN) is required (4 CCR § 1126(d)(5)).', citation: '4 CCR § 1126(d)(5)' } };
  }
  if (cleaned.length > FIELD_LIMITS.urn) {
    return { ok: false, normalized: cleaned, error: { code: 'URN_TOO_LONG', message: `URN exceeds ${FIELD_LIMITS.urn} characters.`, citation: 'FIELD_LIMITS' } };
  }
  const matches = cleaned.match(ANY_URN_TOKEN_RE) || [];
  if (matches.length > 1 || /[,;/&]|\s+AND\s+/i.test(cleaned)) {
    return { ok: false, normalized: cleaned, error: { code: 'MULTIPLE_URN_BLOCKED', message: 'Only ONE Uniform Registry Number (URN) is permitted on a physical law label (4 CCR § 1126(d)(5); Utah R70-101-12(4)(d)(ii)). Remove additional URNs.', citation: 'Utah R70-101-12(4)(d)(ii)' } };
  }
  if (/^TX-/i.test(cleaned)) {
    return { ok: false, normalized: cleaned, error: { code: 'TEXAS_URN_REPEALED', message: 'Texas repealed URN registration effective September 1, 2015. Enter a current URN from one of the 14 active jurisdictions (CA, CT, DE, MI, MA, NY, NC, OH, OK, PA, RI, UT, VA, WV).', citation: 'IABFLO URN Scope' } };
  }
  if (/^(QC|ON|MB)-/i.test(cleaned) || CA_PROVINCIAL_RE.test(cleaned)) {
    return { ok: false, normalized: cleaned, error: { code: 'CANADA_PROVINCIAL_REPEALED', message: 'Canadian provincial permits (QC/ON/MB) were repealed in 2019-2021. Enter a US state URN on the US law label and use the optional Canada Federal TLAR companion tag for Canada.', citation: 'Canada Repeal Ledger' } };
  }
  if (!SINGLE_URN_RE.test(cleaned)) {
    return { ok: false, normalized: cleaned, error: { code: 'URN_INVALID_FORMAT', message: `Invalid URN "${cleaned}". Expected <STATE>-<NUMBER> from the 14 URN jurisdictions (CA, CT, DE, MI, MA, NY, NC, OH, OK, PA, RI, UT, VA, WV), e.g., PA-19482(CN) or CA-44812.`, citation: 'IABFLO URN Standard' } };
  }
  return { ok: true, normalized: cleaned, stateCode: cleaned.slice(0, 2), error: null };
}

export function evaluateLawLabel(state, rulesDict, templatesDict) {
  const errors = [];
  const warnings = [];
  const s = { ...createBlankState(), ...(state || {}) };
  const articleMeta = rulesDict.articleTypes[s.articleType];
  if (!articleMeta) {
    errors.push({ code: 'INVALID_ARTICLE_TYPE', message: `Unknown article type "${s.articleType}".`, citation: '4 CCR § 1126(f)' });
  }
  const tpl = templatesDict.templates.find((t) => t.id === s.templateId);
  if (!tpl) {
    errors.push({ code: 'INVALID_TEMPLATE', message: `Unknown die size "${s.templateId}".`, citation: '4 CCR § 1126(e)(1)' });
  }
  if (!VALID_SEW_ALLOWANCES.includes(String(s.sewAllowanceIn))) {
    errors.push({ code: 'INVALID_SEW_ALLOWANCE', message: 'Sew allowance must be 0.25", 0.375", or 0.50".', citation: '4 CCR § 1126(e)(1)' });
  }
  if (!VALID_ENTITY_ROLES.includes(s.entityRole)) {
    errors.push({ code: 'INVALID_ENTITY_ROLE', message: `Entity qualifier must be one of: ${VALID_ENTITY_ROLES.join(', ')}.`, citation: 'Utah R70-101-12(4)(g)' });
  }

  if (s.sku !== undefined && s.sku !== '') {
    checkTextField(errors, s.sku, 'Batch SKU', FIELD_LIMITS.sku, { englishOnly: false, required: false, codePrefix: 'CSV_SKU' });
  }
  checkTextField(errors, s.productLabel, 'Internal SKU / Product Name', FIELD_LIMITS.productLabel, { englishOnly: false, required: false, codePrefix: 'SKU' });
  const urnCheck = validateUrn(s.urn);
  if (!urnCheck.ok) errors.push(urnCheck.error);

  const companyName = checkTextField(errors, s.companyName, 'Company / Legal Entity Name', FIELD_LIMITS.companyName, { englishOnly: true, required: true, codePrefix: 'COMPANY' }).toUpperCase();
  const companyAddress = checkTextField(errors, s.companyAddress, 'Complete Street/City/State/ZIP Address', FIELD_LIMITS.companyAddress, { englishOnly: true, required: true, codePrefix: 'ADDRESS' }).toUpperCase();
  const origin = checkTextField(errors, s.countryOfOrigin, 'Country of Origin', FIELD_LIMITS.countryOfOrigin, { englishOnly: true, required: true, codePrefix: 'ORIGIN' }).toUpperCase().replace(/^MADE\s+IN\s+/i, '');
  const rnRaw = checkTextField(errors, s.rnNumber, 'Federal RN #', FIELD_LIMITS.rnNumber, { englishOnly: true, required: false, codePrefix: 'RN' }).toUpperCase().replace(/^RN\s*#?\s*/i, '');

  const fillEval = evaluateFillings(s.fillings, { articleType: s.articleType, omitToyPercentages: s.omitToyPercentages, maxMaterialLen: FIELD_LIMITS.material });
  errors.push(...fillEval.errors);
  warnings.push(...fillEval.warnings);

  const needSterilization = fillEval.hasAnimalOrigin || Boolean(s.sterilized);
  const permitClean = checkTextField(errors, s.sterilizationPermit, 'Sterilization Permit Number', FIELD_LIMITS.sterilizationPermit, { englishOnly: true, required: false, codePrefix: 'PERMIT' })
    .toUpperCase().replace(/^(PERMIT|PER\.?)\s*NO\.?\s*/i, '');
  if (fillEval.hasAnimalOrigin && !s.sterilized) {
    errors.push({ code: 'ANIMAL_STERILIZATION_REQUIRED', message: 'Animal-origin filling detected (Down/Feathers/Wool/Hair). Enable "CONTENTS STERILIZED" and enter a valid Sterilization Permit Number (Utah R70-101-12(4)(c),(e)).', citation: 'Utah R70-101-12(4)(c),(e)' });
  } else if (needSterilization && (!permitClean || !PERMIT_RE.test(permitClean))) {
    errors.push({ code: 'STERILIZATION_PERMIT_REQUIRED', message: 'Sterilization Permit Number (e.g., PA-9901) is required when CONTENTS STERILIZED is active.', citation: 'Utah R70-101-12(4)(e)' });
  }

  // Finished size & Net Weight validation
  const sizeW = parsePositiveNum(s.finishedSizeW, false);
  const sizeL = parsePositiveNum(s.finishedSizeL, false);
  const hasAnySize = String(s.finishedSizeW ?? '').trim() !== '' || String(s.finishedSizeL ?? '').trim() !== '';
  if (articleMeta?.requireSize && (sizeW === null || sizeL === null)) {
    errors.push({ code: 'FINISHED_SIZE_REQUIRED', message: `Finished Size (W" x L") is mandatory for ${articleMeta.label} under 4 CCR § 1126(d)(9).`, citation: '4 CCR § 1126(d)(9)' });
  } else if (hasAnySize && (!Number.isFinite(sizeW) || !Number.isFinite(sizeL) || sizeW === null || sizeL === null)) {
    errors.push({ code: 'FINISHED_SIZE_INVALID', message: 'Finished Size width and length must both be valid positive numbers in inches.', citation: '4 CCR § 1126(d)(9)' });
  }

  const wtLb = parsePositiveNum(s.netWeightLb, true);
  const wtOz = parsePositiveNum(s.netWeightOz, true);
  const hasLb = String(s.netWeightLb ?? '').trim() !== '';
  const hasOz = String(s.netWeightOz ?? '').trim() !== '';
  const hasAnyWt = hasLb || hasOz;
  if (articleMeta?.requireWeight && !hasAnyWt) {
    errors.push({ code: 'NET_WEIGHT_REQUIRED', message: `Net Weight of Filling Material (lb / oz) is mandatory for ${articleMeta.label} under 4 CCR § 1126(d)(10).`, citation: '4 CCR § 1126(d)(10)' });
  } else if (hasAnyWt) {
    const lbVal = wtLb === null ? 0 : wtLb;
    const ozVal = wtOz === null ? 0 : wtOz;
    if (!Number.isFinite(lbVal) || !Number.isFinite(ozVal) || ozVal >= 16 || (lbVal === 0 && ozVal === 0)) {
      errors.push({ code: 'NET_WEIGHT_INVALID', message: 'Net Filling Weight must have valid non-negative lb and oz (< 16 oz) with total weight > 0.', citation: '4 CCR § 1126(d)(10)' });
    } else if (hasLb && hasOz && !Number.isInteger(lbVal)) {
      errors.push({ code: 'NET_WEIGHT_FRACTIONAL_LB_WITH_OZ', message: `Decimal pounds (${s.netWeightLb} LB) cannot be combined with ounces (${s.netWeightOz} OZ). Enter whole integer pounds with ounces, or leave ounces blank.`, citation: '4 CCR § 1126(d)(10)' });
    }
  }

  // Optional Canada Federal TLAR Companion Tag (separate adjacent bilingual EN/FR tag)
  let canadaData = null;
  if (s.enableCanadaTlar) {
    const shellFr = checkTextField(errors, s.caOuterShellFr, 'Canada TLAR Outer Shell (FR)', FIELD_LIMITS.caOuterShell, { englishOnly: false, required: true, codePrefix: 'CA_SHELL_FR' }).toUpperCase();
    const shellEn = checkTextField(errors, s.caOuterShellEn, 'Canada TLAR Outer Shell (EN)', FIELD_LIMITS.caOuterShell, { englishOnly: false, required: true, codePrefix: 'CA_SHELL_EN' }).toUpperCase();
    const fillFr = checkTextField(errors, s.caFillingFr, 'Canada TLAR Filling (FR)', FIELD_LIMITS.caFilling, { englishOnly: false, required: true, codePrefix: 'CA_FILL_FR' }).toUpperCase();
    const fillEn = checkTextField(errors, s.caFillingEn, 'Canada TLAR Filling (EN)', FIELD_LIMITS.caFilling, { englishOnly: false, required: true, codePrefix: 'CA_FILL_EN' }).toUpperCase();
    const caNum = checkTextField(errors, s.caNumber, 'Canada Dealer CA #', FIELD_LIMITS.caNumber, { englishOnly: false, required: false, codePrefix: 'CA_NUM' }).toUpperCase();
    const caDealer = checkTextField(errors, s.caDealer, 'Canada Dealer Name & Address', FIELD_LIMITS.caDealer, { englishOnly: false, required: false, codePrefix: 'CA_DEALER' }).toUpperCase();
    if (!caNum && !caDealer) {
      errors.push({ code: 'CA_DEALER_ID_REQUIRED', message: 'Canada TLAR requires either a 5-digit CA Identification Number (e.g., CA 58214) or Canadian Dealer Name & Postal Address.', citation: 'TLAR C.R.C., c. 1551' });
    } else if (caNum && !/^CA\s*\d{5}$/.test(caNum)) {
      errors.push({ code: 'CA_NUMBER_INVALID', message: `Invalid Canada CA Identification Number "${caNum}". Expected format: CA 12345 (5 digits).`, citation: 'Competition Bureau TLAR' });
    }
    canadaData = { shellFr, shellEn, fillFr, fillEn, caNum: caNum ? caNum.replace(/^CA\s*/, 'CA ') : '', caDealer };
  }

  const finishedSizeText = (Number.isFinite(sizeW) && Number.isFinite(sizeL)) ? `${sizeW}" x ${sizeL}"` : '';
  const netWeightText = hasAnyWt && Number.isFinite(wtLb === null ? 0 : wtLb) && Number.isFinite(wtOz === null ? 0 : wtOz)
    ? (hasOz ? `${wtLb === null ? 0 : wtLb} LB ${wtOz === null ? 0 : wtOz} OZ` : `${wtLb === null ? 0 : wtLb} LB`)
    : '';

  return {
    status: errors.length === 0 ? 'READY' : 'BLOCKED',
    errors,
    warnings,
    normalized: {
      template: tpl,
      sewAllowanceIn: Number(s.sewAllowanceIn) || 0.375,
      articleType: s.articleType,
      articleMeta,
      productLabel: String(s.productLabel || '').trim(),
      fillingLines: fillEval.sortedLines,
      totalPct: fillEval.totalPct,
      hasAnimalOrigin: fillEval.hasAnimalOrigin,
      sterilized: Boolean(s.sterilized),
      sterilizationPermit: permitClean,
      urn: urnCheck.normalized,
      entityRole: s.entityRole,
      companyName,
      companyAddress,
      countryOfOrigin: origin,
      dateOfDelivery: Boolean(s.dateOfDelivery),
      rnNumber: rnRaw,
      finishedSizeText,
      netWeightText,
      includeTb117: Boolean(s.includeTb117),
      enableCanadaTlar: Boolean(s.enableCanadaTlar),
      canadaData
    }
  };
}
