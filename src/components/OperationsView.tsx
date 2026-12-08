import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Bell,
  CheckCircle2,
  Download,
  Mail,
  UserX,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  AttendanceLogRecord,
  CertificateRecord,
  EventItem,
  RegistrationRecord,
  WaitingListRecord,
} from '../types';
import {
  REG_STATUS_LABELS,
  formatMinutes,
  formatThaiDateTime,
} from '../lib/formatters';
import { CertificatePreviewModal } from './CertificatePreviewModal';

interface OperationsViewProps {
  events: EventItem[];
  initialEventId?: number | null;
  initialTab?: 'attendance' | 'waitlist' | 'certificates';
  onRefreshEvents: () => Promise<void>;
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  events,
  initialEventId,
  initialTab = 'attendance',
  onRefreshEvents,
}) => {
  const { apiFetch, hasAnyRole } = useAuth();
  const [selectedEventId, setSelectedEventId] = useState<number>(
    initialEventId || events[0]?.id || 0
  );
  const [tab, setTab] = useState<'attendance' | 'waitlist' | 'certificates'>(
    initialTab
  );
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [logs, setLogs] = useState<AttendanceLogRecord[]>([]);
  const [waitlist, setWaitlist] = useState<WaitingListRecord[]>([]);
  const [eventDurationMinutes, setEventDurationMinutes] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [certPreview, setCertPreview] = useState<CertificateRecord | null>(
    null
  );

  const selectedEvent =
    events.find((e) => e.id === selectedEventId) || events[0] || null;
  const canIssueCert = hasAnyRole(['organizer', 'admin']);

  const loadData = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true);
    try {
      const [attData, waitData] = await Promise.all([
        apiFetch<{
          registrations: RegistrationRecord[];
          logs: AttendanceLogRecord[];
          eventDurationMinutes: number;
        }>(`/api/events/${selectedEventId}/attendance`),
        apiFetch<{ waitingList: WaitingListRecord[] }>(
          `/api/events/${selectedEventId}/waiting-list`
        ),
      ]);
      setRegistrations(attData.registrations || []);
      setLogs(attData.logs || []);
      setEventDurationMinutes(attData.eventDurationMinutes || 0);
      setWaitlist(waitData.waitingList || []);
    } catch (err) {
      console.error('Load operations failed:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, selectedEventId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePromote = async (waitId: number, allowOverCapacity = false) => {
    setMessage(null);
    try {
      await apiFetch(`/api/waiting-list/${waitId}/promote`, {
        method: 'POST',
        body: JSON.stringify({ allowOverCapacity }),
      });
      setMessage('เลื่อนสิทธิ์ผู้เข้าร่วมจาก Waiting List สำเร็จ');
      await Promise.all([loadData(), onRefreshEvents()]);
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'ไม่สามารถเลื่อนคิวสำรองได้'
      );
    }
  };

  const handleRemoveWait = async (waitId: number) => {
    await apiFetch(`/api/waiting-list/${waitId}/remove`, { method: 'POST' });
    await Promise.all([loadData(), onRefreshEvents()]);
  };

  const handleMarkNoShow = async () => {
    const res = await apiFetch<{ count: number }>(
      `/api/events/${selectedEventId}/mark-noshow`,
      { method: 'POST' }
    );
    setMessage(`บันทึกสถานะ No-show จำนวน ${res.count} รายการ`);
    await Promise.all([loadData(), onRefreshEvents()]);
  };

  const handleIssueCertificates = async (registrationId?: number) => {
    const res = await apiFetch<{ issuedCount: number }>(
      `/api/events/${selectedEventId}/certificates/issue`,
      {
        method: 'POST',
        body: JSON.stringify(registrationId ? { registrationId } : {}),
      }
    );
    setMessage(`ออก Certificate เรียบร้อยแล้วจำนวน ${res.issuedCount} ฉบับ`);
    await Promise.all([loadData(), onRefreshEvents()]);
  };

  const handleSendCertEmail = async (certId: number) => {
    await apiFetch(`/api/certificates/${certId}/send-email`, {
      method: 'POST',
    });
    setMessage('จัดส่งแจ้งเตือนและสำเนา Certificate ทางอีเมลแล้ว');
    await loadData();
  };

  const handleSendReminder = async () => {
    const res = await apiFetch<{ message: string }>(
      `/api/events/${selectedEventId}/send-reminder`,
      { method: 'POST' }
    );
    setMessage(res.message);
  };

  const handleExportCsv = async () => {
    if (!selectedEvent) return;
    const csvText = await apiFetch<string>(
      `/api/events/${selectedEvent.id}/export`
    );
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedEvent.code}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const attendedCount = registrations.filter(
    (r) =>
      r.status === 'checked_in' ||
      r.status === 'checked_out' ||
      r.totalAttendedMinutes > 0 ||
      r.isCurrentlyInside
  ).length;
  const insideCount = registrations.filter((r) => r.isCurrentlyInside).length;
  const noShowCount = registrations.filter((r) => r.status === 'no_show').length;
  const walkInCount = registrations.filter(
    (r) => r.registrationType === 'walk_in'
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            การจัดการผู้เข้าร่วม Waiting List และ Certificate
          </h1>
          <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
            ตรวจสอบเวลาเข้า-ออกจริง คิวสำรอง อนุมัติการออก Certificate และส่งออกรายงาน Excel/CSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(Number(e.target.value))}
            className="px-4 py-2 text-sm font-medium bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl max-w-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
          >
            {events.map((evt) => (
              <option key={evt.id} value={evt.id}>
                {evt.code} · {evt.title}
              </option>
            ))}
          </select>

          {canIssueCert && (
            <>
              <button
                type="button"
                onClick={handleSendReminder}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.08] border border-[#00B5E2]/40 dark:border-white/[0.15] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-[#00B5E2]" />
                ส่งแจ้งเตือนก่อนงาน
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                ส่งออก Excel / CSV
              </button>
            </>
          )}
        </div>
      </div>

      {message && (
        <div className="p-3.5 bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/45 rounded-2xl text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00B5E2]" />
          <span>{message}</span>
        </div>
      )}

      {/* Attendance Summary Metrics (FR08) */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="aurora-glass rounded-3xl p-4">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            ลงทะเบียนทั้งหมด
          </p>
          <p className="text-2xl font-bold text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-1">
            {registrations.length}
          </p>
        </div>
        <div className="aurora-glass rounded-3xl p-4">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            เข้าร่วมจริง
          </p>
          <p className="text-2xl font-bold text-[#2E3192] dark:text-[#00B5E2] tabular-nums mt-1">
            {attendedCount}
          </p>
        </div>
        <div className="aurora-glass rounded-3xl p-4">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            อยู่ในงานขณะนี้
          </p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {insideCount}
          </p>
        </div>
        <div className="aurora-glass rounded-3xl p-4">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">Walk-in</p>
          <p className="text-2xl font-bold text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-1">
            {walkInCount}
          </p>
        </div>
        <div className="aurora-glass rounded-3xl p-4">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            ไม่มาเข้าร่วม (No-show)
          </p>
          <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">
            {noShowCount}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#E6F8FD]/70 dark:bg-[#2E3192]/50 rounded-2xl w-fit overflow-x-auto max-w-full">
        {[
          {
            id: 'attendance',
            label: `การเข้าร่วม (Attendance · ${registrations.length})`,
          },
          {
            id: 'waitlist',
            label: `Waiting List (${waitlist.filter((w) => w.status === 'waiting').length})`,
          },
          {
            id: 'certificates',
            label: `Certificate (${registrations.filter((r) => r.certificate).length})`,
          },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              setTab(t.id as 'attendance' | 'waitlist' | 'certificates')
            }
            className={`px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id
                ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                : 'text-[#1F2937]/75 dark:text-white/75 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="aurora-glass rounded-3xl p-8 text-center text-sm text-[#1F2937]/70 dark:text-white/75">
          กำลังโหลดข้อมูล...
        </div>
      ) : tab === 'attendance' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#1F2937]/70 dark:text-white/70 tabular-nums">
              ระยะเวลากิจกรรมเต็ม: {formatMinutes(eventDurationMinutes)} ·
              บันทึกการสแกนทั้งหมด {logs.length} ครั้ง
            </p>
            <button
              type="button"
              onClick={handleMarkNoShow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-full hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
            >
              <UserX className="w-3.5 h-3.5" />
              ระบุผู้ยังไม่เช็กอินเป็น No-show
            </button>
          </div>

          <div className="aurora-glass rounded-3xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">
                    ชื่อ-นามสกุล / คณะ
                  </th>
                  <th className="py-3.5 px-4 font-semibold">ประเภท</th>
                  <th className="py-3.5 px-4 font-semibold">สถานะ</th>
                  <th className="py-3.5 px-4 font-semibold text-right">
                    เข้า-ออก (ครั้ง)
                  </th>
                  <th className="py-3.5 px-4 font-semibold text-right">
                    เวลารวมจริง
                  </th>
                  <th className="py-3.5 px-4 font-semibold text-right">
                    สัดส่วน
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
                {registrations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-[#1F2937]/65 dark:text-white/65"
                    >
                      ยังไม่มีผู้ลงทะเบียนในกิจกรรมนี้
                    </td>
                  </tr>
                ) : (
                  registrations.map((r) => {
                    const st =
                      REG_STATUS_LABELS[r.status] || REG_STATUS_LABELS.confirmed;
                    return (
                      <tr
                        key={r.id}
                        className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                            {r.fullName}
                          </p>
                          <p className="text-[#1F2937]/65 dark:text-white/65">
                            {r.studentOrStaffId || '-'} · {r.faculty || '-'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#1F2937]/80 dark:text-white/80">
                          {r.registrationType === 'walk_in'
                            ? 'Walk-in'
                            : r.registrationType === 'promoted_waitlist'
                              ? 'เลื่อนจากคิว'
                              : 'ลงทะเบียนออนไลน์'}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`font-medium ${st.tone}`}>
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                          {r.logs?.length || 0}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#1F2937] dark:text-[#FFFFFF]">
                          {formatMinutes(r.totalAttendedMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                          {r.attendancePercent || 0}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'waitlist' ? (
        <div className="aurora-glass rounded-3xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
              <tr>
                <th className="py-3.5 px-4 font-semibold">คิว</th>
                <th className="py-3.5 px-4 font-semibold">ผู้สมัครสำรอง</th>
                <th className="py-3.5 px-4 font-semibold">คณะ</th>
                <th className="py-3.5 px-4 font-semibold">เวลาที่ลงคิว</th>
                <th className="py-3.5 px-4 font-semibold">สถานะ</th>
                <th className="py-3.5 px-4 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
              {waitlist.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-[#1F2937]/65 dark:text-white/65"
                  >
                    ไม่มีผู้รอในคิวสำรอง (Waiting List)
                  </td>
                </tr>
              ) : (
                waitlist.map((w) => (
                  <tr
                    key={w.id}
                    className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold tabular-nums text-[#1F2937] dark:text-[#FFFFFF]">
                      #{w.queuePosition}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                        {w.fullName}
                      </p>
                      <p className="text-[#1F2937]/65 dark:text-white/65">
                        {w.email}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[#1F2937]/80 dark:text-white/80">
                      {w.faculty || '-'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#1F2937]/80 dark:text-white/80">
                      {formatThaiDateTime(w.requestedAt)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          w.status === 'promoted'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : w.status === 'waiting'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[#1F2937]/60 dark:text-white/60'
                        }`}
                      >
                        {w.status === 'waiting'
                          ? 'รอที่นั่งว่าง'
                          : w.status === 'promoted'
                            ? 'เลื่อนสิทธิ์แล้ว'
                            : 'ยกเลิก'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {w.status === 'waiting' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePromote(w.id, true)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full cursor-pointer"
                          >
                            <ArrowUpRight className="w-3 h-3" />
                            เลื่อนเข้าเป็นผู้เข้าร่วม
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveWait(w.id)}
                            className="px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-full cursor-pointer"
                          >
                            นำออก
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 aurora-glass rounded-3xl p-4 sm:px-6">
            <div className="text-xs text-[#1F2937]/80 dark:text-white/80 tabular-nums">
              เงื่อนไข Certificate:{' '}
              <strong className="text-[#2E3192] dark:text-[#FFFFFF]">
                เข้าร่วมอย่างน้อย {selectedEvent?.certMinPercent || 80}% หรือ{' '}
                {formatMinutes(selectedEvent?.certMinMinutes || 60)}
              </strong>
            </div>
            {canIssueCert && (
              <button
                type="button"
                onClick={() => handleIssueCertificates()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" />
                ออก Certificate ให้ผู้ผ่านเกณฑ์ทั้งหมด
              </button>
            )}
          </div>

          <div className="aurora-glass rounded-3xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">ผู้เข้าร่วม</th>
                  <th className="py-3.5 px-4 font-semibold text-right">
                    เวลาเข้าร่วมจริง
                  </th>
                  <th className="py-3.5 px-4 font-semibold">เกณฑ์สิทธิ์</th>
                  <th className="py-3.5 px-4 font-semibold">
                    สถานะ Certificate
                  </th>
                  <th className="py-3.5 px-4 font-semibold text-right">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
                {registrations.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                        {r.fullName}
                      </p>
                      <p className="text-[#1F2937]/65 dark:text-white/65">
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
                        <span className="text-[#1F2937]/65 dark:text-white/65">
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
                            onClick={() => setCertPreview(r.certificate!)}
                            className="px-3 py-1.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] dark:hover:bg-[#00B5E2]/30 cursor-pointer"
                          >
                            เปิดดู / พิมพ์
                          </button>
                          {canIssueCert && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSendCertEmail(r.certificate!.id)
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] border border-[#00B5E2]/40 dark:border-white/[0.15] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.10] cursor-pointer"
                            >
                              <Mail className="w-3 h-3 text-[#00B5E2]" />
                              {r.certificate.emailSentAt
                                ? 'ส่งอีเมลแล้ว'
                                : 'ส่งทางอีเมล'}
                            </button>
                          )}
                        </>
                      ) : (
                        r.isEligibleForCert &&
                        canIssueCert && (
                          <button
                            type="button"
                            onClick={() => handleIssueCertificates(r.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full cursor-pointer"
                          >
                            ออก Certificate
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {certPreview && selectedEvent && (
        <CertificatePreviewModal
          certificate={certPreview}
          eventTitle={selectedEvent.title}
          eventDate={selectedEvent.startAt}
          organizerName={selectedEvent.primaryOrganizer?.fullName}
          onClose={() => setCertPreview(null)}
        />
      )}
    </div>
  );
};
