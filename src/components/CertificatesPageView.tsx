import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Mail,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UniversitySignInActions } from './UniversitySignInActions';
import type {
  CertificateRecord,
  EventItem,
  RegistrationRecord,
} from '../types';
import { formatMinutes, formatThaiDate } from '../lib/formatters';
import { CertificatePreviewModal } from './CertificatePreviewModal';

interface CertificatesPageViewProps {
  events: EventItem[];
  onBrowseEvents: () => void;
  onRefreshEvents: () => Promise<void>;
}

export const CertificatesPageView: React.FC<CertificatesPageViewProps> = ({
  events,
  onBrowseEvents,
  onRefreshEvents,
}) => {
  const { firebaseUser, apiFetch, hasAnyRole } = useAuth();
  const canManage = hasAnyRole(['organizer', 'staff', 'admin']);
  const canIssue = hasAnyRole(['organizer', 'admin']);

  const [subTab, setSubTab] = useState<'my' | 'manage' | 'verify'>('my');

  // My certificates & in-progress registrations
  const [myCerts, setMyCerts] = useState<CertificateRecord[]>([]);
  const [myRegs, setMyRegs] = useState<RegistrationRecord[]>([]);
  const [loadingMy, setLoadingMy] = useState(false);

  // Organizer/Admin management state
  const [selectedEventId, setSelectedEventId] = useState<number>(
    events[0]?.id || 0
  );
  const [eventRegs, setEventRegs] = useState<RegistrationRecord[]>([]);
  const [loadingManage, setLoadingManage] = useState(false);
  const [manageMessage, setManageMessage] = useState<string | null>(null);

  // Public verification state
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    message: string;
    certificate?: CertificateRecord;
    event?: {
      title: string;
      code: string;
      startAt: string;
      endAt: string;
      location: string;
    } | null;
  } | null>(null);

  const [previewTarget, setPreviewTarget] = useState<{
    certificate: CertificateRecord;
    eventTitle: string;
    eventDate?: string;
    organizerName?: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedEventId && events.length > 0) {
      setSelectedEventId(events[0].id);
    }
  }, [events, selectedEventId]);

  const loadMyCertificates = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingMy(true);
    try {
      const data = await apiFetch<{
        registrations: RegistrationRecord[];
        certificates: CertificateRecord[];
      }>('/api/my/registrations');
      setMyCerts(data.certificates || []);
      setMyRegs(data.registrations || []);
    } catch (err) {
      console.error('Failed to load my certificates:', err);
    } finally {
      setLoadingMy(false);
    }
  }, [apiFetch, firebaseUser]);

  const loadEventCertRoster = useCallback(async () => {
    if (!canManage || !selectedEventId) return;
    setLoadingManage(true);
    try {
      const data = await apiFetch<{ registrations: RegistrationRecord[] }>(
        `/api/events/${selectedEventId}/attendance`
      );
      setEventRegs(data.registrations || []);
    } catch {
      setEventRegs([]);
    } finally {
      setLoadingManage(false);
    }
  }, [apiFetch, canManage, selectedEventId]);

  useEffect(() => {
    if (subTab === 'my') {
      loadMyCertificates();
    } else if (subTab === 'manage') {
      loadEventCertRoster();
    }
  }, [subTab, loadMyCertificates, loadEventCertRoster]);

  const handleIssueCertificates = async (registrationId?: number) => {
    if (!selectedEventId) return;
    setManageMessage(null);
    try {
      const res = await apiFetch<{ issuedCount: number }>(
        `/api/events/${selectedEventId}/certificates/issue`,
        {
          method: 'POST',
          body: JSON.stringify(registrationId ? { registrationId } : {}),
        }
      );
      setManageMessage(
        `ออกใบประกาศนียบัตรเรียบร้อยแล้วจำนวน ${res.issuedCount} ฉบับ`
      );
      await Promise.all([loadEventCertRoster(), onRefreshEvents()]);
    } catch (err) {
      setManageMessage(
        err instanceof Error ? err.message : 'ไม่สามารถออกใบประกาศนียบัตรได้'
      );
    }
  };

  const handleSendCertEmail = async (certId: number) => {
    setManageMessage(null);
    try {
      await apiFetch(`/api/certificates/${certId}/send-email`, {
        method: 'POST',
      });
      setManageMessage('จัดส่งแจ้งเตือนและสำเนาใบประกาศนียบัตรทางอีเมลแล้ว');
      await loadEventCertRoster();
    } catch (err) {
      setManageMessage(
        err instanceof Error ? err.message : 'ไม่สามารถส่งอีเมลได้'
      );
    }
  };

  const runVerification = async (codeToVerify: string) => {
    const clean = codeToVerify.trim();
    if (!clean) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(
        `/api/certificates/verify/${encodeURIComponent(clean)}`
      );
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setVerifyResult({
          valid: false,
          message: data.error || 'ไม่พบรหัสใบประกาศนียบัตรนี้ในระบบ',
        });
      } else {
        setVerifyResult({
          valid: true,
          message: 'ใบประกาศนียบัตรถูกต้องและออกโดยระบบมหาวิทยาลัย',
          certificate: data.certificate,
          event: data.event,
        });
      }
    } catch {
      setVerifyResult({
        valid: false,
        message: 'ไม่สามารถเชื่อมต่อระบบตรวจสอบได้',
      });
    } finally {
      setVerifying(false);
    }
  };

  const selectedEvent =
    events.find((e) => e.id === selectedEventId) || events[0] || null;

  const pendingCertRegs = myRegs.filter(
    (r) =>
      r.status !== 'cancelled' &&
      !r.certificate &&
      r.event &&
      r.event.certEnabled
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            ใบประกาศนียบัตร (Certificates)
          </h1>
          <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
            ดูและดาวน์โหลดใบประกาศนียบัตรที่ได้รับ ติดตามเกณฑ์เวลาเข้าร่วม
            และตรวจสอบความถูกต้องด้วยรหัสอ้างอิง
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E6F8FD]/70 dark:bg-[#2E3192]/50 rounded-2xl w-fit overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubTab('my')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'my'
                ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                : 'text-[#1F2937] dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
            }`}
          >
            ใบประกาศนียบัตรของฉัน
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setSubTab('manage')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'manage'
                  ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                  : 'text-[#1F2937] dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
              }`}
            >
              จัดการและออกใบประกาศฯ
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('verify')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'verify'
                ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                : 'text-[#1F2937] dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
            }`}
          >
            ตรวจสอบรหัสใบประกาศฯ
          </button>
        </div>
      </div>

      {/* Tab 1: My Certificates */}
      {subTab === 'my' && (
        <div className="space-y-6">
          {!firebaseUser ? (
            <div className="aurora-glass rounded-3xl p-10 text-center space-y-4">
              <Award className="w-10 h-10 text-[#00B5E2] mx-auto" />
              <h2 className="text-lg font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                เข้าสู่ระบบเพื่อดูใบประกาศนียบัตรของคุณ
              </h2>
              <div className="flex flex-col items-center gap-3">
                <UniversitySignInActions layout="row" />
                <button
                  type="button"
                  onClick={() => setSubTab('verify')}
                  className="px-5 py-2.5 text-sm font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/40 dark:border-[#00B5E2]/45 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] transition-colors cursor-pointer"
                >
                  ตรวจสอบรหัสใบประกาศฯ สาธารณะ
                </button>
              </div>
            </div>
          ) : loadingMy ? (
            <div className="aurora-glass rounded-3xl p-10 text-center text-sm text-[#1F2937]/70 dark:text-white/75">
              กำลังโหลดข้อมูลใบประกาศนียบัตรของคุณ...
            </div>
          ) : (
            <>
              {/* Issued Certificates Grid */}
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                  ใบประกาศนียบัตรที่ได้รับแล้ว ({myCerts.length})
                </h2>

                {myCerts.length === 0 ? (
                  <div className="aurora-glass rounded-3xl p-10 text-center space-y-3">
                    <Award className="w-9 h-9 text-[#00B5E2] mx-auto" />
                    <p className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                      คุณยังไม่มีใบประกาศนียบัตรที่ออกในระบบ
                    </p>
                    <p className="text-xs text-[#1F2937]/75 dark:text-white/75 max-w-md mx-auto">
                      เมื่อเข้าร่วมกิจกรรมและสแกน Check-in / Check-out
                      ครบตามเกณฑ์เวลาที่ผู้จัดกำหนด ใบประกาศนียบัตรจะปรากฏที่นี่
                    </p>
                    <button
                      type="button"
                      onClick={onBrowseEvents}
                      className="px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
                    >
                      ดูกิจกรรมที่เปิดรับสมัคร
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myCerts.map((cert) => (
                      <div
                        key={cert.id}
                        className="aurora-glass rounded-3xl p-6 flex flex-col justify-between gap-5"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-[#2E3192] dark:text-[#00B5E2]">
                              {cert.certificateCode}
                            </span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              ออกใบรับรองแล้ว
                            </span>
                          </div>

                          <div>
                            <h3 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF] leading-snug">
                              {cert.event?.title || `กิจกรรม #${cert.eventId}`}
                            </h3>
                            <p className="text-xs text-[#1F2937]/75 dark:text-white/75 mt-1">
                              ผู้ได้รับ: {cert.recipientName}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#1F2937]/80 dark:text-white/80 pt-2 border-t border-[#00B5E2]/20 dark:border-white/[0.12] tabular-nums">
                            <span>
                              เวลาเข้าร่วม: {formatMinutes(cert.attendedMinutes)}{' '}
                              ({cert.attendancePercent}%)
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              ออกให้เมื่อ {formatThaiDate(cert.issuedAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#00B5E2]/20 dark:border-white/[0.12]">
                          <span className="text-xs text-[#1F2937]/70 dark:text-white/75">
                            {cert.emailSentAt
                              ? `ส่งอีเมลแล้ว (${formatThaiDate(cert.emailSentAt)})`
                              : 'พร้อมดาวน์โหลดในระบบ'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                certificate: cert,
                                eventTitle:
                                  cert.event?.title || 'กิจกรรมมหาวิทยาลัย',
                                eventDate: cert.event?.startAt,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
                          >
                            <Award className="w-3.5 h-3.5 text-[#00B5E2]" />
                            เปิดดู / ดาวน์โหลด
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Progress toward Certificates */}
              {pendingCertRegs.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                    กิจกรรมที่กำลังสะสมเวลา / รอออกใบประกาศนียบัตร (
                    {pendingCertRegs.length})
                  </h2>
                  <div className="aurora-glass rounded-3xl divide-y divide-[#00B5E2]/20 dark:divide-white/[0.10] overflow-hidden">
                    {pendingCertRegs.map((reg) => {
                      const evt = reg.event!;
                      const targetMin = evt.certMinMinutes || 60;
                      const pct = Math.min(
                        100,
                        Math.round(
                          (reg.totalAttendedMinutes / Math.max(1, targetMin)) *
                            100
                        )
                      );
                      const metCriteria =
                        reg.totalAttendedMinutes >= evt.certMinMinutes;

                      return (
                        <div
                          key={reg.id}
                          className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                              {evt.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#1F2937]/70 dark:text-white/75 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-[#00B5E2]" />
                                {formatThaiDate(evt.startAt)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-[#00B5E2]" />
                                เกณฑ์ขั้นต่ำ: {formatMinutes(evt.certMinMinutes)}{' '}
                                หรือ {evt.certMinPercent}%
                              </span>
                            </div>
                          </div>

                          <div className="sm:w-64 space-y-1.5 shrink-0">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span className="text-[#1F2937]/80 dark:text-white/80">
                                เวลาสะสม:{' '}
                                <strong className="text-[#2E3192] dark:text-[#FFFFFF]">
                                  {formatMinutes(reg.totalAttendedMinutes)}
                                </strong>
                              </span>
                              <span
                                className={`font-semibold ${
                                  metCriteria
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {metCriteria
                                  ? 'ผ่านเกณฑ์ · รอผู้จัดออก'
                                  : `${pct}% ของเกณฑ์`}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-[#00B5E2]/15 dark:bg-white/[0.12] rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  metCriteria
                                    ? 'bg-emerald-600'
                                    : 'bg-gradient-to-r from-[#2E3192] to-[#00B5E2]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Organizer / Staff / Admin Certificate Management */}
      {subTab === 'manage' && canManage && (
        <div className="space-y-4">
          <div className="aurora-glass rounded-3xl p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <label className="text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] whitespace-nowrap">
                เลือกกิจกรรม:
              </label>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(Number(e.target.value))}
                className="px-3.5 py-2 text-sm font-medium bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl max-w-md"
              >
                {events.map((evt) => (
                  <option key={evt.id} value={evt.id}>
                    {evt.code} · {evt.title}
                  </option>
                ))}
              </select>
            </div>

            {canIssue && selectedEvent && (
              <button
                type="button"
                onClick={() => handleIssueCertificates()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Award className="w-3.5 h-3.5 text-[#00B5E2]" />
                ออกใบประกาศฯ ให้ผู้ผ่านเกณฑ์ทั้งหมด
              </button>
            )}
          </div>

          {selectedEvent && (
            <div className="text-xs text-[#1F2937]/80 dark:text-white/80 px-1 tabular-nums">
              เงื่อนไขของกิจกรรมนี้:{' '}
              <strong className="text-[#2E3192] dark:text-[#FFFFFF]">
                เข้าร่วมอย่างน้อย {selectedEvent.certMinPercent}% หรือ{' '}
                {formatMinutes(selectedEvent.certMinMinutes)}
              </strong>
            </div>
          )}

          {manageMessage && (
            <div className="p-3.5 bg-[#00B5E2]/12 dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 rounded-2xl text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#00B5E2] shrink-0" />
              <span>{manageMessage}</span>
            </div>
          )}

          <div className="aurora-glass rounded-3xl overflow-x-auto">
            {loadingManage ? (
              <div className="p-10 text-center text-sm text-[#1F2937]/70 dark:text-white/75">
                กำลังโหลดรายชื่อและเวลาเข้าร่วม...
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
                  <tr>
                    <th className="py-3.5 px-4 font-semibold">ผู้เข้าร่วม</th>
                    <th className="py-3.5 px-4 font-semibold text-right">
                      เวลาเข้าร่วมจริง
                    </th>
                    <th className="py-3.5 px-4 font-semibold">เกณฑ์สิทธิ์</th>
                    <th className="py-3.5 px-4 font-semibold">
                      รหัสใบประกาศนียบัตร
                    </th>
                    <th className="py-3.5 px-4 font-semibold text-right">
                      จัดการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
                  {eventRegs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-[#1F2937]/70 dark:text-white/75"
                      >
                        ยังไม่มีผู้ลงทะเบียนในกิจกรรมนี้
                      </td>
                    </tr>
                  ) : (
                    eventRegs.map((r) => (
                      <tr
                        key={r.id}
                        className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                            {r.fullName}
                          </p>
                          <p className="text-[#1F2937]/70 dark:text-white/70">
                            {r.email}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                          {formatMinutes(r.totalAttendedMinutes)} (
                          {r.attendancePercent || 0}%)
                        </td>
                        <td className="py-3 px-4">
                          {r.isEligibleForCert ? (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              ผ่านเกณฑ์
                            </span>
                          ) : (
                            <span className="text-[#1F2937]/70 dark:text-white/70">
                              ยังไม่ครบเกณฑ์
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {r.certificate ? (
                            <span className="text-[#2E3192] dark:text-[#00B5E2] font-medium">
                              {r.certificate.certificateCode}
                            </span>
                          ) : (
                            <span className="text-[#1F2937]/50 dark:text-white/50">
                              ยังไม่ออก
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          {r.certificate ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewTarget({
                                    certificate: r.certificate!,
                                    eventTitle:
                                      selectedEvent?.title ||
                                      'กิจกรรมมหาวิทยาลัย',
                                    eventDate: selectedEvent?.startAt,
                                    organizerName:
                                      selectedEvent?.primaryOrganizer?.fullName,
                                  })
                                }
                                className="px-3 py-1.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] dark:hover:bg-[#00B5E2]/30 cursor-pointer"
                              >
                                เปิดดู / ดาวน์โหลด
                              </button>
                              {canIssue && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSendCertEmail(r.certificate!.id)
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.12] cursor-pointer"
                                >
                                  <Mail className="w-3 h-3 text-[#00B5E2]" />
                                  {r.certificate.emailSentAt
                                    ? 'ส่งอีเมลแล้ว'
                                    : 'ส่งอีเมล'}
                                </button>
                              )}
                            </>
                          ) : (
                            r.isEligibleForCert &&
                            canIssue && (
                              <button
                                type="button"
                                onClick={() => handleIssueCertificates(r.id)}
                                className="px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full cursor-pointer"
                              >
                                ออกใบประกาศฯ
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Public Certificate Verification */}
      {subTab === 'verify' && (
        <div className="aurora-glass rounded-3xl p-6 sm:p-8 max-w-2xl space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#00B5E2]" />
              ตรวจสอบความถูกต้องของใบประกาศนียบัตร
            </h2>
            <p className="text-xs text-[#1F2937]/80 dark:text-white/80">
              กรอกรหัสอ้างอิงบนใบประกาศนียบัตรเพื่อตรวจสอบยืนยันความถูกต้องกับฐานข้อมูลกลางของมหาวิทยาลัย
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runVerification(verifyCode);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              required
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="กรอกรหัสใบประกาศนียบัตร เช่น CERT-2026-EVT01-0001"
              className="flex-1 px-4 py-2.5 text-sm font-mono bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-full focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
            />
            <button
              type="submit"
              disabled={verifying}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-4 h-4 text-[#00B5E2]" />
              {verifying ? 'กำลังตรวจสอบ...' : 'ตรวจสอบรหัส'}
            </button>
          </form>

          <div className="text-xs text-[#1F2937]/75 dark:text-white/75 flex flex-wrap items-center gap-2">
            <span>ตัวอย่างรหัสในฐานข้อมูลสำหรับทดสอบ:</span>
            <button
              type="button"
              onClick={() => {
                const sample = 'CERT-2026-EVT01-0001';
                setVerifyCode(sample);
                runVerification(sample);
              }}
              className="font-mono font-medium text-[#2E3192] dark:text-[#00B5E2] hover:underline cursor-pointer"
            >
              CERT-2026-EVT01-0001
            </button>
          </div>

          {verifyResult && (
            <div
              className={`p-5 rounded-2xl border space-y-3 ${
                verifyResult.valid
                  ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-900 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                {verifyResult.valid ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0" />
                )}
                <span>{verifyResult.message}</span>
              </div>

              {verifyResult.valid && verifyResult.certificate && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-emerald-200/80 dark:border-emerald-500/30 text-xs tabular-nums">
                  <div>
                    <p className="text-emerald-800/75 dark:text-emerald-300/75">
                      ชื่อผู้ได้รับ
                    </p>
                    <p className="font-semibold mt-0.5">
                      {verifyResult.certificate.recipientName}
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-800/75 dark:text-emerald-300/75">
                      รหัสอ้างอิง
                    </p>
                    <p className="font-mono font-semibold mt-0.5">
                      {verifyResult.certificate.certificateCode}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-emerald-800/75 dark:text-emerald-300/75">
                      กิจกรรม / เวิร์กช็อป
                    </p>
                    <p className="font-semibold mt-0.5">
                      {verifyResult.event?.code} · {verifyResult.event?.title}
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-800/75 dark:text-emerald-300/75">
                      เวลาเข้าร่วมจริง
                    </p>
                    <p className="font-semibold mt-0.5">
                      {formatMinutes(verifyResult.certificate.attendedMinutes)}{' '}
                      ({verifyResult.certificate.attendancePercent}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-800/75 dark:text-emerald-300/75">
                      วันที่ออกใบประกาศฯ
                    </p>
                    <p className="font-semibold mt-0.5">
                      {formatThaiDate(verifyResult.certificate.issuedAt)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {previewTarget && (
        <CertificatePreviewModal
          certificate={previewTarget.certificate}
          eventTitle={previewTarget.eventTitle}
          eventDate={previewTarget.eventDate}
          organizerName={previewTarget.organizerName}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  );
};
