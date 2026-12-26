// Deterministic Statutory Vector Layout Engine for US IABFLO Uniform Law Label + Canada TLAR Companion
// HARD LOCK: Mandatory bold-caps >= 12.6 pt (Helvetica-Bold capHeight >= 9.047 pt > 9.00 pt = 1/8 inch)
// ZERO SHRINK below 12.6 pt, ZERO CLIPPING, ZERO "..." TRUNCATION — overflows trigger DIE_OVERFLOW + auto-recommendation
import { HELVETICA_CAP_RATIO, MIN_BOLD_CAPS_FS, wrapText } from './text-metrics.mjs';

const INK = '#000000';

function layoutUsTagOnTemplate(norm, tpl, rulesDict) {
  const sewPt = Number((norm.sewAllowanceIn * 72).toFixed(2));
  const liveW = tpl.liveWidthPt;
  const liveH = tpl.liveHeightPt;
  const totalH = Number((sewPt + liveH).toFixed(2));
  const padX = liveW >= 200 ? 7.5 : 5.0;
  const innerW = liveW - padX * 2;
  const cx = liveW / 2;

  const capsFs = MIN_BOLD_CAPS_FS; // 12.6 pt exact floor -> 9.047 pt cap-height > 9.00 pt (1/8")
  const capsLead = 12.75; // capHeight 9.05 pt -> 3.70 pt clear inter-line gap, zero overlap
  const bodyFs = liveW >= 200 ? 7.5 : 6.8;
  const bodyLead = liveW >= 200 ? 8.8 : 7.8;
  const smallFs = liveW >= 200 ? 7.0 : 6.4;
  const smallLead = liveW >= 200 ? 8.1 : 7.4;

  const items = []; // { x, y, text, fs, bold, italic, align, mandatoryCaps, section }
  const rules = []; // horizontal divider lines inside live area: { x1, y, x2, width }

  let y = sewPt + 3.5;

  const pushLines = (text, fs, lead, bold, align = 'center', mandatoryCaps = false, section = 'body', italic = false) => {
    const lines = wrapText(text, innerW, fs, bold, italic);
    for (const line of lines) {
      y += fs * 0.78;
      items.push({
        x: align === 'center' ? cx : padX,
        y: Number(y.toFixed(2)),
        text: line,
        fs,
        bold,
        italic,
        align,
        mandatoryCaps,
        section
      });
      y += (lead - fs * 0.78);
    }
  };

  const pushRule = (width = 0.85, gapBefore = 2.0, gapAfter = 2.5) => {
    y += gapBefore;
    rules.push({ x1: 0, y: Number(y.toFixed(2)), x2: liveW, width });
    y += gapAfter;
  };

  // Section 1: Top Penalty Header (bold caps >= 1/8")
  pushLines(rulesDict.verbatimPhrases.penaltyHeader, capsFs, capsLead, true, 'center', true, 'penalty');
  pushRule(1.0, 2.0, 2.5);

  // Section 2: ALL NEW MATERIAL + consisting of + Filling Material lines
  pushLines(rulesDict.verbatimPhrases.allNewMaterial, capsFs, capsLead, true, 'center', true, 'all_new');
  pushLines(rulesDict.verbatimPhrases.consistingOf, bodyFs, bodyLead, false, 'center', false, 'consisting_of', true);
  y += 1.0;
  for (const fillLine of norm.fillingLines) {
    pushLines(fillLine, capsFs, capsLead, true, 'left', true, 'filling');
  }
  pushRule(0.85, 2.0, 2.5);

  // Section 3: Optional Animal-Origin Sterilization Block
  if (norm.sterilized) {
    pushLines(rulesDict.verbatimPhrases.contentsSterilized, capsFs, capsLead, true, 'center', true, 'sterilized');
    pushLines(`PERMIT NO. ${norm.sterilizationPermit}`, capsFs, capsLead, true, 'center', true, 'sterilization_permit');
    pushRule(0.85, 2.0, 2.5);
  }

  // Section 4: Single URN (bold caps >= 1/8")
  pushLines(`REG. NO. ${norm.urn}`, capsFs, capsLead, true, 'left', true, 'urn');
  pushRule(0.85, 2.0, 2.5);

  // Section 5: Manufacturer Certification
  pushLines(rulesDict.verbatimPhrases.certification, smallFs, smallLead, false, 'left', false, 'certification');
  pushRule(0.85, 2.0, 2.5);

  // Section 6: Entity Block
  pushLines(`${norm.entityRole}`, bodyFs, bodyLead, true, 'left', false, 'entity_role');
  pushLines(norm.companyName, bodyFs, bodyLead, true, 'left', false, 'entity_name');
  pushLines(norm.companyAddress, smallFs, smallLead, false, 'left', false, 'entity_addr');
  pushRule(1.0, 2.0, 2.5);

  // Section 7: OTHER INFORMATION / Bottom Block
  pushLines(rulesDict.verbatimPhrases.otherInfoHeader || 'OTHER INFORMATION', smallFs, smallLead, true, 'center', false, 'other_info_header');
  pushLines(`MADE IN ${norm.countryOfOrigin}`, bodyFs, bodyLead, true, 'left', false, 'origin');
  if (norm.dateOfDelivery) {
    pushLines('DATE OF DELIVERY ________________', smallFs, smallLead, false, 'left', false, 'delivery');
  }
  if (norm.rnNumber) {
    pushLines(`RN # ${norm.rnNumber}`, smallFs, smallLead, false, 'left', false, 'rn');
  }
  if (norm.finishedSizeText) {
    pushLines(`FINISHED SIZE: ${norm.finishedSizeText}`, bodyFs, bodyLead, true, 'left', false, 'finished_size');
  }
  if (norm.netWeightText) {
    pushLines(`NET WT. OF FILLING MATERIAL: ${norm.netWeightText}`, bodyFs, bodyLead, true, 'left', false, 'net_weight');
  }
  if (norm.includeTb117) {
    y += 1.5;
    pushLines(rulesDict.verbatimPhrases.caTb117_2013, smallFs, smallLead, true, 'left', false, 'tb117');
  }

  const usedLiveH = Number((y - sewPt + 3.0).toFixed(2));
  const overflow = usedLiveH > liveH;
  const mandatoryItems = items.filter((it) => it.mandatoryCaps);
  const minMandatoryCapsFs = mandatoryItems.length ? Math.min(...mandatoryItems.map((it) => it.fs)) : capsFs;
  const minMandatoryCapHeightPt = Number((minMandatoryCapsFs * HELVETICA_CAP_RATIO).toFixed(3));

  return {
    templateId: tpl.id,
    sewPt,
    liveBox: { x: 0, y: sewPt, w: liveW, h: liveH },
    widthPt: liveW,
    heightPt: totalH,
    usedLiveH,
    overflow,
    overflowPt: overflow ? Number((usedLiveH - liveH).toFixed(2)) : 0,
    minMandatoryCapsFs,
    minMandatoryCapHeightPt,
    inkColor: INK,
    items,
    rules
  };
}

