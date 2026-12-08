import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  EventItem,
  EventSpeaker,
  RegistrationFormField,
} from '../types';

const COVER_PRESETS = [
  {
    label: 'ห้องปฏิบัติการ AI & Data Lab',
    url: '/src/assets/images/workshop_ai_lab_1794832824361.jpg',
  },
  {
    label: 'หอประชุมสัมมนาวิชาการ',
    url: '/src/assets/images/seminar_main_auditorium_1794832824989.jpg',
  },
  {
    label: 'เวิร์กช็อป Design Thinking',
    url: '/src/assets/images/workshop_design_thinking_1794832825729.jpg',
  },
  {
    label: 'มหกรรมวิจัยหอสมุดกลาง',
    url: '/src/assets/images/campus_research_symposium_1794832826316.jpg',
  },
];

interface EventFormModalProps {
  editingEvent: EventItem | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

function toLocalInputValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3 * 86400000);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const EventFormModal: React.FC<EventFormModalProps> = ({
  editingEvent,
  onClose,
  onSaved,
}) => {
  const { apiFetch, profile } = useAuth();

  const [title, setTitle] = useState(editingEvent?.title || '');
  const [subtitle, setSubtitle] = useState(editingEvent?.subtitle || '');
  const [description, setDescription] = useState(editingEvent?.description || '');
  const [category, setCategory] = useState(editingEvent?.category || 'workshop');
  const [coverImageUrl, setCoverImageUrl] = useState(
    editingEvent?.coverImageUrl || COVER_PRESETS[0].url
  );
  const [location, setLocation] = useState(editingEvent?.location || '');
  const [room, setRoom] = useState(editingEvent?.room || '');
  const [startAt, setStartAt] = useState(
    toLocalInputValue(editingEvent?.startAt)
  );
  const [endAt, setEndAt] = useState(
    editingEvent?.endAt
      ? toLocalInputValue(editingEvent.endAt)
      : toLocalInputValue(
          new Date(Date.now() + 3 * 86400000 + 3 * 3600000).toISOString()
        )
  );
  const [maxCapacity, setMaxCapacity] = useState(
    editingEvent?.maxCapacity || 40
  );
  const [eligibilityCriteria, setEligibilityCriteria] = useState(
    editingEvent?.eligibilityCriteria || ''
  );
  const [allowWalkIn, setAllowWalkIn] = useState(
    editingEvent?.allowWalkIn ?? true
  );
  const [waitingListMode, setWaitingListMode] = useState<
    'manual_staff' | 'auto_fifo'
  >(editingEvent?.waitingListMode || 'manual_staff');
  const [certEnabled, setCertEnabled] = useState(
    editingEvent?.certEnabled ?? true
  );
  const [certMinMinutes, setCertMinMinutes] = useState(
    editingEvent?.certMinMinutes || 60
  );
  const [certMinPercent, setCertMinPercent] = useState(
    editingEvent?.certMinPercent || 80
  );

  const [speakers, setSpeakers] = useState<EventSpeaker[]>(
    editingEvent?.speakers || []
  );
  const [formFields, setFormFields] = useState<RegistrationFormField[]>(
    editingEvent?.formFields || []
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addSpeaker = () => {
    setSpeakers((prev) => [
      ...prev,
      { speakerName: '', speakerTitle: '', organization: '', topic: '' },
    ]);
  };

  const addFormField = () => {
    setFormFields((prev) => [
      ...prev,
      {
        fieldKey: `field_${prev.length + 1}_${Date.now().toString(36)}`,
        label: '',
        fieldType: 'text',
        options: [],
        isRequired: false,
      },
    ]);
  };

  const handleSubmit = async (submitForApproval: boolean) => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title,
        subtitle,
        description,
        category,
        coverImageUrl,
        location,
        room,
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
        maxCapacity: Number(maxCapacity),
        eligibilityCriteria,
        allowWalkIn,
        waitingListMode,
        certEnabled,
        certMinMinutes: Number(certMinMinutes),
        certMinPercent: Number(certMinPercent),
        submitForApproval,
        speakers,
        formFields,
      };

      if (editingEvent) {
        await apiFetch(`/api/events/${editingEvent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (submitForApproval && editingEvent.status === 'draft') {
          await apiFetch(`/api/events/${editingEvent.id}/submit-approval`, {
            method: 'POST',
          });
        }
      } else {
        await apiFetch('/api/events', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกกิจกรรมได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#25277A]/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#FFFFFF] dark:bg-[#25277A] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-3xl overflow-hidden my-6 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] bg-gradient-to-r from-[#00B5E2]/15 to-[#2E3192]/10 dark:from-[#00B5E2]/20 dark:to-[#2E3192]/40">
          <div>
            <h2 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF]">
              {editingEvent ? 'แก้ไขข้อมูลกิจกรรม' : 'สร้างกิจกรรม / เวิร์กช็อปใหม่'}
            </h2>
            <p className="text-xs text-[#1F2937]/70 dark:text-white/75 mt-0.5">
              Primary Organizer: {profile?.fullName} (กำหนดผู้รับผิดชอบหลัก 1 คนต่อกิจกรรม)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="p-1.5 text-[#1F2937]/65 dark:text-white/70 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl hover:bg-[#00B5E2]/15 dark:hover:bg-white/[0.10] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-xs text-rose-800 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Basic Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                ชื่อกิจกรรม / เวิร์กช็อป *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น อบรมเชิงปฏิบัติการ Data Analytics ด้วย Python"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                คำโปรยสั้น (Subtitle)
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                ประเภทกิจกรรม
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EventItem['category'])}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              >
                <option value="workshop">เวิร์กช็อปปฏิบัติการ (Workshop)</option>
                <option value="seminar">สัมมนาวิชาการ (Seminar)</option>
                <option value="symposium">มหกรรมวิจัย (Symposium)</option>
                <option value="training">อบรมทักษะ (Training)</option>
                <option value="orientation">ปฐมนิเทศ (Orientation)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                ภาพปกกิจกรรม
              </label>
              <select
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              >
                {COVER_PRESETS.map((p) => (
                  <option key={p.url} value={p.url}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                สถานที่ / อาคาร *
              </label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="เช่น อาคารเรียนรวม 1"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                ห้อง / โซน
              </label>
              <input
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="เช่น ห้อง 305 ชั้น 3"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                วัน-เวลาเริ่มต้น *
              </label>
              <input
                type="datetime-local"
                required
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                วัน-เวลาสิ้นสุด *
              </label>
              <input
                type="datetime-local"
                required
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                จำนวนผู้เข้าร่วมสูงสุด (ที่นั่ง) *
              </label>
              <input
                type="number"
                min={1}
                required
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                คุณสมบัติผู้สมัคร
              </label>
              <input
                type="text"
                value={eligibilityCriteria}
                onChange={(e) => setEligibilityCriteria(e.target.value)}
                placeholder="เช่น นิสิตระดับปริญญาตรีทุกคณะ"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                รายละเอียดกิจกรรม *
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>
          </div>

          {/* Operational & Certificate Rules */}
          <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.12] grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                นโยบาย Waiting List
              </label>
              <select
                value={waitingListMode}
                onChange={(e) =>
                  setWaitingListMode(
                    e.target.value as 'manual_staff' | 'auto_fifo'
                  )
                }
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              >
                <option value="manual_staff">เจ้าหน้าที่ตรวจสอบและเลื่อนคิว</option>
                <option value="auto_fifo">เลื่อนคิวอัตโนมัติ (FIFO)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                เวลาเข้าร่วมขั้นต่ำสำหรับ Certificate (นาที)
              </label>
              <input
                type="number"
                min={0}
                value={certMinMinutes}
                onChange={(e) => setCertMinMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                หรือสัดส่วนเวลาเข้าร่วม (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={certMinPercent}
                onChange={(e) => setCertMinPercent(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#1F2937] dark:text-white/85 cursor-pointer">
              <input
                type="checkbox"
                checked={allowWalkIn}
                onChange={(e) => setAllowWalkIn(e.target.checked)}
                className="rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
              />
              <span>อนุญาตให้เจ้าหน้าที่ลงทะเบียน Walk-in หน้างานได้</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-[#1F2937] dark:text-white/85 cursor-pointer">
              <input
                type="checkbox"
                checked={certEnabled}
                onChange={(e) => setCertEnabled(e.target.checked)}
                className="rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
              />
              <span>เปิดใช้งานการออก Certificate สำหรับกิจกรรมนี้</span>
            </label>
          </div>

          {/* Speakers Builder */}
          <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.12] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                วิทยากรประจำกิจกรรม (Speakers)
              </h3>
              <button
                type="button"
                onClick={addSpeaker}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] dark:hover:bg-[#00B5E2]/30 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#00B5E2]" />
                เพิ่มวิทยากร
              </button>
            </div>
            {speakers.map((sp, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3.5 bg-[#E6F8FD]/45 dark:bg-white/[0.08] border border-[#00B5E2]/25 dark:border-white/[0.12] rounded-2xl items-center"
              >
                <input
                  type="text"
                  placeholder="ชื่อวิทยากร *"
                  value={sp.speakerName}
                  onChange={(e) =>
                    setSpeakers((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, speakerName: e.target.value } : item
                      )
                    )
                  }
                  className="px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-xl bg-[#FFFFFF] dark:bg-white/[0.10] text-[#1F2937] dark:text-[#FFFFFF]"
                />
                <input
                  type="text"
                  placeholder="ตำแหน่ง / สังกัด"
                  value={sp.organization || ''}
                  onChange={(e) =>
                    setSpeakers((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, organization: e.target.value }
                          : item
                      )
                    )
                  }
                  className="px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-xl bg-[#FFFFFF] dark:bg-white/[0.10] text-[#1F2937] dark:text-[#FFFFFF]"
                />
                <input
                  type="text"
                  placeholder="หัวข้อบรรยาย"
                  value={sp.topic || ''}
                  onChange={(e) =>
                    setSpeakers((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, topic: e.target.value } : item
                      )
                    )
                  }
                  className="px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-xl bg-[#FFFFFF] dark:bg-white/[0.10] text-[#1F2937] dark:text-[#FFFFFF]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSpeakers((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ลบ
                </button>
              </div>
            ))}
          </div>

          {/* Registration Form Builder (FR02) */}
          <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.12] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                  แบบฟอร์มลงทะเบียนเพิ่มเติม (Custom Registration Form)
                </h3>
                <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
                  ระบบเก็บชื่อ อีเมล รหัสนิสิต คณะ และเบอร์โทรให้อัตโนมัติ สามารถเพิ่มคำถามเฉพาะกิจกรรมได้ที่นี่
                </p>
              </div>
              <button
                type="button"
                onClick={addFormField}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] dark:hover:bg-[#00B5E2]/30 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[#00B5E2]" />
                เพิ่มฟิลด์คำถาม
              </button>
            </div>

            {formFields.map((field, idx) => (
              <div
                key={field.fieldKey}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3.5 bg-[#E6F8FD]/45 dark:bg-white/[0.08] border border-[#00B5E2]/25 dark:border-white/[0.12] rounded-2xl items-center"
              >
                <input
                  type="text"
                  placeholder="คำถามที่แสดงในฟอร์ม"
                  value={field.label}
                  onChange={(e) =>
                    setFormFields((prev) =>
                      prev.map((f, i) =>
                        i === idx ? { ...f, label: e.target.value } : f
                      )
                    )
                  }
                  className="sm:col-span-5 px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-xl bg-[#FFFFFF] dark:bg-white/[0.10] text-[#1F2937] dark:text-[#FFFFFF]"
                />
                <select
                  value={field.fieldType}
                  onChange={(e) =>
                    setFormFields((prev) =>
                      prev.map((f, i) =>
                        i === idx
                          ? {
                              ...f,
                              fieldType: e.target.value as RegistrationFormField['fieldType'],
                            }
                          : f
                      )
                    )
                  }
                  className="sm:col-span-3 px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-xl bg-[#FFFFFF] dark:bg-[#2E3192] text-[#1F2937] dark:text-[#FFFFFF]"
                >
                  <option value="text">ข้อความสั้น</option>
                  <option value="textarea">ข้อความยาว</option>
                  <option value="select">ตัวเลือก (Dropdown)</option>
                  <option value="number">ตัวเลข</option>
                  <option value="checkbox">ช่องยืนยัน (Checkbox)</option>
                </select>
                {field.fieldType === 'select' ? (
                  <input
                    type="text"
                    placeholder="ตัวเลือกคั่นด้วย ,"
                    value={(field.options || []).join(',')}
                    onChange={(e) =>
                      setFormFields((prev) =>
                        prev.map((f, i) =>
                          i === idx
                            ? {
                                ...f,
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              }
                            : f
                        )
                      )
                    }
                    className="sm:col-span-2 px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-xl bg-[#FFFFFF] dark:bg-white/[0.10] text-[#1F2937] dark:text-[#FFFFFF]"
                  />
                ) : (
                  <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-[#1F2937] dark:text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.isRequired}
                      onChange={(e) =>
                        setFormFields((prev) =>
                          prev.map((f, i) =>
                            i === idx
                              ? { ...f, isRequired: e.target.checked }
                              : f
                          )
                        )
                      }
                      className="rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
                    />
                    <span>บังคับกรอก</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setFormFields((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ลบ
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#00B5E2]/25 dark:border-white/[0.12] bg-[#E6F8FD]/50 dark:bg-[#25277A]/90 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.08] border border-[#00B5E2]/40 dark:border-white/[0.15] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.12] cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(false)}
            className="px-4 py-2 text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/45 dark:border-white/[0.18] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.15] cursor-pointer"
          >
            {editingEvent ? 'บันทึกการแก้ไข' : 'บันทึกเป็นฉบับร่าง'}
          </button>
          {(!editingEvent || editingEvent.status === 'draft') && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit(true)}
              className="px-5 py-2 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] active:scale-[0.98] transition-all duration-200 cursor-pointer"
            >
              {saving ? 'กำลังบันทึก...' : 'บันทึกและส่งขออนุมัติ'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
