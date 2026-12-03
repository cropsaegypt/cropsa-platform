import { PDFDocument } from 'pdf-lib';
import { Application, STATUS_ARABIC } from '../types';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function renderCoverPagePng(app: Application, stageLabel: string): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754; // A4 @ 150 DPI
  const ctx = canvas.getContext('2d')!;

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header bar
  ctx.fillStyle = '#064e3b';
  ctx.fillRect(0, 0, canvas.width, 190);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  ctx.font = 'bold 44px Cairo, Arial, sans-serif';
  ctx.fillText('منظومة كروبسا مصر للتمويل والتقسيط', canvas.width - 70, 85);
  ctx.font = '26px Cairo, Arial, sans-serif';
  ctx.fillStyle = '#a7f3d0';
  ctx.fillText(`ملف العميل الشامل والمستندات المجمعة | #${app.id}`, canvas.width - 70, 140);

  // Client Info Card
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.fillRect(60, 240, canvas.width - 120, 620);
  ctx.strokeRect(60, 240, canvas.width - 120, 620);

  const rows: Array<[string, string]> = [
    ['اسم العميل:', app.clientName || '—'],
    ['الرقم القومي:', app.clientNationalId || '—'],
    ['رقم الهاتف:', app.phoneNumber || app.clientPhone || '—'],
    ['المحافظة:', app.governorate || '—'],
    ['المرحلة الحالية:', stageLabel || STATUS_ARABIC[app.status] || app.status],
    ['الشركة / الجهة:', app.companyName || 'غير محددة'],
    ['المبلغ المطلوب:', `${Number(app.requestedAmount || 0).toLocaleString()} ج.م`],
    ['المبلغ المعتمد:', app.approvedAmount ? `${Number(app.approvedAmount).toLocaleString()} ج.م` : '—'],
    ['المندوب المسؤول:', app.salesmanName || '—'],
    ['تاريخ التقديم:', app.submittedAt ? new Date(app.submittedAt).toLocaleDateString('ar-EG') : '—'],
    ['عدد المستندات المرفقة:', `${app.documents?.length || 0} مستند`]
  ];

  let y = 305;
  rows.forEach(([label, val]) => {
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 26px Cairo, Arial, sans-serif';
    ctx.fillText(label, canvas.width - 100, y);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 28px Cairo, Arial, sans-serif';
    ctx.fillText(String(val), canvas.width - 420, y);

    y += 50;
  });

  if (app.rejectionReason) {
    ctx.fillStyle = '#fff1f2';
    ctx.strokeStyle = '#fda4af';
    ctx.fillRect(60, 890, canvas.width - 120, 130);
    ctx.strokeRect(60, 890, canvas.width - 120, 130);
    ctx.fillStyle = '#9f1239';
    ctx.font = 'bold 26px Cairo, Arial, sans-serif';
    ctx.fillText(`سبب الرفض: ${app.rejectionReason}`, canvas.width - 90, 965);
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '20px Cairo, Arial, sans-serif';
  ctx.fillText(`تم إنشاء هذا الملف المدمج بتاريخ: ${new Date().toLocaleString('ar-EG')}`, canvas.width - 70, canvas.height - 60);

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrlToUint8Array(dataUrl);
}

/**
 * Merges the client's Arabic summary cover page + all uploaded images & PDFs
 * into a single downloadable PDF file.
 */
export async function downloadMergedApplicationPdf(app: Application, stageLabel?: string): Promise<void> {
  const mergedPdf = await PDFDocument.create();

  // 1. Add cover summary page
  try {
    const coverBytes = await renderCoverPagePng(app, stageLabel || STATUS_ARABIC[app.status] || app.status);
    const coverImg = await mergedPdf.embedPng(coverBytes);
    const page = mergedPdf.addPage([595.28, 841.89]); // A4
    page.drawImage(coverImg, { x: 0, y: 0, width: 595.28, height: 841.89 });
  } catch (e) {
    console.warn('Cover page generation failed:', e);
  }

  // 2. Append all uploaded documents (Images & PDFs)
  const docs = app.documents || [];
  for (const doc of docs) {
    const srcUrl = doc.dataUrl || doc.fileUrl || (doc as any).url;
    if (!srcUrl) continue;
    try {
      const fType = (doc.fileType || '').toLowerCase();
      const fName = (doc.fileName || doc.title || '').toLowerCase();
      const isPdf = fType.includes('pdf') || srcUrl.startsWith('data:application/pdf') || fName.endsWith('.pdf');
      const isPng = fType.includes('png') || srcUrl.startsWith('data:image/png') || fName.endsWith('.png');
      const isJpg = fType.includes('jpeg') || fType.includes('jpg') || srcUrl.startsWith('data:image/jpeg') || srcUrl.startsWith('data:image/jpg') || fName.endsWith('.jpg') || fName.endsWith('.jpeg');

      let bytes: Uint8Array;
      if (srcUrl.startsWith('data:')) {
        bytes = dataUrlToUint8Array(srcUrl);
      } else {
        const resp = await fetch(srcUrl);
        if (!resp.ok) continue;
        bytes = new Uint8Array(await resp.arrayBuffer());
      }

      if (isPdf) {
        const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
        copiedPages.forEach(p => mergedPdf.addPage(p));
      } else if (isPng || isJpg) {
        const img = isPng ? await mergedPdf.embedPng(bytes) : await mergedPdf.embedJpg(bytes);
        const page = mergedPdf.addPage([595.28, 841.89]);
        const margin = 24;
        const maxW = 595.28 - margin * 2;
        const maxH = 841.89 - margin * 2;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        page.drawImage(img, {
          x: (595.28 - drawW) / 2,
          y: (841.89 - drawH) / 2,
          width: drawW,
          height: drawH
        });
      }
    } catch (err) {
      console.warn(`Skipping document ${doc.fileName} during PDF merge:`, err);
    }
  }

  const pdfBytes = await mergedPdf.save();
  const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (app.clientName || 'client').replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = `${safeName}_ملف_كامل.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
