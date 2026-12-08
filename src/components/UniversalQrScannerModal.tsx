import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  Camera,
  CameraOff,
  CheckCircle2,
  ExternalLink,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  RefreshCw,
  ScanLine,
  Ticket,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  AttendanceLogRecord,
  CertificateRecord,
  EventItem,
  RegistrationRecord,
} from '../types';
import {
  STATUS_LABELS,
  formatMinutes,
  formatThaiDateTime,
  formatThaiTimeRange,
} from '../lib/formatters';
import { decodeQrFromImageElement, detectQrInCanvas, parseQrInput } from '../lib/qr';
import { CertificatePreviewModal } from './CertificatePreviewModal';
import { UniversitySignInActions } from './UniversitySignInActions';

interface QrResolveResponse {
  kind: 'ticket' | 'event' | 'certificate';
  code: string;
  valid?: boolean;
  requiresAuth?: boolean;
  message?: string;
  canScanAttendance?: boolean;
  isOwner?: boolean;
  registration?: RegistrationRecord & { logs?: AttendanceLogRecord[] };
  event?: EventItem | null;
  certificate?: CertificateRecord;
}

interface UniversalQrScannerModalProps {
  isOpen: boolean;
  initialCode?: string | null;
  onClose: () => void;
  onNavigateToEvents: (eventId?: number) => void;
  onOpenMyQr: () => void;
  onOpenStaffScanner: () => void;
  onRefreshEvents: () => Promise<void>;
}

