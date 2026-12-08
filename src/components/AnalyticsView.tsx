import React, { useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AnalyticsOverview } from '../types';
import { CATEGORY_LABELS, formatMinutes } from '../lib/formatters';

export const AnalyticsView: React.FC = () => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    apiFetch<AnalyticsOverview>('/api/analytics/overview')
      .then((res) => {
        if (mounted) setData(res);
      })
      .catch((err) => console.error('Analytics load error:', err))
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [apiFetch]);

  const handleExportEvent = async (eventId: number, code: string) => {
    const csvText = await apiFetch<string>(`/api/events/${eventId}/export`);
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${code}-analytics.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="aurora-glass rounded-3xl p-10 text-center text-sm text-[#1F2937]/70 dark:text-white/75">
        กำลังประมวลผลข้อมูลวิเคราะห์จากฐานข้อมูลกลาง...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="aurora-glass rounded-3xl p-10 text-center text-sm text-rose-600 dark:text-rose-400">
        ไม่สามารถโหลดข้อมูลวิเคราะห์ได้
      </div>
    );
  }

  const { summary, facultyBreakdown, eventBreakdown } = data;
  const maxReg = Math.max(
    1,
    ...eventBreakdown.map((e) => Math.max(e.registeredCount, e.maxCapacity))
  );
  const maxFacultyCount = Math.max(
    1,
    ...facultyBreakdown.map((f) => f.count)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
          Analytics Dashboard &amp; รายงานผลการจัดกิจกรรม
        </h1>
        <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
          วิเคราะห์จำนวนผู้สมัคร ผู้เข้าร่วมจริง อัตราการเข้าร่วม ระยะเวลาเฉลี่ย และสถิติย้อนหลังเพื่อวางแผนกิจกรรมถัดไป
        </p>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="aurora-glass rounded-3xl p-5">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            ผู้ลงทะเบียนทั้งหมด
          </p>
          <p className="text-3xl font-bold text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-1">
            {summary.totalRegistrations}
          </p>
          <p className="text-xs text-[#1F2937]/65 dark:text-white/65 mt-1 tabular-nums">
            จาก {summary.totalEvents} กิจกรรมในระบบ
          </p>
        </div>

        <div className="aurora-glass rounded-3xl p-5">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            ผู้เข้าร่วมจริง &amp; อัตราเข้าร่วม
          </p>
          <p className="text-3xl font-bold text-[#2E3192] dark:text-[#00B5E2] tabular-nums mt-1">
            {summary.totalAttended}{' '}
            <span className="text-base font-semibold text-emerald-700 dark:text-emerald-400">
              ({summary.attendanceRate}%)
            </span>
          </p>
          <p className="text-xs text-[#1F2937]/65 dark:text-white/65 mt-1 tabular-nums">
            รวม Walk-in {summary.walkInCount} ราย · No-show {summary.noShowCount} ราย
          </p>
        </div>

        <div className="aurora-glass rounded-3xl p-5">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            ระยะเวลาเข้าร่วมเฉลี่ย
          </p>
          <p className="text-3xl font-bold text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-1">
            {formatMinutes(summary.avgAttendedMinutes)}
          </p>
          <p className="text-xs text-[#1F2937]/65 dark:text-white/65 mt-1">
            คำนวณจากเวลา Check-in ถึง Check-out จริง
          </p>
        </div>

        <div className="aurora-glass rounded-3xl p-5">
          <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
            ออก Certificate แล้ว
          </p>
          <p className="text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {summary.totalCertificates}
          </p>
          <p className="text-xs text-[#1F2937]/65 dark:text-white/65 mt-1 tabular-nums">
            คิวสำรอง Waiting List ปัจจุบัน {summary.totalWaitingList} คน
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Per-Event Registration vs Actual Attendance Chart */}
        <div className="lg:col-span-7 aurora-glass rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#00B5E2]" />
              เปรียบเทียบผู้ลงทะเบียน vs ผู้เข้าร่วมจริงรายกิจกรรม
            </h2>
            <div className="flex items-center gap-4 text-xs text-[#1F2937]/80 dark:text-white/80">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-slate-300 dark:bg-white/30 rounded-sm inline-block" />
                ลงทะเบียน
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#00B5E2] rounded-sm inline-block" />
                เข้าร่วมจริง
              </span>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            {eventBreakdown.map((evt) => {
              const regPct = Math.round((evt.registeredCount / maxReg) * 100);
              const attPct = Math.round((evt.attendedCount / maxReg) * 100);
              return (
                <div key={evt.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[#1F2937] dark:text-white/90 truncate">
                      {evt.code} · {evt.title}
                    </span>
                    <span className="font-mono tabular-nums text-[#1F2937]/70 dark:text-white/75 shrink-0">
                      {evt.attendedCount}/{evt.registeredCount} ({evt.attendanceRate}%)
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-white/[0.10] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-300 dark:bg-white/30 rounded-full"
                        style={{ width: `${regPct}%` }}
                      />
                    </div>
                    <div className="w-full h-2.5 bg-[#E6F8FD] dark:bg-white/[0.10] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#2E3192] to-[#00B5E2] rounded-full"
                        style={{ width: `${attPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Faculty Breakdown */}
        <div className="lg:col-span-5 aurora-glass rounded-3xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            สัดส่วนการเข้าร่วมตามคณะ / หน่วยงาน
          </h2>
          {facultyBreakdown.length === 0 ? (
            <p className="text-xs text-[#1F2937]/65 dark:text-white/65 py-8 text-center">
              ยังไม่มีข้อมูลคณะของผู้ลงทะเบียน
            </p>
          ) : (
            <div className="space-y-3 pt-1">
              {facultyBreakdown.map((item) => {
                const widthPct = Math.round(
                  (item.count / maxFacultyCount) * 100
                );
                return (
                  <div key={item.faculty} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#1F2937] dark:text-white/90 font-medium truncate">
                        {item.faculty}
                      </span>
                      <span className="font-mono tabular-nums text-[#1F2937]/70 dark:text-white/75">
                        {item.count} คน
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#E6F8FD] dark:bg-white/[0.10] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Full Per-Event Analytics Table */}
      <div className="aurora-glass rounded-3xl overflow-x-auto">
        <div className="px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
          <h2 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            ตารางสรุปสถิติรายกิจกรรม (Historical &amp; Live Metrics)
          </h2>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
            <tr>
              <th className="py-3.5 px-4 font-semibold">กิจกรรม</th>
              <th className="py-3.5 px-4 font-semibold">ประเภท</th>
              <th className="py-3.5 px-4 font-semibold text-right">ความจุ</th>
              <th className="py-3.5 px-4 font-semibold text-right">
                ลงทะเบียน
              </th>
              <th className="py-3.5 px-4 font-semibold text-right">
                เข้าร่วมจริง
              </th>
              <th className="py-3.5 px-4 font-semibold text-right">
                อัตราเข้าร่วม
              </th>
              <th className="py-3.5 px-4 font-semibold text-right">Walk-in</th>
              <th className="py-3.5 px-4 font-semibold text-right">
                เวลาเฉลี่ย
              </th>
              <th className="py-3.5 px-4 font-semibold text-right">
                Certificate
              </th>
              <th className="py-3.5 px-4 font-semibold text-right">รายงาน</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
            {eventBreakdown.map((evt) => (
              <tr
                key={evt.id}
                className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
              >
                <td className="py-3 px-4">
                  <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                    {evt.title}
                  </p>
                  <p className="font-mono text-[#1F2937]/65 dark:text-white/65">
                    {evt.code}
                  </p>
                </td>
                <td className="py-3 px-4 text-[#1F2937]/80 dark:text-white/80">
                  {CATEGORY_LABELS[evt.category] || evt.category}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                  {evt.maxCapacity}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                  {evt.registeredCount}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#2E3192] dark:text-[#00B5E2]">
                  {evt.attendedCount}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                  {evt.attendanceRate}%
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                  {evt.walkInCount}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                  {formatMinutes(evt.avgAttendedMinutes)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                  {evt.certificateCount}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleExportEvent(evt.id, evt.code)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] border border-[#00B5E2]/40 dark:border-white/[0.15] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.10] cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-[#00B5E2]" />
                    CSV
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
