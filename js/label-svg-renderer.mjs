// Pure vector SVG renderer for US IABFLO Uniform Law Label + optional separate adjacent Canada TLAR tag
// Enforces pure white (#FFFFFF) stock, pure black (#000000) ink on law label face, and dashed top sew margin outside live area

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSingleTagGroup(tag, offsetX, tagTitle, isCanada = false) {
  const { sewPt, liveBox, widthPt, heightPt, items, rules } = tag;
  const parts = [];
  parts.push(`<g transform="translate(${offsetX.toFixed(2)}, 0)" data-tag="${isCanada ? 'canada-tlar' : 'us-law-label'}">`);

  // Outer physical cut stock (white)
  parts.push(`<rect x="0" y="0" width="${widthPt.toFixed(2)}" height="${heightPt.toFixed(2)}" fill="#FFFFFF" stroke="#000000" stroke-width="0.9"/>`);

  // Sew-in margin guide with visible dashed stitch line strictly above statutory live area
  const stitchY = sewPt - 3.5;
  parts.push(`<rect x="0.45" y="0.45" width="${(widthPt - 0.9).toFixed(2)}" height="${(sewPt - 0.9).toFixed(2)}" fill="#F8FAFC"/>`);
  parts.push(`<line x1="1" y1="${stitchY.toFixed(2)}" x2="${(widthPt - 1).toFixed(2)}" y2="${stitchY.toFixed(2)}" stroke="#334155" stroke-width="0.8" stroke-dasharray="3.5,2.5"/>`);
  parts.push(`<text x="${(widthPt / 2).toFixed(2)}" y="${(stitchY / 2 + 2.0).toFixed(2)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="6.0" fill="#475569">${escXml(tagTitle)}</text>`);

  // Statutory live area frame (#000000 pure black border)
  parts.push(`<rect x="${liveBox.x.toFixed(2)}" y="${liveBox.y.toFixed(2)}" width="${liveBox.w.toFixed(2)}" height="${liveBox.h.toFixed(2)}" fill="#FFFFFF" stroke="#000000" stroke-width="1.0"/>`);

  // Horizontal section rules
  for (const r of rules) {
    parts.push(`<line x1="${r.x1.toFixed(2)}" y1="${r.y.toFixed(2)}" x2="${r.x2.toFixed(2)}" y2="${r.y.toFixed(2)}" stroke="#000000" stroke-width="${r.width.toFixed(2)}"/>`);
  }

  // Text spans (#000000 pure black ink)
  for (const it of items) {
    const anchor = it.align === 'center' ? 'middle' : it.align === 'right' ? 'end' : 'start';
    const weight = it.bold ? ' font-weight="700"' : '';
    const style = it.italic ? ' font-style="italic"' : '';
    const capAttr = it.mandatoryCaps ? ' data-mandatory-caps="true"' : '';
    parts.push(
      `<text x="${it.x.toFixed(2)}" y="${it.y.toFixed(2)}" text-anchor="${anchor}" font-family="Helvetica, Arial, sans-serif" font-size="${it.fs.toFixed(2)}"${weight}${style} fill="#000000"${capAttr}>${escXml(it.text)}</text>`
    );
  }

  parts.push('</g>');
  return parts.join('\n');
}

export function renderLawLabelSvg(layoutRes) {
  if (!layoutRes || layoutRes.status !== 'READY' || !layoutRes.usTag) {
    return { svg: '', widthPt: 0, heightPt: 0 };
  }
  const pad = 8;
  const totalW = Number((layoutRes.totalWidthPt + pad * 2).toFixed(2));
  const totalH = Number((layoutRes.totalHeightPt + pad * 2).toFixed(2));
  const sewIn = (layoutRes.usTag.sewPt / 72).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  const usSewNote = `SEW MARGIN (${sewIn}" — ABOVE LIVE AREA)`;

  const groups = [renderSingleTagGroup(layoutRes.usTag, 0, usSewNote, false)];
  if (layoutRes.caTag) {
    const caX = layoutRes.usTag.widthPt + layoutRes.gapPt;
    groups.push(renderSingleTagGroup(layoutRes.caTag, caX, `SEPARATE CA TLAR (${sewIn}" SEW)`, true));
  }

  const widthIn = (totalW / 72).toFixed(3);
  const heightIn = (totalH / 72).toFixed(3);

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthIn}in" height="${heightIn}in" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="US IABFLO Uniform Law Label Vector Preview">`,
    `<rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#FFFFFF"/>`,
    `<g transform="translate(${pad}, ${pad})">`,
    ...groups,
    '</g>',
    '</svg>'
  ].join('\n');

  return { svg, widthPt: totalW, heightPt: totalH };
}
