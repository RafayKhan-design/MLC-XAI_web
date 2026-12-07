import { XAI_METHODS, formatClassName } from '../data/platformData';

/**
 * One-page A4 PDF report, built entirely in the browser from data the app already holds
 * (the classification result and the streamed heatmaps). jsPDF is loaded on demand so it
 * does not weigh down the main bundle.
 */

const SKY = [14, 165, 233];
const NAVY = [11, 29, 51];
const INK = [30, 41, 59];
const MUTED = [100, 116, 139];
const TRACK = [226, 232, 240];

// jsPDF's built-in fonts only cover Latin-1: map the common typographic characters and
// drop anything else rather than printing garbage.
function pdfText(value) {
  return String(value ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/×/g, 'x')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E -ÿ]/g, '')
    .trim();
}

function titleCase(s) {
  return pdfText(formatClassName(s)).replace(/\b\w/g, (c) => c.toUpperCase());
}

async function toDataUrl(src) {
  if (!src) return '';
  if (src.startsWith('data:')) return src;
  const blob = await (await fetch(src)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the image for the PDF report.'));
    img.src = src;
  });
}

/** Re-encodes the uploaded scene as a bounded-size JPEG so the PDF stays small. */
async function shrinkToJpeg(dataUrl, maxSide = 900) {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.88), w, h };
}

function fitInside(w, h, boxW, boxH) {
  const s = Math.min(boxW / w, boxH / h);
  return { w: w * s, h: h * s };
}

