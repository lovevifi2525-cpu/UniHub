import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Plus,
  QrCode,
  Search,
  Send,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { EventItem } from '../types';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  formatMinutes,
  formatThaiTimeRange,
} from '../lib/formatters';
import { QrCodeCanvas } from './QrCodeCanvas';
import { UniversitySignInActions } from './UniversitySignInActions';
import { buildEventQrValue } from '../lib/qr';

interface EventListViewProps {
  events: EventItem[];
  loading: boolean;
  initialEventId?: number | null;
  onRefresh: () => Promise<void>;
  onEditEvent: (event: EventItem) => void;
  onCreateEvent: () => void;
  onOpenOperations: (eventId: number) => void;
}

export const EventListView: React.FC<EventListViewProps> = ({
  events,
  loading,
  initialEventId,
  onRefresh,
  onEditEvent,
  onCreateEvent,
  onOpenOperations,
}) => {
  const { profile, firebaseUser, apiFetch, hasAnyRole } =
    useAuth();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedEventId, setSelectedEventId] = useState<number | null>(
    initialEventId ?? null
  );
  const [showEventQr, setShowEventQr] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<number, boolean>>({});

  React.useEffect(() => {
    if (initialEventId) {
      setSelectedEventId(initialEventId);
      setShowEventQr(false);
    }
  }, [initialEventId]);

  // Registration form state
  const [fullName, setFullName] = useState('');
  const [studentOrStaffId, setStudentOrStaffId] = useState('');
  const [faculty, setFaculty] = useState('');
  const [phone, setPhone] = useState('');
  const [customAnswers, setCustomAnswers] = useState<
    Record<string, string | boolean>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const canManage = hasAnyRole(['organizer', 'admin']);
  const canOperate = hasAnyRole(['organizer', 'staff', 'admin']);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const openDetail = (evt: EventItem) => {
    setSelectedEventId(evt.id);
    setShowEventQr(false);
    setFullName(profile?.fullName || '');
    setStudentOrStaffId(profile?.studentOrStaffId || '');
    setFaculty(profile?.faculty || '');
    setPhone(profile?.phone || '');
    setCustomAnswers({});
    setFeedback(null);
  };

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${e.title} ${e.subtitle || ''} ${e.location} ${e.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, categoryFilter, statusFilter, search]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await apiFetch<{
        mode: 'registered' | 'waitlist';
        message: string;
      }>(`/api/events/${selectedEvent.id}/register`, {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName || profile?.fullName,
          studentOrStaffId,
          faculty,
          phone,
          customAnswers,
        }),
      });
      setFeedback({ type: 'success', text: res.message });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถลงทะเบียนได้',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelMyRegistration = async (regId: number) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/registrations/${regId}/cancel`, {
        method: 'POST',
      });
      setFeedback({
        type: 'success',
        text: 'ยกเลิกการลงทะเบียนเรียบร้อยแล้ว',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถยกเลิกได้',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitForApproval = async (eventId: number) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/events/${eventId}/submit-approval`, {
        method: 'POST',
      });
      setFeedback({
        type: 'success',
        text: 'ส่งคำขออนุมัติไปยัง Approver เรียบร้อยแล้ว',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถส่งอนุมัติได้',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Detail View
  if (selectedEvent) {
    const st = STATUS_LABELS[selectedEvent.status] || STATUS_LABELS.draft;
    const isOwnerOrAdmin =
      hasAnyRole(['admin']) ||
      (profile && selectedEvent.primaryOrganizerId === profile.id);
    const hasImgError = imgErrors[selectedEvent.id];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setSelectedEventId(null)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-[#25277A]/80 dark:backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] shadow-sm transition-all duration-200 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#00B5E2]" />
            กลับไปหน้ารายการกิจกรรม
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canOperate && (
              <button
                type="button"
                onClick={() => onOpenOperations(selectedEvent.id)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-[#25277A]/80 dark:backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] shadow-sm transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#00B5E2]" />
                จัดการผู้เข้าร่วม / คิว / Certificate
              </button>
            )}
            {isOwnerOrAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => onEditEvent(selectedEvent)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-[#25277A]/80 dark:backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] shadow-sm transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#00B5E2]" />
                  แก้ไขกิจกรรม
                </button>
                {selectedEvent.status === 'draft' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSubmitForApproval(selectedEvent.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/40 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 text-[#00B5E2]" />
                    ส่งขออนุมัติจัดกิจกรรม
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left 2 columns: Event Information */}
          <div className="lg:col-span-2 aurora-glass rounded-3xl overflow-hidden">
            <div className="aspect-video w-full bg-[#E6F8FD]/60 dark:bg-[#25277A] relative overflow-hidden">
              {selectedEvent.coverImageUrl && !hasImgError ? (
                <img
                  src={selectedEvent.coverImageUrl}
                  alt={selectedEvent.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImgErrors((p) => ({ ...p, [selectedEvent.id]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#00B5E2]/20 via-[#00B5E2]/8 to-[#2E3192]/15 text-[#1F2937] dark:text-[#FFFFFF] p-6 text-center">
                  <Calendar className="w-10 h-10 mb-2 text-[#00B5E2]" />
                  <p className="text-sm font-medium">{selectedEvent.title}</p>
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#1F2937]/70 dark:text-white/75 mb-2">
                  <span className="font-mono font-medium text-[#2E3192] dark:text-[#00B5E2]">
                    {selectedEvent.code}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {CATEGORY_LABELS[selectedEvent.category] ||
                      selectedEvent.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-medium ${st.textClass}`}>
                    {st.label}
                  </span>
                </div>
                <h1 className="text-2xl font-bold text-[#2E3192] dark:text-[#FFFFFF] leading-snug">
                  {selectedEvent.title}
                </h1>
                {selectedEvent.subtitle && (
                  <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-1.5">
                    {selectedEvent.subtitle}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-[#00B5E2]/25 dark:border-white/[0.14] text-sm">
                <div className="flex items-start gap-3">
                  <Calendar className="w-4 h-4 text-[#00B5E2] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#1F2937]/70 dark:text-white/75">
                      วันและเวลาจัดกิจกรรม
                    </p>
                    <p className="font-medium text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-0.5">
                      {formatThaiTimeRange(
                        selectedEvent.startAt,
                        selectedEvent.endAt
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-[#00B5E2] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#1F2937]/70 dark:text-white/75">
                      สถานที่
                    </p>
                    <p className="font-medium text-[#1F2937] dark:text-[#FFFFFF] mt-0.5">
                      {selectedEvent.location}
                      {selectedEvent.room ? ` · ${selectedEvent.room}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Users className="w-4 h-4 text-[#00B5E2] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#1F2937]/70 dark:text-white/75">
                      จำนวนรับและสถานะที่นั่ง
                    </p>
                    <p className="font-medium text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-0.5">
                      ลงทะเบียนแล้ว {selectedEvent.stats.registeredCount} /{' '}
                      {selectedEvent.maxCapacity} ที่นั่ง (ว่าง{' '}
                      {selectedEvent.stats.remainingSeats})
                      {selectedEvent.stats.waitingListCount > 0 &&
                        ` · คิวสำรอง ${selectedEvent.stats.waitingListCount} คน`}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Award className="w-4 h-4 text-[#00B5E2] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#1F2937]/70 dark:text-white/75">
                      เงื่อนไขใบรับรอง (Certificate)
                    </p>
                    <p className="font-medium text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-0.5">
                      {selectedEvent.certEnabled
                        ? `เข้าร่วมอย่างน้อย ${selectedEvent.certMinPercent}% หรือ ${formatMinutes(selectedEvent.certMinMinutes)}`
                        : 'ไม่มีการออกใบรับรองสำหรับกิจกรรมนี้'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                  รายละเอียดกิจกรรม
                </h3>
                <p className="text-sm text-[#1F2937] dark:text-white/85 leading-relaxed whitespace-pre-line">
                  {selectedEvent.description}
                </p>
              </div>

              {selectedEvent.eligibilityCriteria && (
                <div className="space-y-1.5 pt-2">
                  <h3 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                    คุณสมบัติผู้สมัคร
                  </h3>
                  <p className="text-sm text-[#1F2937] dark:text-white/85">
                    {selectedEvent.eligibilityCriteria}
                  </p>
                </div>
              )}

              {selectedEvent.speakers.length > 0 && (
                <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.14] space-y-3">
                  <h3 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                    วิทยากรประจำกิจกรรม ({selectedEvent.speakers.length})
                  </h3>
                  <div className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.10]">
                    {selectedEvent.speakers.map((sp, i) => (
                      <div key={sp.id || i} className="py-3 first:pt-0 last:pb-0">
                        <p className="text-sm font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                          {sp.speakerName}
                        </p>
                        <p className="text-xs text-[#1F2937]/70 dark:text-white/75 mt-0.5">
                          {[sp.speakerTitle, sp.organization]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {sp.topic && (
                          <p className="text-xs text-[#2E3192] dark:text-[#00B5E2] font-medium mt-1">
                            หัวข้อ: {sp.topic}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.14] flex flex-wrap items-center justify-between gap-2 text-xs text-[#1F2937]/70 dark:text-white/75">
                <span>
                  Primary Organizer:{' '}
                  <strong className="text-[#2E3192] dark:text-[#FFFFFF]">
                    {selectedEvent.primaryOrganizer?.fullName || 'ไม่ระบุ'}
                  </strong>
                </span>
                <span>
                  รูปแบบ Waiting List:{' '}
                  {selectedEvent.waitingListMode === 'auto_fifo'
                    ? 'เลื่อนคิวอัตโนมัติ (FIFO)'
                    : 'เจ้าหน้าที่ตรวจสอบและอนุมัติเลื่อนคิว'}
                </span>
              </div>

              {/* Scannable Event QR Code Box */}
              <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.14] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                    <QrCode className="w-4 h-4 text-[#00B5E2]" />
                    <span>QR Code กิจกรรม (สำหรับสแกนเช็กอิน / แชร์กิจกรรม)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEventQr((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD]/80 dark:bg-white/[0.10] border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] transition-colors cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#00B5E2]" />
                    {showEventQr ? 'ซ่อน QR กิจกรรม' : 'แสดง QR กิจกรรม'}
                  </button>
                </div>

                {showEventQr && (
                  <div className="p-4 rounded-2xl bg-[#E6F8FD]/50 dark:bg-white/[0.06] border border-[#00B5E2]/25 flex flex-col items-center">
                    <QrCodeCanvas
                      value={buildEventQrValue(selectedEvent.code)}
                      size={168}
                      label={`${selectedEvent.code} · สแกนเพื่อเปิดกิจกรรมหรือเช็กอิน`}
                      downloadFilename={`${selectedEvent.code}-EVENT-QR.png`}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right column: Registration / Status / My QR */}
          <div className="aurora-glass rounded-3xl p-6 space-y-5">
            <h2 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF]">
              ลงทะเบียนเข้าร่วมกิจกรรม
            </h2>

            {feedback && (
              <div
                className={`p-3.5 rounded-2xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {!firebaseUser ? (
              <div className="space-y-4">
                <UniversitySignInActions layout="column" />
              </div>
            ) : selectedEvent.myRegistration ? (
              <div className="space-y-5">
                <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl text-xs text-emerald-800 dark:text-emerald-300">
                  <p className="font-semibold flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" />
                    คุณลงทะเบียนกิจกรรมนี้แล้ว
                  </p>
                  <p className="mt-1 tabular-nums">
                    ประเภท: {selectedEvent.myRegistration.registrationType} ·
                    เวลาสะสม:{' '}
                    {formatMinutes(
                      selectedEvent.myRegistration.totalAttendedMinutes
                    )}
                  </p>
                </div>

                <div className="pt-2">
                  <p className="text-xs font-medium text-[#1F2937] dark:text-white/85 text-center mb-3 flex items-center justify-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-[#00B5E2]" />
                    QR Code สำหรับ Check-in / Check-out หน้างาน
                  </p>
                  <QrCodeCanvas
                    value={selectedEvent.myRegistration.qrToken}
                    size={180}
                    label={selectedEvent.myRegistration.fullName}
                    downloadFilename={`${selectedEvent.code}-QR.png`}
                  />
                </div>

                {selectedEvent.myRegistration.status === 'confirmed' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      handleCancelMyRegistration(
                        selectedEvent.myRegistration!.id
                      )
                    }
                    className="w-full py-2.5 px-4 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-full hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors cursor-pointer"
                  >
                    ยกเลิกการลงทะเบียนของฉัน
                  </button>
                )}
              </div>
            ) : selectedEvent.myWaitlist ? (
              <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl space-y-2 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  คุณอยู่ในคิวสำรอง (Waiting List)
                </p>
                <p className="tabular-nums">
                  ลำดับคิวปัจจุบัน:{' '}
                  <strong>#{selectedEvent.myWaitlist.queuePosition}</strong>
                </p>
                <p className="text-amber-800 dark:text-amber-300/90">
                  เมื่อมีผู้สละสิทธิ์หรือที่นั่งว่าง ระบบหรือเจ้าหน้าที่จะแจ้งเตือนเมื่อคุณได้รับการเลื่อนสิทธิ์
                </p>
              </div>
            ) : !['published', 'ongoing'].includes(selectedEvent.status) ? (
              <div className="p-4 bg-[#E6F8FD]/50 dark:bg-white/[0.08] border border-[#00B5E2]/25 dark:border-white/[0.14] rounded-2xl text-xs text-[#1F2937] dark:text-white/85">
                กิจกรรมนี้มีสถานะ "{st.label}" ยังไม่เปิดรับลงทะเบียนในขณะนี้
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                {selectedEvent.stats.isFull && (
                  <div className="p-3.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl text-xs text-amber-900 dark:text-amber-200">
                    ขณะนี้ที่นั่งเต็ม ({selectedEvent.stats.registeredCount}/
                    {selectedEvent.maxCapacity}) แล้ว
                    การส่งแบบฟอร์มจะนำคุณเข้าสู่{' '}
                    <strong>Waiting List</strong> ตามลำดับเวลา
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1.5">
                    อีเมล / บัญชี Microsoft ที่ใช้สมัคร
                  </label>
                  <input
                    type="text"
                    disabled
                    value={profile?.email || firebaseUser?.email || ''}
                    className="w-full px-3.5 py-2 text-xs bg-[#E6F8FD]/50 dark:bg-white/[0.08] border border-[#00B5E2]/25 dark:border-white/[0.14] text-[#1F2937]/75 dark:text-white/80 rounded-2xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1.5">
                    ชื่อ-นามสกุล *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1.5">
                      รหัสนิสิต / บุคลากร
                    </label>
                    <input
                      type="text"
                      value={studentOrStaffId}
                      onChange={(e) => setStudentOrStaffId(e.target.value)}
                      placeholder="เช่น 66010xxx"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1.5">
                      เบอร์โทรศัพท์
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08x-xxx-xxxx"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1.5">
                    คณะ / หน่วยงาน *
                  </label>
                  <input
                    type="text"
                    required
                    value={faculty}
                    onChange={(e) => setFaculty(e.target.value)}
                    placeholder="เช่น คณะเทคโนโลยีสารสนเทศ"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                  />
                </div>

                {/* Dynamic Organizer Custom Fields (FR02) */}
                {selectedEvent.formFields.map((field) => (
                  <div key={field.fieldKey}>
                    {field.fieldType === 'checkbox' ? (
                      <label className="flex items-start gap-2.5 text-xs text-[#1F2937] dark:text-white/90 cursor-pointer">
                        <input
                          type="checkbox"
                          required={field.isRequired}
                          checked={Boolean(customAnswers[field.fieldKey])}
                          onChange={(e) =>
                            setCustomAnswers((prev) => ({
                              ...prev,
                              [field.fieldKey]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
                        />
                        <span>
                          {field.label}
                          {field.isRequired && ' *'}
                        </span>
                      </label>
                    ) : (
                      <>
                        <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1.5">
                          {field.label}
                          {field.isRequired && ' *'}
                        </label>
                        {field.fieldType === 'select' ? (
                          <select
                            required={field.isRequired}
                            value={String(customAnswers[field.fieldKey] || '')}
                            onChange={(e) =>
                              setCustomAnswers((prev) => ({
                                ...prev,
                                [field.fieldKey]: e.target.value,
                              }))
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                          >
                            <option value="">-- เลือกคำตอบ --</option>
                            {(field.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : field.fieldType === 'textarea' ? (
                          <textarea
                            required={field.isRequired}
                            rows={3}
                            value={String(customAnswers[field.fieldKey] || '')}
                            onChange={(e) =>
                              setCustomAnswers((prev) => ({
                                ...prev,
                                [field.fieldKey]: e.target.value,
                              }))
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                          />
                        ) : (
                          <input
                            type={field.fieldType === 'number' ? 'number' : 'text'}
                            required={field.isRequired}
                            value={String(customAnswers[field.fieldKey] || '')}
                            onChange={(e) =>
                              setCustomAnswers((prev) => ({
                                ...prev,
                                [field.fieldKey]: e.target.value,
                              }))
                            }
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                          />
                        )}
                      </>
                    )}
                  </div>
                ))}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] active:scale-[0.98] disabled:opacity-60 transition-all duration-200 cursor-pointer"
                >
                  {submitting
                    ? 'กำลังบันทึกข้อมูล...'
                    : selectedEvent.stats.isFull
                      ? 'ลงชื่อเข้าคิวสำรอง (Waiting List)'
                      : 'ยืนยันการลงทะเบียน'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Event List View
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            กิจกรรมและเวิร์กช็อปภายในมหาวิทยาลัย
          </h1>
          <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
            เลือกดูกิจกรรมที่เปิดรับสมัคร ตรวจสอบที่นั่งว่าง และลงทะเบียนเพื่อรับ QR Code ประจำตัว
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={onCreateEvent}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#00B5E2]" />
            สร้างกิจกรรมใหม่
          </button>
        )}
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 aurora-glass p-4 rounded-3xl">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#00B5E2] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อกิจกรรม รหัส หรือสถานที่..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] placeholder:text-slate-400 rounded-full focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#E6F8FD]/70 dark:bg-[#2E3192]/50 rounded-2xl overflow-x-auto">
            {[
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'workshop', label: 'เวิร์กช็อป' },
              { id: 'seminar', label: 'สัมมนา' },
              { id: 'symposium', label: 'มหกรรมวิจัย' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                    : 'text-[#1F2937] dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {canManage && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
            >
              <option value="all">ทุกสถานะ</option>
              <option value="published">เปิดรับลงทะเบียน</option>
              <option value="ongoing">กำลังจัดกิจกรรม</option>
              <option value="pending_approval">รออนุมัติ</option>
              <option value="draft">ฉบับร่าง</option>
              <option value="completed">เสร็จสิ้น</option>
            </select>
          )}
        </div>
      </div>

      {/* Event Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="aurora-glass rounded-3xl overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-[#E6F8FD] dark:bg-white/[0.08]" />
              <div className="p-5 space-y-3">
                <div className="h-3 bg-[#00B5E2]/20 dark:bg-white/[0.08] rounded-full w-1/3" />
                <div className="h-5 bg-[#00B5E2]/20 dark:bg-white/[0.08] rounded-full w-4/5" />
                <div className="h-3 bg-[#00B5E2]/20 dark:bg-white/[0.08] rounded-full w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="aurora-glass rounded-3xl p-12 text-center space-y-3">
          <Calendar className="w-10 h-10 text-[#00B5E2] mx-auto" />
          <p className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
            ไม่พบกิจกรรมที่ตรงกับเงื่อนไขการค้นหา
          </p>
          <p className="text-xs text-[#1F2937]/75 dark:text-white/75">
            ลองเปลี่ยนคำค้นหาหรือตัวกรองหมวดหมู่กิจกรรม
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredEvents.map((evt) => {
            const st = STATUS_LABELS[evt.status] || STATUS_LABELS.draft;
            const ratio = Math.min(
              100,
              Math.round((evt.stats.registeredCount / evt.maxCapacity) * 100)
            );
            const hasImgError = imgErrors[evt.id];

            return (
              <article
                key={evt.id}
                onClick={() => openDetail(evt)}
                className="group aurora-glass rounded-3xl overflow-hidden hover:border-[#00B5E2] hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 flex flex-col cursor-pointer"
              >
                <div className="aspect-video w-full bg-[#E6F8FD]/60 dark:bg-[#25277A] overflow-hidden relative">
                  {evt.coverImageUrl && !hasImgError ? (
                    <img
                      src={evt.coverImageUrl}
                      alt={evt.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgErrors((p) => ({ ...p, [evt.id]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#00B5E2]/20 via-[#00B5E2]/8 to-[#2E3192]/15 text-[#1F2937] dark:text-[#FFFFFF] p-4 text-center">
                      <Calendar className="w-8 h-8 mb-1.5 text-[#00B5E2]" />
                      <span className="text-xs font-medium line-clamp-1">
                        {evt.title}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-[#1F2937]/70 dark:text-white/75">
                      <span className="font-mono">{evt.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABELS[evt.category] || evt.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${st.textClass}`}>
                        {st.label}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF] leading-snug group-hover:text-[#00B5E2] transition-colors line-clamp-2">
                      {evt.title}
                    </h3>

                    <div className="space-y-1 text-xs text-[#1F2937]/80 dark:text-white/80 pt-1">
                      <p className="flex items-center gap-1.5 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-[#00B5E2] shrink-0" />
                        <span className="truncate">
                          {formatThaiTimeRange(evt.startAt, evt.endAt)}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#00B5E2] shrink-0" />
                        <span className="truncate">{evt.location}</span>
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#00B5E2]/20 dark:border-white/[0.12] space-y-2">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-[#1F2937]/80 dark:text-white/80">
                        ผู้สมัคร{' '}
                        <strong className="text-[#2E3192] dark:text-[#FFFFFF]">
                          {evt.stats.registeredCount}
                        </strong>{' '}
                        / {evt.maxCapacity}
                      </span>
                      {evt.myRegistration ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          ลงทะเบียนแล้ว
                        </span>
                      ) : evt.myWaitlist ? (
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          คิวสำรอง #{evt.myWaitlist.queuePosition}
                        </span>
                      ) : evt.stats.isFull ? (
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          เต็ม · เปิด Waiting List ({evt.stats.waitingListCount})
                        </span>
                      ) : (
                        <span className="font-semibold text-[#2E3192] dark:text-[#00B5E2]">
                          ว่าง {evt.stats.remainingSeats} ที่นั่ง
                        </span>
                      )}
                    </div>
                    <div className="w-full h-1.5 bg-[#00B5E2]/15 dark:bg-white/[0.12] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          evt.stats.isFull
                            ? 'bg-amber-500'
                            : 'bg-gradient-to-r from-[#2E3192] to-[#00B5E2]'
                        }`}
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
