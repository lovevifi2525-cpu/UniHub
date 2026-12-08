import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  Clock,
  MapPin,
  QrCode,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  CertificateRecord,
  RegistrationRecord,
  WaitingListRecord,
} from '../types';
import {
  REG_STATUS_LABELS,
  formatMinutes,
  formatThaiDateTime,
  formatThaiTimeRange,
} from '../lib/formatters';
import { QrCodeCanvas } from './QrCodeCanvas';
import { UniversitySignInActions } from './UniversitySignInActions';
import { CertificatePreviewModal } from './CertificatePreviewModal';

interface MyRegistrationsViewProps {
  onBrowseEvents: () => void;
}

export const MyRegistrationsView: React.FC<MyRegistrationsViewProps> = ({
  onBrowseEvents,
}) => {
  const { apiFetch, firebaseUser } = useAuth();
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [waitlists, setWaitlists] = useState<WaitingListRecord[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrModalReg, setQrModalReg] = useState<RegistrationRecord | null>(null);
  const [certModal, setCertModal] = useState<CertificateRecord | null>(null);

  const loadMyData = useCallback(async () => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{
        registrations: RegistrationRecord[];
        waitlists: WaitingListRecord[];
        certificates: CertificateRecord[];
      }>('/api/my/registrations');
      setRegistrations(data.registrations || []);
      setWaitlists(data.waitlists || []);
      setCertificates(data.certificates || []);
    } catch (err) {
      console.error('Load my registrations failed:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, firebaseUser]);

  useEffect(() => {
    loadMyData();
  }, [loadMyData]);

  const handleCancel = async (regId: number) => {
    await apiFetch(`/api/registrations/${regId}/cancel`, { method: 'POST' });
    await loadMyData();
  };

  if (!firebaseUser) {
    return (
      <div className="aurora-glass rounded-3xl p-10 text-center space-y-4">
        <QrCode className="w-10 h-10 text-[#00B5E2] mx-auto" />
        <h2 className="text-lg font-bold text-[#2E3192] dark:text-[#FFFFFF]">
          เข้าสู่ระบบเพื่อดูการลงทะเบียนและ QR Code ของคุณ
        </h2>
        <UniversitySignInActions layout="row" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
          การลงทะเบียน QR Code และใบรับรองของฉัน
        </h1>
        <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
          แสดงบัตร QR Code ประจำตัวสำหรับสแกน Check-in / Check-out หน้างาน พร้อมติดตามประวัติเวลาเข้าร่วม
        </p>
      </div>

      {loading ? (
        <div className="aurora-glass rounded-3xl p-8 text-center text-sm text-[#1F2937]/70 dark:text-white/75">
          กำลังโหลดข้อมูลการลงทะเบียน...
        </div>
      ) : registrations.length === 0 && waitlists.length === 0 ? (
        <div className="aurora-glass rounded-3xl p-12 text-center space-y-3">
          <Calendar className="w-10 h-10 text-[#00B5E2] mx-auto" />
          <p className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
            คุณยังไม่มีรายการลงทะเบียนกิจกรรม
          </p>
          <p className="text-xs text-[#1F2937]/75 dark:text-white/75">
            เลือกดูกิจกรรมและเวิร์กช็อปที่เปิดรับสมัครเพื่อลงทะเบียนเข้าร่วม
          </p>
          <button
            type="button"
            onClick={onBrowseEvents}
            className="mt-2 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
          >
            ดูกิจกรรมที่เปิดรับสมัคร
          </button>
        </div>
      ) : (
        <>
          {/* Active & Past Registrations */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
              กิจกรรมที่ลงทะเบียน ({registrations.length})
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {registrations.map((reg) => {
                const st =
                  REG_STATUS_LABELS[reg.status] || REG_STATUS_LABELS.confirmed;
                return (
                  <div
                    key={reg.id}
                    className="aurora-glass rounded-3xl p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[#1F2937]/70 dark:text-white/75">
                          {reg.event?.code || `EVT-${reg.eventId}`}
                        </span>
                        <span className={`font-semibold ${st.tone}`}>
                          {st.label}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                        {reg.event?.title || 'กิจกรรม'}
                      </h3>
                      {reg.event && (
                        <div className="text-xs text-[#1F2937]/80 dark:text-white/80 space-y-1">
                          <p className="flex items-center gap-1.5 tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-[#00B5E2]" />
                            {formatThaiTimeRange(
                              reg.event.startAt,
                              reg.event.endAt
                            )}
                          </p>
                          <p className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#00B5E2]" />
                            {reg.event.location}
                            {reg.event.room ? ` · ${reg.event.room}` : ''}
                          </p>
                        </div>
                      )}

                      <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#1F2937]/80 dark:text-white/80 tabular-nums">
                        <span>
                          เวลาเข้าร่วมสะสม:{' '}
                          <strong className="text-[#2E3192] dark:text-[#FFFFFF]">
                            {formatMinutes(reg.totalAttendedMinutes)}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#1F2937]/70 dark:text-white/75">
                          {reg.qrToken}
                        </span>
                      </div>

                      {reg.logs && reg.logs.length > 0 && (
                        <div className="pt-2 border-t border-[#00B5E2]/20 dark:border-white/[0.12] space-y-1">
                          <p className="text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF]">
                            ประวัติการเข้า-ออก ({reg.logs.length} รายการ)
                          </p>
                          <div className="space-y-1 max-h-24 overflow-y-auto">
                            {reg.logs.map((log) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between text-xs text-[#1F2937]/75 dark:text-white/75 tabular-nums"
                              >
                                <span>
                                  {log.action === 'check_in'
                                    ? 'Check-in เข้างาน'
                                    : 'Check-out ออกจากงาน'}
                                </span>
                                <span className="font-mono">
                                  {formatThaiDateTime(log.scannedAt)}
                                  {log.durationMinutesFromPrev
                                    ? ` (+${log.durationMinutesFromPrev} นาที)`
                                    : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-[#00B5E2]/20 dark:border-white/[0.12] flex flex-wrap items-center justify-between gap-2">
                      {reg.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => setQrModalReg(reg)}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5 text-[#00B5E2]" />
                          แสดง My QR Code
                        </button>
                      )}

                      <div className="flex items-center gap-2">
                        {reg.certificate && (
                          <button
                            type="button"
                            onClick={() =>
                              setCertModal({
                                ...reg.certificate!,
                                event: reg.event,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-full hover:bg-emerald-100 dark:hover:bg-emerald-500/20 cursor-pointer"
                          >
                            <Award className="w-3.5 h-3.5" />
                            เปิด Certificate
                          </button>
                        )}
                        {reg.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => handleCancel(reg.id)}
                            className="px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-full cursor-pointer"
                          >
                            ยกเลิกสิทธิ์
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Waiting Lists */}
          {waitlists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                คิวสำรอง (Waiting List) ({waitlists.length})
              </h2>
              <div className="aurora-glass rounded-3xl divide-y divide-[#00B5E2]/20 dark:divide-white/[0.10] overflow-hidden">
                {waitlists.map((w) => (
                  <div
                    key={w.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                        {w.event?.title || `กิจกรรม #${w.eventId}`}
                      </p>
                      <p className="text-xs text-[#1F2937]/70 dark:text-white/75 mt-0.5 tabular-nums">
                        ลงชื่อเมื่อ {formatThaiDateTime(w.requestedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                        <Clock className="w-3.5 h-3.5" />
                        ลำดับคิว #{w.queuePosition}
                      </span>
                      <span className="text-[#1F2937]/80 dark:text-white/80">
                        สถานะ:{' '}
                        {w.status === 'promoted'
                          ? 'ได้รับการเลื่อนสิทธิ์แล้ว'
                          : w.status === 'waiting'
                            ? 'รอที่นั่งว่าง'
                            : w.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Earned Certificates Summary */}
          {certificates.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                ใบรับรองอิเล็กทรอนิกส์ที่ได้รับ ({certificates.length})
              </h2>
              <div className="aurora-glass rounded-3xl divide-y divide-[#00B5E2]/20 dark:divide-white/[0.10] overflow-hidden">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                        {cert.event?.title || `กิจกรรม #${cert.eventId}`}
                      </p>
                      <p className="text-xs text-[#1F2937]/70 dark:text-white/75 mt-0.5 font-mono tabular-nums">
                        รหัสใบรับรอง: {cert.certificateCode} · เวลาเข้าร่วม{' '}
                        {formatMinutes(cert.attendedMinutes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCertModal(cert)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] dark:hover:bg-[#00B5E2]/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5 text-[#00B5E2]" />
                      ดู / พิมพ์ Certificate
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* My QR Code Modal */}
      {qrModalReg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[#FFFFFF] dark:bg-[#25277A] backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-3xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] bg-gradient-to-r from-[#00B5E2]/15 to-[#2E3192]/10 dark:from-[#00B5E2]/20 dark:to-[#2E3192]/40">
              <h3 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                บัตร QR Code ประจำตัวผู้เข้าร่วม
              </h3>
              <button
                type="button"
                onClick={() => setQrModalReg(null)}
                className="p-1.5 text-[#1F2937]/70 dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl hover:bg-[#00B5E2]/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-center">
              <div>
                <p className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                  {qrModalReg.event?.title}
                </p>
                <p className="text-xs text-[#1F2937]/75 dark:text-white/75 mt-1">
                  แสดง QR Code นี้ให้เจ้าหน้าที่สแกนทั้งตอนเข้า (Check-in) และออก (Check-out)
                </p>
              </div>
              <QrCodeCanvas
                value={qrModalReg.qrToken}
                size={210}
                label={`${qrModalReg.fullName} (${qrModalReg.studentOrStaffId || qrModalReg.email})`}
                downloadFilename={`${qrModalReg.qrToken}.png`}
              />
            </div>
          </div>
        </div>
      )}

      {certModal && (
        <CertificatePreviewModal
          certificate={certModal}
          eventTitle={certModal.event?.title || 'กิจกรรมมหาวิทยาลัย'}
          eventDate={certModal.event?.startAt}
          onClose={() => setCertModal(null)}
        />
      )}
    </div>
  );
};