function clampLines(doc, text, width, maxLines) {
  const lines = doc.splitTextToSize(pdfText(text), width);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s.,;:]*$/, '').slice(0, -3)}...`;
  return kept;
}

export async function buildPdfReport({
  filename = 'image',
  result,
  previewSrc,
  xaiMaps = {},
  xaiSummary = null,
  roleLabel = '',
}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const PW = 210;
  const PH = 297;
  const M = 14;
  const CW = PW - M * 2;

  // ---- header band -------------------------------------------------------------
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, PW, 24, 'F');
  doc.setFillColor(...SKY);
  doc.rect(0, 24, PW, 0.8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('MLC-XAI', M, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(186, 230, 253);
  const when = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  doc.text(
    pdfText(`Classification & explainability report  |  ${when}${roleLabel ? `  |  ${roleLabel}` : ''}`),
    M,
    18.5
  );

  // ---- original image + headline result ---------------------------------------
  const topY = 31;
  const imgBox = 52;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(M, topY, imgBox, imgBox, 1.5, 1.5, 'F');
  try {
    const dataUrl = await toDataUrl(previewSrc);
    if (dataUrl) {
      const shrunk = await shrinkToJpeg(dataUrl);
      const fit = fitInside(shrunk.w, shrunk.h, imgBox, imgBox);
      doc.addImage(
        shrunk.dataUrl,
        'JPEG',
        M + (imgBox - fit.w) / 2,
        topY + (imgBox - fit.h) / 2,
        fit.w,
        fit.h
      );
    }
  } catch {
    doc.setTextColor(148, 163, 184);
    doc.setFontSize(8);
    doc.text('Original image unavailable', M + imgBox / 2, topY + imgBox / 2, { align: 'center' });
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text(clampLines(doc, `File: ${filename}`, imgBox, 1), M, topY + imgBox + 4);

  const rx = M + imgBox + 8;
  const rw = CW - imgBox - 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SKY);
  doc.text('PREDICTED CLASS', rx, topY + 3);
  doc.setFontSize(19);
  doc.setTextColor(...INK);
  doc.text(clampLines(doc, titleCase(result.class_name), rw - 34, 1), rx, topY + 12);

  const conf = Number(result.confidence) || 0;
  doc.setFontSize(19);
  doc.setTextColor(...SKY);
  doc.text(`${conf.toFixed(1)}%`, rx + rw, topY + 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text('confidence', rx + rw, topY + 16, { align: 'right' });

  // top-5 bars
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text('TOP-5 PROBABILITIES', rx, topY + 24);
  const top5 = Array.isArray(result.top5) ? result.top5.slice(0, 5) : [];
  top5.forEach((item, i) => {
    const y = topY + 30 + i * 4.9;
    const pct = Math.max(0, Math.min(100, Number(item.confidence) || 0));
    doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...(i === 0 ? INK : MUTED));
    doc.text(clampLines(doc, titleCase(item.class_name), 46, 1), rx, y);
    const barX = rx + 48;
    const barW = rw - 48 - 14;
    doc.setFillColor(...TRACK);
    doc.roundedRect(barX, y - 2.5, barW, 2.6, 1.3, 1.3, 'F');
    if (pct > 0) {
      doc.setFillColor(...(i === 0 ? SKY : [148, 163, 184]));
      doc.roundedRect(barX, y - 2.5, Math.max(1.4, (barW * pct) / 100), 2.6, 1.3, 1.3, 'F');
    }
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.text(`${pct.toFixed(1)}%`, rx + rw, y, { align: 'right' });
  });

  // ---- summary -------------------------------------------------------------------
  let y = topY + imgBox + 11;
  const mapsAvailable = XAI_METHODS.filter((m) => xaiMaps[m.key]);
  if (xaiSummary?.summary) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SKY);
    doc.text('EXPLAINABILITY SUMMARY', M, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...INK);
    const lines = clampLines(doc, xaiSummary.summary, CW, 3);
    doc.text(lines, M, y + 4.2, { lineHeightFactor: 1.25 });
    y += 4.2 + lines.length * 3.5 + 3;
  }

  // ---- 3 x 3 heatmap grid -------------------------------------------------------
  if (mapsAvailable.length > 0) {
    const footerY = PH - 8;
    const gridTop = y + 1;
    const available = footerY - 4 - gridTop;
    const rowH = available / 3;
    const img = Math.max(30, Math.min(52, rowH - 22));
    const pitch = (CW - 0) / 3;
    const textW = pitch - 4;

    XAI_METHODS.forEach((m, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = M + col * pitch;
      const cy = gridTop + row * rowH;
      const entry = xaiMaps[m.key];

      doc.setFillColor(241, 245, 249);
      doc.roundedRect(x, cy, img, img, 1, 1, 'F');
      if (entry?.image) {
        try {
          doc.addImage(`data:image/png;base64,${entry.image}`, 'PNG', x, cy, img, img);
        } catch {
          // skip an image jsPDF cannot decode
        }
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...MUTED);
        doc.text('not available', x + img / 2, cy + img / 2, { align: 'center' });
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...INK);
      doc.text(pdfText(m.label), x, cy + img + 4.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(...MUTED);
      const text = entry?.finalText || entry?.explanation?.interpretation || m.description;
      const maxLines = Math.max(2, Math.min(3, Math.floor((rowH - img - 9) / 2.7)));
      doc.text(clampLines(doc, text, textW, maxLines), x, cy + img + 7.6, {
        lineHeightFactor: 1.2,
      });
    });
  } else {
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(M, y + 2, CW, 18, 2, 2, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK);
    doc.text(
      clampLines(
        doc,
        'Explainability heatmaps are generated for Researcher accounts. This report contains the predicted class, confidence and top-5 probabilities for the uploaded image.',
        CW - 10,
        2
      ),
      M + 5,
      y + 9
    );
  }

  // ---- footer ----------------------------------------------------------------------
  doc.setDrawColor(...TRACK);
  doc.setLineWidth(0.3);
  doc.line(M, PH - 11, PW - M, PH - 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...MUTED);
  doc.text(
    'Predictions come from the deployed MLRSNet model (46 land-cover classes). Heatmaps explain what the model attended to; they are not ground truth.',
    M,
    PH - 7
  );

  return doc;
}

export async function downloadPdfReport(args) {
  const doc = await buildPdfReport(args);
  const safe = String(args.result?.class_name || 'report').replace(/[^a-z0-9_-]+/gi, '-');
  doc.save(`xai-land-recognition-${safe}.pdf`);
}