function layoutCanadaCompanionTag(norm, tpl, templatesDict) {
  const caCfg = templatesDict.canadaCompanionTag;
  const sewPt = Number((norm.sewAllowanceIn * 72).toFixed(2));
  const liveW = caCfg.liveWidthPt;
  const liveH = Math.max(caCfg.liveHeightPt, tpl.liveHeightPt);
  const totalH = Number((sewPt + liveH).toFixed(2));
  const padX = 6.0;
  const innerW = liveW - padX * 2;
  const cx = liveW / 2;
  const items = [];
  const rules = [];
  let y = sewPt + 5.0;

  const pushLines = (text, fs, lead, bold, align = 'left') => {
    for (const line of wrapText(text, innerW, fs, bold, false)) {
      y += fs * 0.80;
      items.push({ x: align === 'center' ? cx : padX, y: Number(y.toFixed(2)), text: line, fs, bold, italic: false, align, mandatoryCaps: false, section: 'canada_tlar' });
      y += (lead - fs * 0.80);
    }
  };
  const pushRule = () => { y += 3.0; rules.push({ x1: 0, y: Number(y.toFixed(2)), x2: liveW, width: 0.85 }); y += 3.5; };

  pushLines('CANADA FEDERAL TEXTILE TAG', 8.0, 9.5, true, 'center');
  pushLines('TLAR (C.R.C., c. 1551) · EN / FR', 6.4, 7.6, false, 'center');
  pushRule();

  const cd = norm.canadaData;
  pushLines('EXTÉRIEUR / OUTER SHELL:', 7.2, 8.6, true, 'left');
  pushLines(`FR: ${cd.shellFr}`, 6.8, 8.2, false, 'left');
  pushLines(`EN: ${cd.shellEn}`, 6.8, 8.2, false, 'left');
  pushRule();

  pushLines('REMPLISSAGE / FILLING:', 7.2, 8.6, true, 'left');
  pushLines(`FR: ${cd.fillFr}`, 6.8, 8.2, false, 'left');
  pushLines(`EN: ${cd.fillEn}`, 6.8, 8.2, false, 'left');
  pushRule();

  if (cd.caNum) pushLines(`DEALER ID: ${cd.caNum}`, 7.5, 9.0, true, 'left');
  if (cd.caDealer) pushLines(cd.caDealer, 6.5, 7.8, false, 'left');
  pushLines(`FABRIQUÉ EN / MADE IN ${norm.countryOfOrigin}`, 6.8, 8.2, true, 'left');

  const usedLiveH = Number((y - sewPt + 4.0).toFixed(2));
  return {
    sewPt,
    liveBox: { x: 0, y: sewPt, w: liveW, h: liveH },
    widthPt: liveW,
    heightPt: totalH,
    usedLiveH,
    overflow: usedLiveH > liveH,
    inkColor: INK,
    items,
    rules
  };
}

