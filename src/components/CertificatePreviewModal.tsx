import React from 'react';
import QRCode from 'qrcode';
import { Award, CheckCircle2, Download, Printer, X } from 'lucide-react';
import type { CertificateRecord } from '../types';
import { formatMinutes, formatThaiDate } from '../lib/formatters';
import { buildCertificateQrValue } from '../lib/qr';
import { QrCodeCanvas } from './QrCodeCanvas';

interface CertificatePreviewModalProps {
  certificate: CertificateRecord;
  eventTitle: string;
  eventDate?: string;
  organizerName?: string;
  onClose: () => void;
}

export const CertificatePreviewModal: React.FC<CertificatePreviewModalProps> = ({
  certificate,
  eventTitle,
  eventDate,
  organizerName,
  onClose,
}) => {
  const certQrValue = buildCertificateQrValue(certificate.certificateCode);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPng = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1130;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer & inner academic borders
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 10;
    ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 72, canvas.width - 144, canvas.height - 144);

    // Subtle top accent line
    ctx.fillStyle = '#00B5E2';
    ctx.fillRect(680, 130, 240, 4);

    ctx.textAlign = 'center';

    // Header
    ctx.fillStyle = '#2E3192';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      'UNIVERSITY EVENT & WORKSHOP MANAGEMENT SYSTEM',
      canvas.width / 2,
      180
    );

    ctx.fillStyle = '#1F2937';
    ctx.font = '700 56px "IBM Plex Sans Thai", "Plus Jakarta Sans", sans-serif';
    ctx.fillText('ใบประกาศนียบัตร', canvas.width / 2, 275);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Certificate of Participation', canvas.width / 2, 322);

    ctx.fillStyle = '#475569';
    ctx.font = '400 26px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText('ขอมอบใบประกาศนียบัตรฉบับนี้เพื่อแสดงว่า', canvas.width / 2, 420);

    // Recipient Name
    ctx.fillStyle = '#1F2937';
    ctx.font = '700 54px "IBM Plex Sans Thai", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(certificate.recipientName, canvas.width / 2, 505);

    ctx.fillStyle = '#475569';
    ctx.font = '400 26px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(
      'ได้เข้าร่วมกิจกรรมและผ่านเกณฑ์การบันทึกเวลาเข้าร่วมจริงครบถ้วน ในหัวข้อ',
      canvas.width / 2,
      595
    );

    // Event Title (wrap if long)
    ctx.fillStyle = '#25277A';
    ctx.font = '700 34px "IBM Plex Sans Thai", sans-serif';
    const maxLineW = 1200;
    if (ctx.measureText(eventTitle).width > maxLineW) {
      const mid = Math.floor(eventTitle.length / 2);
      const splitIdx = eventTitle.indexOf(' ', mid - 10);
      const idx = splitIdx > 0 ? splitIdx : mid;
      ctx.fillText(eventTitle.slice(0, idx), canvas.width / 2, 665);
      ctx.fillText(eventTitle.slice(idx).trim(), canvas.width / 2, 715);
    } else {
      ctx.fillText(eventTitle, canvas.width / 2, 675);
    }

    // Metrics line
    ctx.fillStyle = '#475569';
    ctx.font = '500 22px "IBM Plex Sans Thai", sans-serif';
    const metaParts = [
      `เวลาเข้าร่วมจริง: ${formatMinutes(certificate.attendedMinutes)}`,
      `อัตราการเข้าร่วม: ${certificate.attendancePercent}%`,
    ];
    if (eventDate) {
      metaParts.push(`จัดเมื่อวันที่ ${formatThaiDate(eventDate)}`);
    }
    ctx.fillText(metaParts.join('   ·   '), canvas.width / 2, 795);

    // Divider
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(140, 865);
    ctx.lineTo(canvas.width - 140, 865);
    ctx.stroke();

    // Footer left
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = '400 20px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText('ผู้รับผิดชอบกิจกรรม', 150, 925);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 24px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(
      organizerName || 'คณะกรรมการจัดกิจกรรมมหาวิทยาลัย',
      150,
      965
    );

    ctx.fillStyle = '#64748B';
    ctx.font = '400 20px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(
      `ออกให้ ณ วันที่ ${formatThaiDate(certificate.issuedAt)}`,
      150,
      1002
    );

    // Footer right (Verification text + QR Code)
    const qrSize = 136;
    const qrX = canvas.width - 140 - qrSize;
    const qrY = 900;

    ctx.textAlign = 'right';
    ctx.fillStyle = '#15803D';
    ctx.font = '600 22px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(
      'ยืนยันความถูกต้องผ่านระบบฐานข้อมูลกลาง',
      qrX - 24,
      940
    );

    ctx.fillStyle = '#334155';
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.fillText(certificate.certificateCode, qrX - 24, 985);

    ctx.fillStyle = '#64748B';
    ctx.font = '400 18px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText('สแกน QR เพื่อตรวจสอบใบรับรอง', qrX - 24, 1020);

    try {
      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, certQrValue, {
        width: qrSize,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
    } catch (err) {
      console.error('Certificate PNG QR draw error:', err);
    }

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${certificate.certificateCode}.png`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#FFFFFF] dark:bg-[#25277A] backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-3xl overflow-hidden my-8 shadow-2xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] bg-gradient-to-r from-[#00B5E2]/15 to-[#2E3192]/10 dark:from-[#00B5E2]/20 dark:to-[#2E3192]/40">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
            <Award className="w-4 h-4 text-[#00B5E2]" />
            <span>ใบประกาศนียบัตรอิเล็กทรอนิกส์ (E-Certificate)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/40 dark:border-[#00B5E2]/45 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#00B5E2]" />
              ดาวน์โหลด (.PNG)
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#00B5E2]" />
              พิมพ์ / บันทึก PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="p-1.5 text-[#1F2937]/70 dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl hover:bg-[#00B5E2]/15 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 sm:p-12 bg-[#FFFFFF] text-[#1F2937] print-only-area">
          <div className="border-2 border-[#25277A] p-8 sm:p-10 text-center relative">
            <div className="border border-[#00B5E2]/50 p-6 sm:p-10">
              <p className="text-xs font-medium tracking-widest text-[#2E3192] uppercase">
                University Event &amp; Workshop Management System
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1F2937] mt-3">
                ใบประกาศนียบัตร
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Certificate of Participation
              </p>

              <p className="text-sm text-[#1F2937]/80 mt-8">
                ขอมอบใบประกาศนียบัตรฉบับนี้เพื่อแสดงว่า
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#1F2937] mt-2">
                {certificate.recipientName}
              </p>

              <p className="text-sm text-[#1F2937]/80 mt-6 max-w-xl mx-auto leading-relaxed">
                ได้เข้าร่วมกิจกรรมและผ่านเกณฑ์การบันทึกเวลาเข้าร่วมจริงครบถ้วน
                ในหัวข้อ
              </p>
              <p className="text-lg font-semibold text-[#2E3192] mt-2 max-w-xl mx-auto">
                {eventTitle}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-600 tabular-nums">
                <span>
                  เวลาเข้าร่วมจริง: {formatMinutes(certificate.attendedMinutes)}
                </span>
                <span aria-hidden="true">·</span>
                <span>อัตราการเข้าร่วม: {certificate.attendancePercent}%</span>
                {eventDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>จัดเมื่อวันที่ {formatThaiDate(eventDate)}</span>
                  </>
                )}
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6 text-left">
                <div>
                  <p className="text-xs text-slate-500">ผู้รับผิดชอบกิจกรรม</p>
                  <p className="text-sm font-semibold text-slate-800 mt-1">
                    {organizerName || 'คณะกรรมการจัดกิจกรรมมหาวิทยาลัย'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ออกให้ ณ วันที่ {formatThaiDate(certificate.issuedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-left sm:text-right">
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ยืนยันความถูกต้องผ่านระบบ</span>
                    </div>
                    <p className="font-mono text-xs text-slate-700 mt-1 tabular-nums">
                      {certificate.certificateCode}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      สแกน QR เพื่อตรวจสอบใบรับรอง
                    </p>
                  </div>
                  <QrCodeCanvas value={certQrValue} size={84} compact />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