export const UniversalQrScannerModal: React.FC<UniversalQrScannerModalProps> = ({
  isOpen,
  initialCode,
  onClose,
  onNavigateToEvents,
  onOpenMyQr,
  onOpenStaffScanner,
  onRefreshEvents,
}) => {
  const { apiFetch, firebaseUser, profile, hasAnyRole } = useAuth();
  const [manualInput, setManualInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [acting, setActing] = useState(false);
  const [resolved, setResolved] = useState<QrResolveResponse | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [previewCert, setPreviewCert] = useState<{
    cert: CertificateRecord;
    eventTitle: string;
    eventDate?: string;
    organizerName?: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastCodeRef = useRef<{ code: string; time: number }>({
    code: '',
    time: 0,
  });
  const pendingAuthCodeRef = useRef<string | null>(null);

  const isStaffUser = hasAnyRole(['staff', 'organizer', 'admin']);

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

  const performStaffTicketScan = useCallback(
    async (
      qrToken: string,
      mode: 'auto' | 'check_in' | 'check_out' = 'auto',
      scanMethod: 'qr_camera' | 'qr_manual' = 'qr_camera'
    ) => {
      setActing(true);
      setActionBanner(null);
      try {
        const res = await apiFetch<{
          ok: boolean;
          message: string;
          registration: RegistrationRecord;
        }>('/api/attendance/scan', {
          method: 'POST',
          body: JSON.stringify({
            qrToken,
            mode,
            scanMethod,
          }),
        });
        setActionBanner({ ok: true, message: res.message });
        setResolved((prev) =>
          prev
            ? {
                ...prev,
                registration: {
                  ...prev.registration,
                  ...res.registration,
                },
              }
            : prev
        );
        await onRefreshEvents();
      } catch (err) {
        setActionBanner({
          ok: false,
          message:
            err instanceof Error ? err.message : 'ไม่สามารถบันทึกการสแกนได้',
        });
      } finally {
        setActing(false);
      }
    },
    [apiFetch, onRefreshEvents]
  );

  const resolveQrCode = useCallback(
    async (rawCode: string, source: 'camera' | 'manual' | 'url' = 'camera') => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      const parsed = parseQrInput(cleaned);
      const queryValue = parsed.raw || cleaned;

      setResolving(true);
      setActionBanner(null);
      try {
        const data = await apiFetch<QrResolveResponse>(
          `/api/qr/resolve?code=${encodeURIComponent(queryValue)}`
        );
        setResolved(data);
        setManualInput(data.code || parsed.code || cleaned);

        if (data.requiresAuth) {
          pendingAuthCodeRef.current = queryValue;
        } else {
          pendingAuthCodeRef.current = null;
        }

        // If staff/organizer/admin scans a participant ticket via camera or image,
        // automatically log attendance Check-in / Check-out in one tap!
        if (
          data.kind === 'ticket' &&
          data.canScanAttendance &&
          data.registration &&
          (source === 'camera' || source === 'url')
        ) {
          await performStaffTicketScan(
            data.registration.qrToken,
            'auto',
            'qr_camera'
          );
        }
      } catch (err) {
        setResolved(null);
        setActionBanner({
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'ไม่พบข้อมูลสำหรับ QR Code นี้ในระบบ',
        });
      } finally {
        setResolving(false);
      }
    },
    [apiFetch, performStaffTicketScan]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        'เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง กรุณาอัปโหลดรูปภาพ QR Code หรือกรอกรหัสด้านล่าง'
      );
      return;
    }

    stopCamera();
    try {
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
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'ไม่ได้รับอนุญาตให้ใช้กล้อง กรุณาอนุญาตสิทธิ์กล้องในเบราว์เซอร์ หรือใช้วิธีอัปโหลดภาพ / กรอกรหัส'
        );
      } else {
        setCameraError(
          'ไม่พบอุปกรณ์กล้องที่พร้อมใช้งาน กรุณาอัปโหลดภาพ QR Code หรือกรอกรหัสด้านล่าง'
        );
      }
      setCameraActive(false);
    }
  }, [stopCamera]);

  // Attach MediaStream & run scan loop after <video> mounts
  useEffect(() => {
    if (!isOpen || !cameraActive || !streamRef.current) return;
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
            const detected = await detectQrInCanvas(canvas, ctx);
            if (detected && !cancelled) {
              const now = Date.now();
              if (
                detected !== lastCodeRef.current.code ||
                now - lastCodeRef.current.time > 3500
              ) {
                lastCodeRef.current = { code: detected, time: now };
                stopCamera();
                void resolveQrCode(detected, 'camera');
                return;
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
  }, [isOpen, cameraActive, resolveQrCode, stopCamera]);

  // Open / close lifecycle
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCameraError(null);
      setResolved(null);
      setActionBanner(null);
      setManualInput('');
      setPreviewCert(null);
      pendingAuthCodeRef.current = null;
      return;
    }

    if (initialCode && initialCode.trim()) {
      setManualInput(initialCode.trim());
      void resolveQrCode(initialCode.trim(), 'url');
    } else {
      void startCamera();
    }
  }, [isOpen, initialCode, resolveQrCode, startCamera, stopCamera]);

  // Auto re-resolve if user signs in inside the modal
  useEffect(() => {
    if (isOpen && firebaseUser && pendingAuthCodeRef.current) {
      const code = pendingAuthCodeRef.current;
      pendingAuthCodeRef.current = null;
      void resolveQrCode(code, 'url');
    } else if (
      isOpen &&
      firebaseUser &&
      resolved?.kind === 'event' &&
      resolved.code
    ) {
      void resolveQrCode(resolved.code, 'manual');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionBanner(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const decoded = await decodeQrFromImageElement(img);
        if (decoded) {
          stopCamera();
          await resolveQrCode(decoded, 'camera');
        } else {
          setActionBanner({
            ok: false,
            message: 'ไม่พบ QR Code ในรูปภาพที่อัปโหลด กรุณาลองภาพที่ชัดขึ้นหรือกรอกรหัสโดยตรง',
          });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSelfCheckIn = async (
    eventId: number,
    mode: 'auto' | 'check_in' | 'check_out' = 'auto'
  ) => {
    setActing(true);
    setActionBanner(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        registration: RegistrationRecord;
      }>(`/api/events/${eventId}/self-checkin`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      setActionBanner({ ok: true, message: res.message });
      await Promise.all([
        onRefreshEvents(),
        resolved?.code ? resolveQrCode(resolved.code, 'manual') : Promise.resolve(),
      ]);
    } catch (err) {
      setActionBanner({
        ok: false,
        message:
          err instanceof Error ? err.message : 'ไม่สามารถเช็กอินได้',
      });
    } finally {
      setActing(false);
    }
  };

  const handleQuickRegister = async (event: EventItem) => {
    setActing(true);
    setActionBanner(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/events/${event.id}/register`,
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: profile?.fullName || firebaseUser?.displayName || 'ผู้เข้าร่วมกิจกรรม',
            studentOrStaffId: profile?.studentOrStaffId || '',
            faculty: profile?.faculty || '',
            phone: profile?.phone || '',
            customAnswers: {},
          }),
        }
      );
      setActionBanner({ ok: true, message: res.message });
      await Promise.all([
        onRefreshEvents(),
        resolveQrCode(event.code, 'manual'),
      ]);
    } catch (err) {
      setActionBanner({
        ok: false,
        message:
          err instanceof Error ? err.message : 'ไม่สามารถลงทะเบียนได้',
      });
    } finally {
      setActing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
        <div className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#25277A] border border-[#00B5E2]/40 rounded-3xl overflow-hidden shadow-2xl my-auto">
          {/* Header */}
          <div className="px-5 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] bg-gradient-to-r from-[#2E3192] to-[#25277A] text-[#FFFFFF] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[#00B5E2]/20 border border-[#00B5E2]/45 flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4 text-[#00B5E2]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold truncate">
                  สแกน QR Code
                </h2>
                <p className="text-[11px] text-white/75 truncate">
                  รองรับบัตรเข้างาน QR · QR กิจกรรม · ใบประกาศนียบัตร
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างสแกน QR"
              className="p-2 text-white/80 hover:text-[#FFFFFF] hover:bg-white/[0.12] rounded-full transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            {/* Camera Viewport */}
            {!resolved && (
              <div className="space-y-3">
                {cameraActive ? (
                  <div className="space-y-2.5">
                    <div className="relative aspect-[4/3] sm:aspect-video w-full bg-[#1E2068] rounded-2xl overflow-hidden border border-[#00B5E2]/40">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      <canvas ref={canvasRef} className="hidden" />
                      {/* Scan Reticle */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-3xl border-2 border-[#00B5E2] shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
                      </div>
                      <div className="pointer-events-none absolute bottom-3 inset-x-0 text-center">
                        <span className="inline-block px-3 py-1 rounded-full bg-black/60 text-white text-[11px] font-medium">
                          นำกรอบเล็งไปที่ QR Code เพื่อสแกนอัตโนมัติ
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 rounded-full hover:bg-rose-100 transition-colors cursor-pointer"
                      >
                        <CameraOff className="w-3.5 h-3.5" />
                        ปิดกล้อง
                      </button>
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD] dark:bg-white/[0.10] border border-[#00B5E2]/40 rounded-full hover:bg-[#D2F2FB] transition-colors cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#00B5E2]" />
                        อัปโหลดภาพ QR
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-[#E6F8FD]/55 dark:bg-white/[0.06] border border-[#00B5E2]/30 space-y-3">
                    {cameraError && (
                      <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 rounded-xl p-3">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                        <span>{cameraError}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] transition-all cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#00B5E2]" />
                        เปิดกล้องสแกน QR Code
                      </button>
                      <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/40 rounded-full hover:bg-[#E6F8FD] transition-colors cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#00B5E2]" />
                        อัปโหลดรูปภาพ QR
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Manual / Paste Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                stopCamera();
                void resolveQrCode(manualInput, 'manual');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="วางลิงก์ หรือพิมพ์รหัส UNIEVT-... / EVT-... / CERT-..."
                className="flex-1 min-w-0 px-3.5 py-2.5 text-xs sm:text-sm font-mono bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.20] text-[#1F2937] dark:text-[#FFFFFF] rounded-full focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
              />
              <button
                type="submit"
                disabled={resolving || !manualInput.trim()}
                className="px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-[#2E3192] hover:bg-[#25277A] border border-[#00B5E2]/45 rounded-full disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {resolving ? 'กำลังตรวจ...' : 'ตรวจสอบ'}
              </button>
            </form>

            {/* Feedback Banner */}
            {actionBanner && (
              <div
                className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs ${
                  actionBanner.ok
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-900 dark:text-rose-200'
                }`}
              >
                {actionBanner.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                )}
                <p className="font-medium leading-relaxed">{actionBanner.message}</p>
              </div>
            )}

            {/* Resolved Result Cards */}
            {resolved && (
              <div className="p-4 rounded-2xl border border-[#00B5E2]/35 bg-[#E6F8FD]/45 dark:bg-white/[0.08] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E3192] dark:text-[#00B5E2]">
                    {resolved.kind === 'ticket' && (
                      <>
                        <Ticket className="w-4 h-4" />
                        บัตรลงทะเบียนเข้าร่วมกิจกรรม
                      </>
                    )}
                    {resolved.kind === 'event' && (
                      <>
                        <Calendar className="w-4 h-4" />
                        QR Code ประจำกิจกรรม
                      </>
                    )}
                    {resolved.kind === 'certificate' && (
                      <>
                        <Award className="w-4 h-4" />
                        ตรวจสอบใบประกาศนียบัตร
                      </>
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      setResolved(null);
                      setActionBanner(null);
                      setManualInput('');
                      void startCamera();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.12] border border-[#00B5E2]/35 rounded-full hover:bg-[#E6F8FD] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3 text-[#00B5E2]" />
                    สแกนอันถัดไป
                  </button>
                </div>

                {/* Case 1: Requires Login for Ticket */}
                {resolved.requiresAuth && (
                  <div className="space-y-3">
                    <p className="text-xs text-[#1F2937] dark:text-white/85">
                      พบบัตรลงทะเบียนรหัส{' '}
                      <span className="font-mono font-semibold">{resolved.code}</span>{' '}
                      กรุณาเข้าสู่ระบบเพื่อดูข้อมูลบัตรหรือบันทึกเวลาเข้าร่วม
                    </p>
                    <UniversitySignInActions layout="column" />
                  </div>
                )}

                {/* Case 2: Ticket QR */}
                {resolved.kind === 'ticket' &&
                  !resolved.requiresAuth &&
                  resolved.registration && (
                    <div className="space-y-3">
                      <div className="bg-[#FFFFFF] dark:bg-[#1E2068]/70 rounded-2xl p-3.5 border border-[#00B5E2]/25 space-y-1.5 text-xs">
                        <p className="font-bold text-sm text-[#2E3192] dark:text-[#FFFFFF]">
                          {resolved.registration.fullName}
                        </p>
                        {resolved.event && (
                          <p className="text-[#1F2937]/80 dark:text-white/80">
                            กิจกรรม: {resolved.event.title} ({resolved.event.code})
                          </p>
                        )}
                        <p className="font-mono text-[11px] text-[#1F2937]/70 dark:text-white/70">
                          รหัสบัตร: {resolved.registration.qrToken}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 tabular-nums">
                          <span
                            className={`font-semibold ${
                              resolved.registration.isCurrentlyInside
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#2E3192] dark:text-[#00B5E2]'
                            }`}
                          >
                            สถานะ:{' '}
                            {resolved.registration.isCurrentlyInside
                              ? 'อยู่ภายในงาน'
                              : resolved.registration.status}
                          </span>
                          <span className="text-[#1F2937]/80 dark:text-white/80">
                            เวลาสะสม:{' '}
                            {formatMinutes(
                              resolved.registration.totalAttendedMinutes
                            )}
                          </span>
                        </div>
                      </div>

                      {resolved.canScanAttendance ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() =>
                              void performStaffTicketScan(
                                resolved.registration!.qrToken,
                                'check_in',
                                'qr_manual'
                              )
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-[#2E3192] hover:bg-[#25277A] rounded-full disabled:opacity-50 cursor-pointer"
                          >
                            <LogIn className="w-3.5 h-3.5 text-[#00B5E2]" />
                            Check-in
                          </button>
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() =>
                              void performStaffTicketScan(
                                resolved.registration!.qrToken,
                                'check_out',
                                'qr_manual'
                              )
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/35 rounded-full disabled:opacity-50 cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Check-out
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenMyQr();
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          เปิดดูบัตร QR และเวลาสะสมของฉัน
                        </button>
                      )}
                    </div>
                  )}

                {/* Case 3: Event QR */}
                {resolved.kind === 'event' && resolved.event && (
                  <div className="space-y-3">
                    <div className="bg-[#FFFFFF] dark:bg-[#1E2068]/70 rounded-2xl p-3.5 border border-[#00B5E2]/25 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#2E3192] dark:text-[#00B5E2]">
                          {resolved.event.code}
                        </span>
                        <span
                          className={`font-medium ${
                            (
                              STATUS_LABELS[resolved.event.status] ||
                              STATUS_LABELS.draft
                            ).textClass
                          }`}
                        >
                          {(
                            STATUS_LABELS[resolved.event.status] ||
                            STATUS_LABELS.draft
                          ).label}
                        </span>
                      </div>
                      <p className="font-bold text-sm text-[#1F2937] dark:text-[#FFFFFF]">
                        {resolved.event.title}
                      </p>
                      <p className="text-[#1F2937]/75 dark:text-white/75 flex items-center gap-1.5 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-[#00B5E2] shrink-0" />
                        {formatThaiTimeRange(
                          resolved.event.startAt,
                          resolved.event.endAt
                        )}
                      </p>
                      <p className="text-[#1F2937]/75 dark:text-white/75 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#00B5E2] shrink-0" />
                        {resolved.event.location}
                        {resolved.event.room ? ` · ${resolved.event.room}` : ''}
                      </p>
                    </div>

                    {!firebaseUser ? (
                      <div className="space-y-2.5">
                        <p className="text-xs text-[#1F2937] dark:text-white/85 font-medium">
                          เข้าสู่ระบบเพื่อลงทะเบียนหรือเช็กอินเข้างาน
                        </p>
                        <UniversitySignInActions layout="column" />
                      </div>
                    ) : resolved.event.myRegistration ? (
                      <div className="space-y-2.5">
                        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                          <span className="font-semibold flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 shrink-0" />
                            {resolved.event.myRegistration.isCurrentlyInside
                              ? 'อยู่ภายในงานขณะนี้'
                              : 'ลงทะเบียนแล้ว'}
                          </span>
                          <span className="tabular-nums">
                            สะสม{' '}
                            {formatMinutes(
                              resolved.event.myRegistration.totalAttendedMinutes
                            )}
                          </span>
                        </div>
                        {['published', 'ongoing'].includes(
                          resolved.event.status
                        ) && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() =>
                              void handleSelfCheckIn(resolved.event!.id, 'auto')
                            }
                            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-full cursor-pointer transition-all disabled:opacity-50 ${
                              resolved.event.myRegistration.isCurrentlyInside
                                ? 'text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/35'
                                : 'text-[#FFFFFF] aurora-pill-cta'
                            }`}
                          >
                            {resolved.event.myRegistration.isCurrentlyInside ? (
                              <>
                                <LogOut className="w-4 h-4" />
                                {acting
                                  ? 'กำลังบันทึก...'
                                  : 'เช็กเอาต์ออกงานตอนนี้'}
                              </>
                            ) : (
                              <>
                                <LogIn className="w-4 h-4" />
                                {acting
                                  ? 'กำลังเช็กอิน...'
                                  : 'เช็กอินเข้างานตอนนี้'}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    ) : ['published', 'ongoing'].includes(
                        resolved.event.status
                      ) ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        {!resolved.event.formFields.some((f) => f.isRequired) && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() =>
                              void handleQuickRegister(resolved.event!)
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full disabled:opacity-50 cursor-pointer"
                          >
                            {acting
                              ? 'กำลังลงทะเบียน...'
                              : resolved.event.stats.isFull
                                ? 'เข้าคิวสำรอง (Waiting List)'
                                : 'ลงทะเบียนกิจกรรมนี้ทันที'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const id = resolved.event?.id;
                            onClose();
                            onNavigateToEvents(id);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.12] border border-[#00B5E2]/40 rounded-full hover:bg-[#E6F8FD] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#00B5E2]" />
                          เปิดหน้าลงทะเบียน / รายละเอียด
                        </button>
                      </div>
                    ) : null}

                    {(resolved.event.myRegistration || !firebaseUser) && (
                      <button
                        type="button"
                        onClick={() => {
                          const id = resolved.event?.id;
                          onClose();
                          onNavigateToEvents(id);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 rounded-full hover:bg-[#E6F8FD] cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#00B5E2]" />
                        ดูรายละเอียดกิจกรรมเต็ม
                      </button>
                    )}
                  </div>
                )}

                {/* Case 4: Certificate QR */}
                {resolved.kind === 'certificate' && resolved.certificate && (
                  <div className="space-y-3">
                    <div className="bg-[#FFFFFF] dark:bg-[#1E2068]/70 rounded-2xl p-3.5 border border-emerald-200 dark:border-emerald-500/35 space-y-1.5 text-xs">
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ใบประกาศนียบัตรถูกต้องและออกโดยระบบมหาวิทยาลัย
                      </p>
                      <p className="font-bold text-sm text-[#1F2937] dark:text-[#FFFFFF] pt-0.5">
                        {resolved.certificate.recipientName}
                      </p>
                      {resolved.event && (
                        <p className="text-[#1F2937]/80 dark:text-white/80">
                          กิจกรรม: {resolved.event.title}
                        </p>
                      )}
                      <p className="tabular-nums text-[#1F2937]/75 dark:text-white/75">
                        เวลาเข้าร่วม:{' '}
                        {formatMinutes(resolved.certificate.attendedMinutes)} ·{' '}
                        {resolved.certificate.attendancePercent}%
                      </p>
                      <p className="font-mono text-[11px] text-[#1F2937]/65 dark:text-white/65">
                        รหัสอ้างอิง: {resolved.certificate.certificateCode} · ออกให้{' '}
                        {formatThaiDateTime(resolved.certificate.issuedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewCert({
                          cert: resolved.certificate!,
                          eventTitle:
                            resolved.event?.title || 'กิจกรรมมหาวิทยาลัย',
                          eventDate: resolved.event?.startAt,
                        })
                      }
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full cursor-pointer"
                    >
                      <Award className="w-4 h-4" />
                      เปิดดู / ดาวน์โหลดใบประกาศนียบัตร
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quick Role Shortcuts */}
            <div className="pt-2 border-t border-[#00B5E2]/20 dark:border-white/[0.12] flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMyQr();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#E6F8FD]/80 dark:bg-white/[0.10] border border-[#00B5E2]/35 rounded-full hover:bg-[#D2F2FB] transition-colors cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#00B5E2]" />
                บัตร QR ของฉัน
              </button>

              {isStaffUser && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenStaffScanner();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 rounded-full hover:bg-[#E6F8FD] transition-colors cursor-pointer"
                >
                  <ScanLine className="w-3.5 h-3.5 text-[#00B5E2]" />
                  เปิดจุดสแกนหน้างาน (Staff)
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {previewCert && (
        <CertificatePreviewModal
          certificate={previewCert.cert}
          eventTitle={previewCert.eventTitle}
          eventDate={previewCert.eventDate}
          organizerName={previewCert.organizerName}
          onClose={() => setPreviewCert(null)}
        />
      )}
    </>
  );
};