function pickRecommendedTemplateId(templatesDict, currentTpl, fittingTemplateIds) {
  const sameWidthFit = templatesDict.templates.find(
    (t) => t.liveWidthPt === currentTpl.liveWidthPt && fittingTemplateIds.includes(t.id)
  );
  return sameWidthFit ? sameWidthFit.id : (fittingTemplateIds[0] || null);
}

export function buildLawLabelLayout(evalResult, rulesDict, templatesDict) {
  if (!evalResult || evalResult.status !== 'READY') {
    return { status: 'BLOCKED', usTag: null, caTag: null, fittingTemplateIds: [], recommendedTemplateId: null, overflowError: null };
  }
  const norm = evalResult.normalized;
  const hasCanada = Boolean(norm.enableCanadaTlar && norm.canadaData);
  const usTag = layoutUsTagOnTemplate(norm, norm.template, rulesDict);
  const fittingTemplateIds = templatesDict.templates
    .filter((t) => {
      if (layoutUsTagOnTemplate(norm, t, rulesDict).overflow) return false;
      if (hasCanada && layoutCanadaCompanionTag(norm, t, templatesDict).overflow) return false;
      return true;
    })
    .map((t) => t.id);

  const recommendedTemplateId = pickRecommendedTemplateId(templatesDict, norm.template, fittingTemplateIds);
  const recTpl = templatesDict.templates.find((t) => t.id === recommendedTemplateId);

  if (usTag.overflow) {
    return {
      status: 'BLOCKED',
      usTag,
      caTag: null,
      fittingTemplateIds,
      recommendedTemplateId,
      overflowError: {
        code: 'DIE_OVERFLOW',
        message: `Content needs ${usTag.usedLiveH} pt vertical space at mandatory 12.6 pt (>= 1/8" cap-height) bold caps, exceeding ${norm.template.shortLabel} (${norm.template.liveHeightPt} pt live area). Per 4 CCR § 1126(e)(1), law labels MUST enlarge rather than shrink type.${recTpl ? ` Recommended die: ${recTpl.name}.` : ' Shorten optional text or switch to 3" × 5".'}`,
        citation: '4 CCR § 1126(e)(1)-(2)'
      }
    };
  }

  let caTag = null;
  if (hasCanada) {
    caTag = layoutCanadaCompanionTag(norm, norm.template, templatesDict);
    if (caTag.overflow) {
      return {
        status: 'BLOCKED',
        usTag,
        caTag,
        fittingTemplateIds,
        recommendedTemplateId,
        overflowError: {
          code: 'CANADA_TAG_OVERFLOW',
          message: `Canada Federal TLAR companion tag content (${caTag.usedLiveH} pt) exceeds available tag height (${caTag.liveBox.h} pt).${recTpl ? ` Recommended die: ${recTpl.name}.` : ' Select a taller die size or shorten bilingual fiber text.'}`,
          citation: 'TLAR C.R.C., c. 1551'
        }
      };
    }
  }

  const gapPt = caTag ? templatesDict.canadaCompanionTag.gapPt : 0;
  const totalWidthPt = Number((usTag.widthPt + (caTag ? gapPt + caTag.widthPt : 0)).toFixed(2));
  const totalHeightPt = Math.max(usTag.heightPt, caTag ? caTag.heightPt : 0);

  return {
    status: 'READY',
    usTag,
    caTag,
    gapPt,
    totalWidthPt,
    totalHeightPt,
    fittingTemplateIds,
    recommendedTemplateId: norm.template.id,
    overflowError: null
  };
}
