import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Mic,
  RotateCcw,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { EventItem } from '../types';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  formatThaiTimeRange,
} from '../lib/formatters';

interface ApprovalQueueViewProps {
  events: EventItem[];
  onRefresh: () => Promise<void>;
}

export const ApprovalQueueView: React.FC<ApprovalQueueViewProps> = ({
  events,
  onRefresh,
}) => {
  const { apiFetch } = useAuth();
  const [comments, setComments] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pendingEvents = events.filter((e) => e.status === 'pending_approval');
  const reviewedEvents = events.filter((e) =>
    ['published', 'approved', 'rejected', 'ongoing', 'completed'].includes(
      e.status
    )
  );

  const handleDecision = async (
    eventId: number,
    decision: 'approved' | 'revision_requested' | 'rejected'
  ) => {
    setBusyId(eventId);
    setFeedback(null);
    try {
      await apiFetch(`/api/events/${eventId}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          comment: comments[eventId] || '',
          publishImmediately: true,
        }),
      });
      setFeedback(
        decision === 'approved'
          ? 'อนุมัติและเปิดเผยแพร่กิจกรรมเรียบร้อยแล้ว'
          : decision === 'revision_requested'
            ? 'ส่งกลับให้ผู้จัดกิจกรรมแก้ไขแล้ว'
            : 'บันทึกผลการไม่อนุมัติแล้ว'
      );
      await onRefresh();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกผลการพิจารณาได้'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
          การตรวจสอบและอนุมัติกิจกรรม (Event Approval)
        </h1>
        <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
          พิจารณาคำขอจัดกิจกรรมและเวิร์กช็อป ตรวจสอบสถานที่ ความจุ และเกณฑ์ผู้เข้าร่วมก่อนเปิดรับสมัคร
        </p>
      </div>

      {feedback && (
        <div className="p-3.5 bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/45 rounded-2xl text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF]">
          {feedback}
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          รายการรออนุมัติ ({pendingEvents.length})
        </h2>

        {pendingEvents.length === 0 ? (
          <div className="aurora-glass rounded-3xl p-10 text-center text-sm text-[#1F2937]/65 dark:text-white/70">
            ไม่มีคำขอจัดกิจกรรมที่รออนุมัติในขณะนี้
          </div>
        ) : (
          <div className="space-y-4">
            {pendingEvents.map((evt) => (
              <div
                key={evt.id}
                className="aurora-glass rounded-3xl p-6 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[#1F2937]/65 dark:text-white/70">
                      <span className="font-mono font-medium text-[#1F2937] dark:text-white/90">
                        {evt.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {CATEGORY_LABELS[evt.category] || evt.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                        รออนุมัติ
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                      {evt.title}
                    </h3>
                    <p className="text-xs text-[#1F2937]/80 dark:text-white/80 leading-relaxed max-w-3xl">
                      {evt.description}
                    </p>
                  </div>

                  <div className="text-xs text-[#1F2937]/80 dark:text-white/80 space-y-1 shrink-0 tabular-nums">
                    <p>
                      ผู้รับผิดชอบ:{' '}
                      <strong className="text-[#1F2937] dark:text-[#FFFFFF]">
                        {evt.primaryOrganizer?.fullName}
                      </strong>
                    </p>
                    <p>กำหนดการ: {formatThaiTimeRange(evt.startAt, evt.endAt)}</p>
                    <p>
                      สถานที่: {evt.location} {evt.room ? `(${evt.room})` : ''}
                    </p>
                    <p>จำนวนที่รับ: {evt.maxCapacity} ที่นั่ง</p>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#00B5E2]/20 dark:border-white/[0.12] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <input
                    type="text"
                    value={comments[evt.id] || ''}
                    onChange={(e) =>
                      setComments((p) => ({ ...p, [evt.id]: e.target.value }))
                    }
                    placeholder="ความเห็นหรือหมายเหตุประกอบการพิจารณา (ถ้ามี)..."
                    className="flex-1 px-4 py-2.5 text-xs bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-full focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === evt.id}
                      onClick={() => handleDecision(evt.id, 'approved')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-full hover:bg-emerald-700 shadow-sm cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      อนุมัติและเผยแพร่
                    </button>
                    <button
                      type="button"
                      disabled={busyId === evt.id}
                      onClick={() =>
                        handleDecision(evt.id, 'revision_requested')
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-full hover:bg-amber-100 dark:hover:bg-amber-500/20 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      ส่งกลับแก้ไข
                    </button>
                    <button
                      type="button"
                      disabled={busyId === evt.id}
                      onClick={() => handleDecision(evt.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-full hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      ไม่อนุมัติ
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* History */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
          ประวัติกิจกรรมที่พิจารณาแล้ว ({reviewedEvents.length})
        </h2>
        <div className="aurora-glass rounded-3xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
              <tr>
                <th className="py-3.5 px-4 font-semibold">กิจกรรม</th>
                <th className="py-3.5 px-4 font-semibold">ผู้รับผิดชอบหลัก</th>
                <th className="py-3.5 px-4 font-semibold">สถานะปัจจุบัน</th>
                <th className="py-3.5 px-4 font-semibold">หมายเหตุล่าสุด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
              {reviewedEvents.map((evt) => {
                const st = STATUS_LABELS[evt.status] || STATUS_LABELS.draft;
                return (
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
                    <td className="py-3 px-4 text-[#1F2937] dark:text-white/90">
                      {evt.primaryOrganizer?.fullName || '-'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`font-medium ${st.textClass}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#1F2937]/80 dark:text-white/80">
                      {evt.latestApproval?.comment || '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

interface SpeakerPortalViewProps {
  events: EventItem[];
}

export const SpeakerPortalView: React.FC<SpeakerPortalViewProps> = ({
  events,
}) => {
  const { policies } = useAuth();
  const speakerEvents = events.filter((e) => e.speakers.length > 0);
  const canViewRoster =
    policies?.speakerScope?.speakerCanViewParticipantRoster ?? false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
          พื้นที่วิทยากรประจำกิจกรรม (Speaker Portal)
        </h1>
        <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
          ตารางบรรยาย สถานที่ และสรุปจำนวนผู้ลงทะเบียนในแต่ละหัวข้อ (ขอบเขตข้อมูลผู้เข้าร่วมอ้างอิงตามนโยบาย PDPA ของระบบ)
        </p>
      </div>

      <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl text-xs text-amber-900 dark:text-amber-200">
        <strong>นโยบายปัจจุบัน (Pending Decision):</strong>{' '}
        {canViewRoster
          ? 'อนุญาตให้วิทยากรเข้าถึงภาพรวมผู้สมัครได้'
          : 'วิทยากรสามารถดูได้เฉพาะตารางบรรยายและยอดรวมผู้ลงทะเบียน (ยังไม่เปิดเผยรายชื่อบุคคลตามแนวทาง PDPA จนกว่าอาจารย์จะยืนยัน)'}
      </div>

      {speakerEvents.length === 0 ? (
        <div className="aurora-glass rounded-3xl p-10 text-center text-sm text-[#1F2937]/65 dark:text-white/70">
          ยังไม่มีข้อมูลกิจกรรมที่มีวิทยากรในระบบ
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {speakerEvents.map((evt) => (
            <div
              key={evt.id}
              className="aurora-glass rounded-3xl p-6 space-y-4"
            >
              <div className="space-y-1">
                <p className="font-mono text-xs text-[#1F2937]/65 dark:text-white/65">
                  {evt.code}
                </p>
                <h3 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                  {evt.title}
                </h3>
              </div>

              <div className="space-y-1.5 text-xs text-[#1F2937]/80 dark:text-white/80">
                <p className="flex items-center gap-1.5 tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-[#00B5E2]" />
                  {formatThaiTimeRange(evt.startAt, evt.endAt)}
                </p>
                <p className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#00B5E2]" />
                  {evt.location} {evt.room ? `· ${evt.room}` : ''}
                </p>
                <p className="flex items-center gap-1.5 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-[#00B5E2]" />
                  ยอดผู้สมัคร {evt.stats.registeredCount} / {evt.maxCapacity}{' '}
                  ที่นั่ง (เข้าร่วมจริงแล้ว {evt.stats.checkedInCount} คน)
                </p>
              </div>

              <div className="pt-3 border-t border-[#00B5E2]/20 dark:border-white/[0.12] space-y-2">
                <p className="text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-[#00B5E2]" />
                  รายชื่อวิทยากรและหัวข้อ
                </p>
                {evt.speakers.map((sp, idx) => (
                  <div
                    key={sp.id || idx}
                    className="p-3.5 bg-[#E6F8FD]/50 dark:bg-white/[0.08] border border-[#00B5E2]/25 dark:border-white/[0.12] rounded-2xl text-xs"
                  >
                    <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                      {sp.speakerName}
                    </p>
                    <p className="text-[#1F2937]/75 dark:text-white/75 mt-0.5">
                      {sp.topic || 'หัวข้อตามกำหนดการหลัก'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
