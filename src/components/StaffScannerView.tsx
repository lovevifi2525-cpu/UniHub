import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  LogIn,
  LogOut,
  QrCode,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { EventItem, RegistrationRecord } from '../types';
import { formatMinutes, formatThaiDateTime } from '../lib/formatters';
import {
  buildEventQrValue,
  decodeQrFromImageElement,
  detectQrInCanvas,
  parseQrInput,
} from '../lib/qr';
import { QrCodeCanvas } from './QrCodeCanvas';

interface StaffScannerViewProps {
  events: EventItem[];
  initialEventId?: number | null;
  onRefreshEvents: () => Promise<void>;
}

export const StaffScannerView: React.FC<StaffScannerViewProps> = ({
  events,
  initialEventId,
  onRefreshEvents,
}) => {
  const { apiFetch } = useAuth();
  const activeEvents = events.filter((e) =>
    ['published', 'ongoing', 'completed'].includes(e.status)
  );
  const [selectedEventId, setSelectedEventId] = useState<number>(
    initialEventId || activeEvents[0]?.id || events[0]?.id || 0
  );
  const [scanMode, setScanMode] = useState<'auto' | 'check_in' | 'check_out'>(
    'auto'
  );
  const [manualToken, setManualToken] = useState('');
  const [scanResult, setScanResult] = useState<{
    ok: boolean;
    message: string;
    registration?: RegistrationRecord;
  } | null>(null);
  const [scanning, setScanning] = useState(false);

  // Camera QR states
  const [cameraActive, setCameraActive] = useState(false);
  const [showEventQr, setShowEventQr] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ token: string; time: number }>({
    token: '',
    time: 0,
  });

  // Event roster for desk lookup
  const [roster, setRoster] = useState<RegistrationRecord[]>([]);
  const [rosterSearch, setRosterSearch] = useState('');

  // Walk-in form states (FR06)
  const [walkInName, setWalkInName] = useState('');
  const [walkInEmail, setWalkInEmail] = useState('');
  const [walkInId, setWalkInId] = useState('');
  const [walkInFaculty, setWalkInFaculty] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [allowOverCapacity, setAllowOverCapacity] = useState(false);
  const [walkInSubmitting, setWalkInSubmitting] = useState(false);

  const selectedEvent =
    events.find((e) => e.id === selectedEventId) || activeEvents[0] || null;

  const loadRoster = useCallback(async () => {
    if (!selectedEventId) return;
    try {
      const data = await apiFetch<{ registrations: RegistrationRecord[] }>(
        `/api/events/${selectedEventId}/attendance`
      );
      setRoster(data.registrations || []);
    } catch {
      setRoster([]);
    }
  }, [apiFetch, selectedEventId]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const submitScan = useCallback(
    async (
      rawInput: string,
      scanMethod: 'qr_camera' | 'qr_manual' | 'staff_desk' = 'qr_manual'
    ) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;
      const parsed = parseQrInput(trimmed);
      if (parsed.kind === 'event') {
        setScanResult({
          ok: false,
          message: `รหัส ${parsed.code} เป็น QR ของกิจกรรม (สำหรับผู้เข้าร่วมสแกนเช็กอินด้วยตนเอง) หากต้องการเช็กอินผู้เข้าร่วม กรุณาสแกนบัตร QR ผู้เข้าร่วม (UNIEVT-...)`,
        });
        return;
      }
      if (parsed.kind === 'certificate') {
        setScanResult({
          ok: false,
          message: `รหัส ${parsed.code} เป็น QR ของใบประกาศนียบัตร กรุณาใช้ปุ่ม "สแกน QR" เพื่อตรวจสอบใบประกาศนียบัตร`,
        });
        return;
      }

      const qrToken = parsed.code || trimmed;
      setScanning(true);
      try {
        const res = await apiFetch<{
          ok: boolean;
          message: string;
          registration: RegistrationRecord;
        }>('/api/attendance/scan', {
          method: 'POST',
          body: JSON.stringify({
            qrToken,
            eventId: selectedEventId || undefined,
            mode: scanMode,
            scanMethod,
          }),
        });
        setScanResult({
          ok: true,
          message: res.message,
          registration: res.registration,
        });
        setManualToken('');
        await Promise.all([loadRoster(), onRefreshEvents()]);
      } catch (err) {
        setScanResult({
          ok: false,
          message:
            err instanceof Error ? err.message : 'ไม่สามารถบันทึกการสแกนได้',
        });
      } finally {
        setScanning(false);
      }
    },
    [apiFetch, loadRoster, onRefreshEvents, scanMode, selectedEventId]
  );

  useEffect(() => {
    if (!cameraActive || !streamRef.current) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video) return;

    let cancelled = false;
    let busy = false;

    video.srcObject = stream;
    video.play().catch(() => {});

    const tick = async () => {
      if (cancelled) return;
      const v = videoRef.current;
      const canvas = canvasRef.current;
      if (
        v &&
        canvas &&
        !busy &&
        v.readyState >= v.HAVE_CURRENT_DATA &&
        v.videoWidth > 0 &&
        v.videoHeight > 0
      ) {
        busy = true;
        try {
          const maxW = 960;
          const scale = v.videoWidth > maxW ? maxW / v.videoWidth : 1;
          canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const code = await detectQrInCanvas(canvas, ctx);
            if (code && !cancelled) {
              const now = Date.now();
              if (
                code !== lastScannedRef.current.token ||
                now - lastScannedRef.current.time > 4000
              ) {
                lastScannedRef.current = { token: code, time: now };
                void submitScan(code, 'qr_camera');
              }
            }
          }
        } finally {
          busy = false;
        }
      }
      if (!cancelled) {
        rafRef.current = requestAnimationFrame(() => {
          void tick();
        });
      }
    };

    rafRef.current = requestAnimationFrame(() => {
      void tick();
    });

    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive, submitScan]);

  const startCamera = async () => {
    setScanResult(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setScanResult({
        ok: false,
        message:
          'เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง กรุณาอัปโหลดภาพ QR หรือกรอกรหัสด้วยตนเอง',
      });
      return;
    }
    try {
      stopCamera();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setScanResult({
        ok: false,
        message:
          'ไม่สามารถเปิดกล้องได้ (อาจไม่ได้รับอนุญาตหรือไม่มีอุปกรณ์กล้อง) กรุณาอัปโหลดภาพ QR หรือกรอกรหัสด้วยตนเอง',
      });
    }
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const decoded = await decodeQrFromImageElement(img);
        if (decoded) {
          void submitScan(decoded, 'qr_camera');
        } else {
          setScanResult({
            ok: false,
            message: 'ไม่พบ QR Code ในรูปภาพที่อัปโหลด',
          });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;
    setWalkInSubmitting(true);
    setScanResult(null);
    try {
      const res = await apiFetch<{ message: string; registration: RegistrationRecord }>(
        `/api/events/${selectedEventId}/walk-in`,
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: walkInName,
            email: walkInEmail,
            studentOrStaffId: walkInId,
            faculty: walkInFaculty,
            phone: walkInPhone,
            allowOverCapacity,
          }),
        }
      );
      setScanResult({
        ok: true,
        message: res.message,
        registration: res.registration,
      });
      setWalkInName('');
      setWalkInEmail('');
      setWalkInId('');
      setWalkInFaculty('');
      setWalkInPhone('');
      await Promise.all([loadRoster(), onRefreshEvents()]);
    } catch (err) {
      setScanResult({
        ok: false,
        message:
          err instanceof Error ? err.message : 'ไม่สามารถบันทึก Walk-in ได้',
      });
    } finally {
      setWalkInSubmitting(false);
    }
  };

  const filteredRoster = roster.filter((r) => {
    if (!rosterSearch.trim()) return true;
    const q = rosterSearch.toLowerCase();
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.studentOrStaffId || '').toLowerCase().includes(q) ||
      r.qrToken.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            จุดสแกน QR Code เช็กอิน–เช็กเอาต์ และ Walk-in หน้างาน
          </h1>
          <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
            รองรับการเข้า-ออกหลายครั้ง คำนวณเวลาเข้าร่วมจริงอัตโนมัติ และป้องกันการสแกนซ้ำผิดพลาด
          </p>
        </div>

        <select
          value={selectedEventId}
          onChange={(e) => setSelectedEventId(Number(e.target.value))}
          className="px-4 py-2.5 text-sm font-medium bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl shadow-sm max-w-md focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
        >
          {events.map((evt) => (
            <option key={evt.id} value={evt.id}>
              {evt.code} · {evt.title}
            </option>
          ))}
        </select>
      </div>

      {selectedEvent && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="aurora-glass rounded-3xl p-5">
            <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
              ลงทะเบียน / ความจุ
            </p>
            <p className="text-2xl font-bold text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-1">
              {selectedEvent.stats.registeredCount}{' '}
              <span className="text-sm font-normal text-[#1F2937]/65 dark:text-white/65">
                / {selectedEvent.maxCapacity}
              </span>
            </p>
          </div>
          <div className="aurora-glass rounded-3xl p-5">
            <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
              อยู่ภายในงานขณะนี้
            </p>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
              {selectedEvent.stats.currentlyInsideCount}
            </p>
          </div>
          <div className="aurora-glass rounded-3xl p-5">
            <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
              เข้าร่วมงานแล้วทั้งหมด
            </p>
            <p className="text-2xl font-bold text-[#2E3192] dark:text-[#00B5E2] tabular-nums mt-1">
              {selectedEvent.stats.checkedInCount}
            </p>
          </div>
          <div className="aurora-glass rounded-3xl p-5">
            <p className="text-xs text-[#1F2937]/70 dark:text-white/70">
              ที่นั่งคงเหลือ (Walk-in)
            </p>
            <p className="text-2xl font-bold text-[#1F2937] dark:text-[#FFFFFF] tabular-nums mt-1">
              {selectedEvent.stats.remainingSeats}
            </p>
          </div>
        </div>
      )}

      {scanResult && (
        <div
          className={`p-4 rounded-2xl border flex items-start gap-3 ${
            scanResult.ok
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-900 dark:text-rose-200'
          }`}
        >
          {scanResult.ok ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-700 dark:text-rose-400" />
          )}
          <div className="text-sm">
            <p className="font-semibold">{scanResult.message}</p>
            {scanResult.registration && (
              <p className="text-xs mt-1 tabular-nums opacity-85">
                รหัส QR: {scanResult.registration.qrToken} · สถานะ:{' '}
                {scanResult.registration.isCurrentlyInside
                  ? 'อยู่ภายในงาน'
                  : 'อยู่นอกงาน'}{' '}
                · เวลาสะสม:{' '}
                {formatMinutes(scanResult.registration.totalAttendedMinutes)}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: QR Scanner + Manual Entry */}
        <div className="lg:col-span-7 aurora-glass rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#00B5E2]" />
              สแกน QR Code ผู้เข้าร่วม
            </h2>

            <div className="flex items-center gap-1 p-1 bg-[#E6F8FD]/70 dark:bg-[#2E3192]/50 rounded-2xl">
              {[
                { id: 'auto', label: 'อัตโนมัติ (เข้า/ออก)' },
                { id: 'check_in', label: 'Check-in' },
                { id: 'check_out', label: 'Check-out' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    setScanMode(m.id as 'auto' | 'check_in' | 'check_out')
                  }
                  className={`px-3 py-1 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                    scanMode === m.id
                      ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                      : 'text-[#1F2937]/75 dark:text-white/75 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Camera / Image Scan Box */}
          <div className="border border-[#00B5E2]/30 dark:border-white/[0.15] rounded-2xl bg-[#E6F8FD]/40 dark:bg-white/[0.08] p-4 space-y-3">
            {cameraActive ? (
              <div className="space-y-3">
                <div className="aspect-video w-full bg-[#25277A] rounded-2xl overflow-hidden relative">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <canvas ref={canvasRef} className="hidden" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-[#FFFFFF] dark:bg-white/[0.08] border border-rose-200 dark:border-rose-500/30 rounded-full hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  ปิดกล้องสแกน
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  เปิดกล้องสแกน QR Code
                </button>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.08] border border-[#00B5E2]/40 dark:border-white/[0.15] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] transition-colors cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#00B5E2]" />
                  อัปโหลดภาพ QR Code
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleQrImageUpload}
                    className="hidden"
                  />
                </label>
                {selectedEvent && (
                  <button
                    type="button"
                    onClick={() => setShowEventQr((v) => !v)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.08] border border-[#00B5E2]/40 dark:border-white/[0.15] rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] transition-colors cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#00B5E2]" />
                    {showEventQr ? 'ซ่อน QR กิจกรรม' : 'แสดง QR กิจกรรม'}
                  </button>
                )}
              </div>
            )}

            {showEventQr && selectedEvent && (
              <div className="pt-3 border-t border-[#00B5E2]/25 dark:border-white/[0.12] flex flex-col items-center gap-2">
                <p className="text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] text-center">
                  QR สำหรับให้ผู้เข้าร่วมสแกนเช็กอินด้วยตนเอง: {selectedEvent.code}
                </p>
                <QrCodeCanvas
                  value={buildEventQrValue(selectedEvent.code)}
                  size={170}
                  label={selectedEvent.title}
                  downloadFilename={`${selectedEvent.code}-CHECKIN-QR.png`}
                />
              </div>
            )}
          </div>

          {/* Manual / USB Scanner Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitScan(manualToken, 'qr_manual');
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="กรอกหรือยิงบาร์โค้ดรหัส QR Token เช่น UNIEVT-EVT202601-PIM01"
              className="flex-1 px-4 py-2.5 text-sm font-mono bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-full focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
            />
            <button
              type="submit"
              disabled={scanning || !manualToken.trim()}
              className="px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-all duration-200"
            >
              {scanning ? 'กำลังตรวจสอบ...' : 'บันทึก Check-in / Out'}
            </button>
          </form>

          {/* Quick Desk Roster */}
          <div className="pt-4 border-t border-[#00B5E2]/25 dark:border-white/[0.12] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                รายชื่อผู้ลงทะเบียน ({roster.length})
              </h3>
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="ค้นหาชื่อ / รหัสนิสิต / QR..."
                className="px-3.5 py-1.5 text-xs bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-full w-56 focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
            </div>

            <div className="overflow-x-auto max-h-72 border border-[#00B5E2]/25 dark:border-white/[0.12] rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] sticky top-0 border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">ผู้เข้าร่วม</th>
                    <th className="py-2.5 px-3 font-semibold">สถานะ</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      เวลาสะสม
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      ดำเนินการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
                  {filteredRoster.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-6 text-center text-[#1F2937]/65 dark:text-white/65"
                      >
                        ไม่พบรายชื่อผู้ลงทะเบียน
                      </td>
                    </tr>
                  ) : (
                    filteredRoster.map((r) => (
                      <tr
                        key={r.id}
                        className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-[#1F2937] dark:text-[#FFFFFF]">
                            {r.fullName}
                          </p>
                          <p className="font-mono text-[11px] text-[#1F2937]/65 dark:text-white/65">
                            {r.qrToken}
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-medium ${
                              r.isCurrentlyInside
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#1F2937]/80 dark:text-white/80'
                            }`}
                          >
                            {r.isCurrentlyInside ? 'อยู่ภายในงาน' : r.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1F2937] dark:text-white/90">
                          {formatMinutes(r.totalAttendedMinutes)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            disabled={scanning}
                            onClick={() => submitScan(r.qrToken, 'staff_desk')}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-medium whitespace-nowrap cursor-pointer transition-colors ${
                              r.isCurrentlyInside
                                ? 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                                : 'text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-[#00B5E2]/20 border border-[#00B5E2]/40 hover:bg-[#D2F2FB] dark:hover:bg-[#00B5E2]/30'
                            }`}
                          >
                            {r.isCurrentlyInside ? (
                              <>
                                <LogOut className="w-3 h-3" />
                                Check-out
                              </>
                            ) : (
                              <>
                                <LogIn className="w-3 h-3" />
                                Check-in
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: Walk-in Registration Desk (FR06) */}
        <div className="lg:col-span-5 aurora-glass rounded-3xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#2E3192] dark:text-[#FFFFFF] flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#00B5E2]" />
              ลงทะเบียน Walk-in หน้างาน
            </h2>
            <p className="text-xs text-[#1F2937]/70 dark:text-white/75 mt-0.5">
              ตรวจสอบที่นั่งว่าง สร้าง QR Token และเช็กอินเข้างานให้ผู้เข้าร่วมทันที
            </p>
          </div>

          {selectedEvent && !selectedEvent.allowWalkIn ? (
            <div className="p-4 bg-[#E6F8FD]/50 dark:bg-white/[0.08] border border-[#00B5E2]/30 dark:border-white/[0.12] rounded-2xl text-xs text-[#1F2937]/80 dark:text-white/80">
              กิจกรรมนี้ปิดรับผู้เข้าร่วมแบบ Walk-in ตามการตั้งค่าของผู้จัดกิจกรรม
            </div>
          ) : (
            <form onSubmit={handleWalkIn} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                  ชื่อ-นามสกุล *
                </label>
                <input
                  type="text"
                  required
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                  อีเมลมหาวิทยาลัย *
                </label>
                <input
                  type="email"
                  required
                  value={walkInEmail}
                  onChange={(e) => setWalkInEmail(e.target.value)}
                  placeholder="name@university.ac.th"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                    รหัสนิสิต / บุคลากร
                  </label>
                  <input
                    type="text"
                    value={walkInId}
                    onChange={(e) => setWalkInId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                    เบอร์โทรศัพท์
                  </label>
                  <input
                    type="text"
                    value={walkInPhone}
                    onChange={(e) => setWalkInPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1F2937] dark:text-white/85 mb-1.5">
                  คณะ / หน่วยงาน
                </label>
                <input
                  type="text"
                  value={walkInFaculty}
                  onChange={(e) => setWalkInFaculty(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                />
              </div>

              {selectedEvent?.stats.isFull && (
                <label className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 p-3.5 rounded-2xl border border-amber-200 dark:border-amber-500/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowOverCapacity}
                    onChange={(e) => setAllowOverCapacity(e.target.checked)}
                    className="mt-0.5 rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
                  />
                  <span>
                    ที่นั่งเต็ม ({selectedEvent.stats.registeredCount}/
                    {selectedEvent.maxCapacity}) — ยืนยันรับ Walk-in เพิ่มกรณีพิเศษ
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={walkInSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] active:scale-[0.98] disabled:opacity-60 transition-all duration-200 cursor-pointer"
              >
                {walkInSubmitting
                  ? 'กำลังบันทึก...'
                  : 'ลงทะเบียน Walk-in และเช็กอินทันที'}
              </button>
            </form>
          )}

          {selectedEvent && roster.length > 0 && (
            <div className="pt-3 border-t border-[#00B5E2]/25 dark:border-white/[0.12] text-xs text-[#1F2937]/65 dark:text-white/65">
              อัปเดตล่าสุด: {formatThaiDateTime(new Date())}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
