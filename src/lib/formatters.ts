export const CATEGORY_LABELS: Record<string, string> = {
  workshop: 'เวิร์กช็อปปฏิบัติการ',
  seminar: 'สัมมนาวิชาการ',
  symposium: 'มหกรรมวิจัย',
  training: 'อบรมทักษะ',
  orientation: 'ปฐมนิเทศ',
};

export const STATUS_LABELS: Record<
  string,
  { label: string; textClass: string; bgClass: string }
> = {
  draft: {
    label: 'ฉบับร่าง',
    textClass: 'text-slate-600 dark:text-slate-400',
    bgClass: 'bg-slate-100 dark:bg-slate-800',
  },
  pending_approval: {
    label: 'รออนุมัติ',
    textClass: 'text-amber-700 dark:text-amber-400',
    bgClass: 'bg-amber-50 dark:bg-amber-950/50',
  },
  approved: {
    label: 'อนุมัติแล้ว (รอเผยแพร่)',
    textClass: 'text-[#2E3192] dark:text-[#00B5E2]',
    bgClass: 'bg-[#00B5E2]/12 dark:bg-[#00B5E2]/20',
  },
  published: {
    label: 'เปิดรับลงทะเบียน',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
  },
  ongoing: {
    label: 'กำลังจัดกิจกรรม',
    textClass: 'text-[#2E3192] dark:text-[#00B5E2]',
    bgClass: 'bg-[#00B5E2]/12 dark:bg-[#00B5E2]/20',
  },
  completed: {
    label: 'เสร็จสิ้นแล้ว',
    textClass: 'text-slate-700 dark:text-slate-300',
    bgClass: 'bg-slate-100 dark:bg-slate-800',
  },
  cancelled: {
    label: 'ยกเลิก',
    textClass: 'text-rose-700 dark:text-rose-400',
    bgClass: 'bg-rose-50 dark:bg-rose-950/50',
  },
  rejected: {
    label: 'ไม่อนุมัติ',
    textClass: 'text-rose-700 dark:text-rose-400',
    bgClass: 'bg-rose-50 dark:bg-rose-950/50',
  },
};

export const REG_STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  confirmed: {
    label: 'ยืนยันสิทธิ์แล้ว',
    tone: 'text-[#2E3192] dark:text-[#00B5E2]',
  },
  checked_in: {
    label: 'อยู่ภายในงาน (Checked-in)',
    tone: 'text-emerald-700 dark:text-emerald-400',
  },
  checked_out: {
    label: 'เช็กเอาต์แล้ว',
    tone: 'text-slate-700 dark:text-slate-300',
  },
  no_show: {
    label: 'ไม่มาเข้าร่วม (No-show)',
    tone: 'text-rose-700 dark:text-rose-400',
  },
  cancelled: {
    label: 'ยกเลิกสิทธิ์',
    tone: 'text-slate-400 dark:text-slate-500',
  },
};

export const ROLE_LABELS: Record<string, string> = {
  participant: 'ผู้เข้าร่วม',
  organizer: 'ผู้จัดกิจกรรม',
  staff: 'เจ้าหน้าที่หน้างาน',
  speaker: 'วิทยากร',
  approver: 'ผู้อนุมัติ',
  admin: 'ผู้ดูแลระบบ',
};

export function formatThaiDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatThaiDate(iso: string | Date | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatThaiTimeRange(
  startIso: string | Date,
  endIso: string | Date
): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return '-';
  const datePart = s.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const sTime = s.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const eTime = e.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} · ${sTime}–${eTime} น.`;
}

export function formatMinutes(mins: number): string {
  if (!mins || mins <= 0) return '0 นาที';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} นาที`;
  if (m === 0) return `${h} ชม.`;
  return `${h} ชม. ${m} นาที`;
}
