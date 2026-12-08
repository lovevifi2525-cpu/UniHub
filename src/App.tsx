import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Moon,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Settings,
  Shield,
  Sliders,
  Sun,
  Ticket,
  User,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import type { EventItem, NotificationItem } from './types';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  formatThaiDateTime,
  formatThaiTimeRange,
} from './lib/formatters';
import { AuroraWaveformOrb } from './components/AuroraWaveformOrb';
import { EventListView } from './components/EventListView';
import { EventFormModal } from './components/EventFormModal';
import { MyRegistrationsView } from './components/MyRegistrationsView';
import { StaffScannerView } from './components/StaffScannerView';
import { OperationsView } from './components/OperationsView';
import { AnalyticsView } from './components/AnalyticsView';
import {
  ApprovalQueueView,
  SpeakerPortalView,
} from './components/ApprovalAndSpeakerViews';
import { AdminView } from './components/AdminView';
import { CertificatesPageView } from './components/CertificatesPageView';
import { UniversitySignInActions } from './components/UniversitySignInActions';
import { AuthModal } from './components/AuthModal';
import { UniversalQrScannerModal } from './components/UniversalQrScannerModal';

type NavTab =
  | 'dashboard'
  | 'events'
  | 'my_registrations'
  | 'certificates'
  | 'scanner'
  | 'operations'
  | 'approvals'
  | 'speaker'
  | 'analytics'
  | 'admin';

const NAV_TITLES: Record<NavTab, string> = {
  dashboard: 'ภาพรวมระบบ',
  events: 'กิจกรรมและเวิร์กช็อป',
  my_registrations: 'การลงทะเบียน & My QR',
  certificates: 'ใบประกาศนียบัตร',
  scanner: 'สแกน QR & Walk-in',
  operations: 'จัดการผู้เข้าร่วม & คิว',
  approvals: 'อนุมัติกิจกรรม',
  speaker: 'พื้นที่วิทยากร',
  analytics: 'Analytics & รายงานผล',
  admin: 'จัดการผู้ใช้ & RBAC',
};

const THEME_STORAGE_KEY = 'unicampus_utcc_theme_v1';

const MainShell: React.FC = () => {
  const {
    firebaseUser,
    profile,
    roles,
    unreadNotifications,
    loading: authLoading,
    authorizedAppUrl,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithMicrosoft,
    signOut,
    refreshSession,
    apiFetch,
    hasAnyRole,
  } = useAuth();

  // Default to UTCC White + Deep Navy + Bright Cyan theme (toggleable)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === null ? false : saved === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, String(darkMode));
    } catch {
      // ignore
    }
  }, [darkMode]);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [welcomeSplashOpen, setWelcomeSplashOpen] = useState(false);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [selectedOpEventId, setSelectedOpEventId] = useState<number | null>(
    null
  );

  // Modals (Original Logic Preserved 100%)
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [initialScanCode, setInitialScanCode] = useState<string | null>(null);
  const [selectedEventDetailId, setSelectedEventDetailId] = useState<
    number | null
  >(null);

  // Profile form state
  const [pFullName, setPFullName] = useState('');
  const [pStudentId, setPStudentId] = useState('');
  const [pFaculty, setPFaculty] = useState('');
  const [pDepartment, setPDepartment] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pAccountType, setPAccountType] = useState<
    'student' | 'faculty' | 'staff' | 'external'
  >('student');
  const [pSaving, setPSaving] = useState(false);

  // Certificate verifier state
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    message: string;
    recipientName?: string;
    eventTitle?: string;
    attendedMinutes?: number;
  } | null>(null);

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const data = await apiFetch<{ events: EventItem[] }>('/api/events');
      setEvents(data.events || []);
    } catch (err) {
      console.error('Failed to load events:', err);
    } finally {
      setEventsLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!authLoading) {
      loadEvents();
    }
  }, [authLoading, firebaseUser, loadEvents]);

  // Handle direct QR links scanned by native phone cameras (?event=, ?cert=, ?qr=, ?scan=)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qrParam = params.get('scan') || params.get('qr');
      const eventParam = params.get('event');
      const certParam = params.get('cert');
      if (qrParam || eventParam || certParam) {
        const target = qrParam
          ? qrParam.trim()
          : eventParam
            ? `UNIEVENT:EVENT:${eventParam.trim()}`
            : `UNIEVENT:CERT:${certParam!.trim()}`;
        setInitialScanCode(target);
        setScannerModalOpen(true);
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // ignore URL parsing issues
    }
  }, []);

  const openNotifications = async () => {
    setNotifOpen(true);
    if (!firebaseUser) return;
    try {
      const data = await apiFetch<{ notifications: NotificationItem[] }>(
        '/api/notifications'
      );
      setNotifications(data.notifications || []);
    } catch {
      // ignore
    }
  };

  const markNotificationRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await refreshSession();
  };

  const openProfileModal = () => {
    if (!profile) return;
    setPFullName(profile.fullName || '');
    setPStudentId(profile.studentOrStaffId || '');
    setPFaculty(profile.faculty || '');
    setPDepartment(profile.department || '');
    setPPhone(profile.phone || '');
    setPAccountType(profile.accountType || 'student');
    setProfileModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: pFullName,
          studentOrStaffId: pStudentId,
          faculty: pFaculty,
          department: pDepartment,
          phone: pPhone,
          accountType: pAccountType,
        }),
      });
      await refreshSession();
      setProfileModalOpen(false);
    } finally {
      setPSaving(false);
    }
  };

  const handleVerifyCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyResult(null);
    try {
      const res = await fetch(
        `/api/certificates/verify/${encodeURIComponent(verifyCode.trim())}`
      );
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setVerifyResult({
          valid: false,
          message: data.error || 'ไม่พบรหัสใบรับรองนี้ในระบบ',
        });
      } else {
        setVerifyResult({
          valid: true,
          message: 'ใบรับรองถูกต้องและออกโดยระบบมหาวิทยาลัย',
          recipientName: data.certificate.recipientName,
          eventTitle: data.event?.title,
          attendedMinutes: data.certificate.attendedMinutes,
        });
      }
    } catch {
      setVerifyResult({
        valid: false,
        message: 'ไม่สามารถเชื่อมต่อระบบตรวจสอบได้',
      });
    }
  };

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: NavTab;
      label: string;
      icon: React.ReactNode;
      visible: boolean;
    }>;
  }> = [
    {
      groupLabel: 'บริการนักศึกษา & กิจกรรม',
      items: [
        {
          id: 'dashboard',
          label: 'ภาพรวมระบบ',
          icon: <LayoutDashboard className="w-4 h-4" />,
          visible: true,
        },
        {
          id: 'events',
          label: 'รายการกิจกรรม',
          icon: <Calendar className="w-4 h-4" />,
          visible: true,
        },
        {
          id: 'my_registrations',
          label: 'บัตร QR & การสมัครของฉัน',
          icon: <Ticket className="w-4 h-4" />,
          visible: true,
        },
        {
          id: 'certificates',
          label: 'ใบประกาศนียบัตร',
          icon: <Award className="w-4 h-4" />,
          visible: true,
        },
      ],
    },
    {
      groupLabel: 'ปฏิบัติการหน้างาน & ผู้จัด',
      items: [
        {
          id: 'scanner',
          label: 'สแกน QR & Walk-in',
          icon: <ScanLine className="w-4 h-4" />,
          visible: hasAnyRole(['staff', 'organizer', 'admin']),
        },
        {
          id: 'operations',
          label: 'ผู้เข้าร่วม / คิว / Cert',
          icon: <Users className="w-4 h-4" />,
          visible: hasAnyRole(['staff', 'organizer', 'admin']),
        },
        {
          id: 'speaker',
          label: 'พื้นที่วิทยากร',
          icon: <Mic className="w-4 h-4" />,
          visible: hasAnyRole(['speaker', 'organizer', 'admin']),
        },
      ],
    },
    {
      groupLabel: 'บริหาร อนุมัติ & วิเคราะห์',
      items: [
        {
          id: 'approvals',
          label: 'อนุมัติกิจกรรม',
          icon: <ClipboardCheck className="w-4 h-4" />,
          visible: hasAnyRole(['approver', 'admin']),
        },
        {
          id: 'analytics',
          label: 'Analytics Dashboard',
          icon: <BarChart3 className="w-4 h-4" />,
          visible: hasAnyRole(['organizer', 'approver', 'admin', 'staff']),
        },
        {
          id: 'admin',
          label: 'ผู้ใช้, RBAC & นโยบาย',
          icon: <Shield className="w-4 h-4" />,
          visible: hasAnyRole(['admin']),
        },
      ],
    },
  ];

  // Live metrics for Dashboard
  const publishedEvents = events.filter((e) =>
    ['published', 'ongoing'].includes(e.status)
  );
  const totalRegs = events.reduce((s, e) => s + e.stats.registeredCount, 0);
  const totalAttended = events.reduce((s, e) => s + e.stats.checkedInCount, 0);
  const pendingApprovalCount = events.filter(
    (e) => e.status === 'pending_approval'
  ).length;

  const canCreateEvent = hasAnyRole(['organizer', 'admin']);

  const renderSidebarContent = (isMobileDrawer = false) => (
    <div className="flex flex-col h-full text-[#FFFFFF]">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#00B5E2]/25 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveTab('dashboard');
            if (isMobileDrawer) setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B5E2] rounded-xl"
        >
          <AuroraWaveformOrb size="xs" />
          <span className="text-base font-bold tracking-tight text-[#FFFFFF] whitespace-nowrap shrink-0">
            UniEvent Hub
          </span>
        </button>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="ปิดเมนู"
            className="p-2 text-white/80 hover:bg-white/[0.10] hover:text-[#FFFFFF] rounded-xl cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Quick Action CTA Button */}
      <div className="px-4 pt-4 pb-2 shrink-0">
        {canCreateEvent ? (
          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setEventModalOpen(true);
              if (isMobileDrawer) setMobileMenuOpen(false);
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B5E2]"
          >
            <Plus className="w-4 h-4 text-[#00B5E2]" />
            <span>สร้างกิจกรรมใหม่</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setActiveTab('events');
              if (isMobileDrawer) setMobileMenuOpen(false);
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B5E2]"
          >
            <Calendar className="w-4 h-4 text-[#00B5E2]" />
            <span>ดูกิจกรรมที่เปิดรับสมัคร</span>
          </button>
        )}
      </div>

      {/* Scrollable Sidebar Body */}
      <nav className="flex-1 px-3 py-3 space-y-5 overflow-y-auto no-scrollbar">
        {navGroups.map((grp) => {
          const visibleItems = grp.items.filter((i) => i.visible);
          if (visibleItems.length === 0) return null;
          return (
            <div key={grp.groupLabel} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold text-[#00B5E2]">
                {grp.groupLabel}
              </p>
              {visibleItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (isMobileDrawer) setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-2xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B5E2] ${
                      active
                        ? 'bg-[#2E3192] text-[#FFFFFF] border border-[#00B5E2]/70 font-semibold shadow-sm'
                        : 'text-white/85 hover:bg-white/[0.08] hover:text-[#FFFFFF]'
                    }`}
                  >
                    <span className={active ? 'text-[#00B5E2]' : 'text-[#00B5E2]/85'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Bottom: Verify Cert + Dark Mode + Profile */}
      <div className="p-3 border-t border-[#00B5E2]/25 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setVerifyModalOpen(true);
            if (isMobileDrawer) setMobileMenuOpen(false);
          }}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#FFFFFF]/90 hover:bg-white/[0.10] hover:text-[#FFFFFF] rounded-2xl transition-colors cursor-pointer"
        >
          <Award className="w-4 h-4 text-[#00B5E2]" />
          <span>ตรวจสอบรหัส Certificate</span>
        </button>

        <button
          type="button"
          onClick={() => setDarkMode((prev) => !prev)}
          aria-label="สลับโหมดสว่างหรือโหมด Aurora มืด"
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-[#FFFFFF]/90 bg-white/[0.08] hover:bg-white/[0.14] border border-[#00B5E2]/25 rounded-2xl transition-all duration-200 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            {darkMode ? (
              <Sun className="w-4 h-4 text-[#00B5E2]" />
            ) : (
              <Moon className="w-4 h-4 text-[#00B5E2]" />
            )}
            <span>{darkMode ? 'โหมดสว่าง' : 'Aurora Dark Mode'}</span>
          </span>
          <span
            className={`w-8 h-4 rounded-full p-0.5 transition-colors ${
              darkMode ? 'bg-[#00B5E2]' : 'bg-white/25'
            }`}
          >
            <span
              className={`block w-3 h-3 rounded-full bg-[#FFFFFF] transition-transform duration-200 ${
                darkMode ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        {profile ? (
          <button
            type="button"
            onClick={() => {
              openProfileModal();
              if (isMobileDrawer) setMobileMenuOpen(false);
            }}
            className="w-full text-left px-3 py-2.5 bg-white/[0.10] border border-[#00B5E2]/35 rounded-2xl hover:border-[#00B5E2] transition-colors cursor-pointer"
          >
            <p className="text-xs font-semibold text-[#FFFFFF] truncate">
              {profile.fullName}
            </p>
            <p className="text-[11px] text-white/75 truncate mt-0.5">
              {roles.map((r) => ROLE_LABELS[r] || r).join(' · ')}
            </p>
          </button>
        ) : (
          <UniversitySignInActions
            layout="column"
            onActionStart={() => {
              if (isMobileDrawer) setMobileMenuOpen(false);
            }}
          />
        )}
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex bg-[#FFFFFF] dark:bg-[#1E2068] text-[#1F2937] dark:text-[#FFFFFF] transition-colors duration-200 overflow-x-hidden">
      {/* Multi-Layered Atmospheric UTCC Cyan & Navy Glow Canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="hidden dark:block absolute inset-0">
          <div
            className="absolute -top-40 left-1/2 -translate-x-1/2 w-[120vw] h-[520px] rounded-full blur-[120px] opacity-65"
            style={{
              background:
                'radial-gradient(ellipse at center, #2E3192 0%, #25277A 48%, transparent 75%)',
            }}
          />
          <div
            className="absolute top-[28%] left-[48%] -translate-x-1/2 w-[620px] h-[440px] rounded-full blur-[120px] opacity-40"
            style={{
              background:
                'radial-gradient(circle at 38% 35%, rgba(0, 181, 226, 0.5) 0%, rgba(46, 49, 146, 0.45) 50%, transparent 100%)',
            }}
          />
          <div
            className="absolute -bottom-32 right-[12%] w-[500px] h-[340px] rounded-full blur-[130px] opacity-35"
            style={{
              background:
                'radial-gradient(circle, rgba(0, 181, 226, 0.45) 0%, transparent 70%)',
            }}
          />
        </div>

        <div className="dark:hidden absolute inset-0">
          <div
            className="absolute -top-36 left-1/2 -translate-x-1/2 w-[90vw] h-[420px] rounded-full blur-[110px] opacity-25"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0, 181, 226, 0.35) 0%, rgba(46, 49, 146, 0.12) 55%, transparent 80%)',
            }}
          />
        </div>
      </div>

      {/* Desktop Sidebar (272px Deep Navy) */}
      <aside className="relative z-20 hidden lg:flex lg:flex-col lg:w-[272px] lg:shrink-0 bg-[#25277A] backdrop-blur-2xl border-r border-[#00B5E2]/30 sticky top-0 h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#25277A] backdrop-blur-2xl h-full border-r border-[#00B5E2]/35 z-10 shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Translucent Top Header */}
        <header className="h-14 sm:h-16 px-4 sm:px-6 bg-[#FFFFFF]/90 dark:bg-[#25277A]/85 backdrop-blur-xl border-b border-[#00B5E2]/25 dark:border-[#00B5E2]/30 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนู"
              className="lg:hidden p-2 text-[#2E3192] dark:text-[#FFFFFF] hover:bg-[#00B5E2]/10 dark:hover:bg-white/[0.08] rounded-2xl cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-[#1F2937]/60 dark:text-white/70 hidden sm:inline whitespace-nowrap">
                UniEvent Hub
              </span>
              <span className="text-[#00B5E2] hidden sm:inline">
                /
              </span>
              <span className="font-semibold text-[#2E3192] dark:text-[#FFFFFF] truncate">
                {NAV_TITLES[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setInitialScanCode(null);
                setScannerModalOpen(true);
              }}
              aria-label="สแกน QR Code"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] aurora-glass rounded-full hover:scale-[1.02] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ScanLine className="w-3.5 h-3.5 text-[#00B5E2]" />
              <span>สแกน QR</span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="สลับโหมดสี"
              className="lg:hidden p-2 text-[#2E3192] dark:text-[#FFFFFF] hover:bg-[#00B5E2]/10 dark:hover:bg-white/[0.08] rounded-full transition-colors cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-[#00B5E2]" />
              ) : (
                <Moon className="w-4 h-4 text-[#2E3192]" />
              )}
            </button>

            {firebaseUser && profile ? (
              <>
                <button
                  type="button"
                  onClick={openNotifications}
                  aria-label="การแจ้งเตือน"
                  className="relative p-2 text-[#2E3192] dark:text-[#FFFFFF] hover:bg-[#00B5E2]/10 dark:hover:bg-white/[0.08] rounded-full transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] text-[10px] font-mono rounded-full flex items-center justify-center tabular-nums">
                      {unreadNotifications}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={openProfileModal}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] aurora-glass rounded-full hover:scale-[1.02] whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#00B5E2]" />
                  <span className="max-w-[110px] sm:max-w-[150px] truncate">
                    {profile.fullName}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => signOut()}
                  aria-label="ออกจากระบบ"
                  className="p-2 text-[#1F2937]/70 dark:text-white/80 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded-full transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void signInWithMicrosoft().catch(() => {})}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/40 dark:border-[#00B5E2]/45 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.16] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <svg
                    viewBox="0 0 21 21"
                    aria-hidden="true"
                    className="w-3.5 h-3.5 shrink-0"
                    fill="none"
                  >
                    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                  </svg>
                  <span className="hidden sm:inline">เข้าสู่ระบบด้วย Microsoft</span>
                  <span className="sm:hidden">Microsoft</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="inline-flex items-center justify-center bg-white rounded-full p-0.5">
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      className="w-3 h-3 shrink-0"
                    >
                      <path
                        fill="#EA4335"
                        d="M12 5.04c1.64 0 3.11.56 4.27 1.66l3.2-3.2C17.53 1.7 14.96.6 12 .6 7.42.6 3.47 3.23 1.56 7.06l3.73 2.9C6.17 7.16 8.84 5.04 12 5.04z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-1.99 3.72-4.92 3.72-8.69z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.29 14.04A7.19 7.19 0 0 1 4.92 12c0-.71.13-1.4.37-2.04l-3.73-2.9A11.4 11.4 0 0 0 .6 12c0 1.84.44 3.58 1.22 5.12l3.47-3.08z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23.4c3.24 0 5.95-1.07 7.93-2.9l-3.7-2.87c-1.08.73-2.47 1.16-4.23 1.16-3.16 0-5.83-2.12-6.71-4.97l-3.47 3.08C3.7 20.77 7.56 23.4 12 23.4z"
                      />
                    </svg>
                  </span>
                  <span className="hidden sm:inline">เข้าสู่ระบบด้วย Gmail</span>
                  <span className="sm:hidden">Gmail</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {authError && (
            <div className="mb-6 p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 rounded-3xl text-xs text-rose-900 dark:text-rose-200 flex items-start justify-between gap-3 backdrop-blur-xl">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <div>
                    <p className="font-semibold">ไม่สามารถเข้าสู่ระบบได้</p>
                    <p className="mt-0.5">{authError}</p>
                  </div>
                  {authError.includes('auth/unauthorized-domain') && (
                    <a
                      href={authorizedAppUrl}
                      className="inline-flex items-center px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-[#2E3192] dark:bg-[#00B5E2] rounded-full hover:opacity-90 transition-opacity"
                    >
                      เปิดผ่านลิงก์ที่ได้รับอนุญาต
                    </a>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="ปิดการแจ้งเตือน"
                className="p-1 text-rose-600 dark:text-rose-300 hover:text-rose-900 rounded-xl cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              {/* Hero Overview Banner */}
              <section className="aurora-glass rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-semibold text-[#00B5E2]">
                    University Event &amp; Workshop Operations Platform
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold text-[#2E3192] dark:text-[#FFFFFF] leading-tight">
                    ระบบบริหารจัดการกิจกรรมและเวิร์กช็อปภายในมหาวิทยาลัย
                  </h1>
                  <p className="text-sm text-[#1F2937] dark:text-white/85 leading-relaxed">
                    รวมศูนย์การทำงานตั้งแต่สร้างกิจกรรม ลงทะเบียน Waiting List สแกน QR Code เช็กอิน–เช็กเอาต์
                    คำนวณเวลาเข้าร่วมจริง ออก Certificate และวิเคราะห์ผลการจัดกิจกรรมในฐานข้อมูลเดียว
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('events')}
                    className="px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    ดูกิจกรรมทั้งหมด
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('certificates')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF] aurora-glass rounded-full hover:scale-[1.02] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5 text-[#00B5E2]" />
                    ใบประกาศนียบัตร
                  </button>
                  {firebaseUser && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('my_registrations')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#1F2937] dark:text-[#FFFFFF] aurora-glass rounded-full hover:scale-[1.02] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#00B5E2]" />
                      My QR Code
                    </button>
                  )}
                </div>
              </section>

              {/* 4-column Live KPI Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="aurora-glass rounded-3xl p-5">
                  <p className="text-xs text-[#1F2937]/75 dark:text-white/80">
                    กิจกรรมเปิดรับสมัคร / กำลังจัด
                  </p>
                  <p className="text-3xl font-bold text-[#2E3192] dark:text-[#FFFFFF] tabular-nums mt-1">
                    {publishedEvents.length}
                  </p>
                  <p className="text-xs text-[#1F2937]/65 dark:text-white/70 mt-1 tabular-nums">
                    จากทั้งหมด {events.length} กิจกรรม
                  </p>
                </div>
                <div className="aurora-glass rounded-3xl p-5">
                  <p className="text-xs text-[#1F2937]/75 dark:text-white/80">
                    ยอดลงทะเบียนรวม
                  </p>
                  <p className="text-3xl font-bold text-[#2E3192] dark:text-[#00B5E2] tabular-nums mt-1">
                    {totalRegs}
                  </p>
                  <p className="text-xs text-[#1F2937]/65 dark:text-white/70 mt-1">
                    ฐานข้อมูล PostgreSQL ส่วนกลาง
                  </p>
                </div>
                <div className="aurora-glass rounded-3xl p-5">
                  <p className="text-xs text-[#1F2937]/75 dark:text-white/80">
                    ผู้เข้าร่วมเช็กอินจริง
                  </p>
                  <p className="text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                    {totalAttended}
                  </p>
                  <p className="text-xs text-[#1F2937]/65 dark:text-white/70 mt-1 tabular-nums">
                    คิดเป็น{' '}
                    {totalRegs > 0
                      ? Math.round((totalAttended / totalRegs) * 100)
                      : 0}
                    % ของผู้สมัคร
                  </p>
                </div>
                <div className="aurora-glass rounded-3xl p-5">
                  <p className="text-xs text-[#1F2937]/75 dark:text-white/80">
                    กิจกรรมรออนุมัติ
                  </p>
                  <p className="text-3xl font-bold text-amber-700 dark:text-amber-300 tabular-nums mt-1">
                    {pendingApprovalCount}
                  </p>
                  <p className="text-xs text-[#1F2937]/65 dark:text-white/70 mt-1">
                    รอการพิจารณาจาก Approver
                  </p>
                </div>
              </section>

              {/* Quick Actions by Role + Upcoming Events */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 aurora-glass rounded-3xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                      กิจกรรมล่าสุดและที่กำลังจะมาถึง
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('events')}
                      className="text-xs font-semibold text-[#2E3192] dark:text-[#00B5E2] hover:underline cursor-pointer"
                    >
                      ดูทั้งหมด
                    </button>
                  </div>
                  <div className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.10]">
                    {events.slice(0, 4).map((evt) => {
                      const st =
                        STATUS_LABELS[evt.status] || STATUS_LABELS.draft;
                      return (
                        <div
                          key={evt.id}
                          onClick={() => setActiveTab('events')}
                          className="p-5 hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 text-xs text-[#1F2937]/70 dark:text-white/75">
                              <span className="font-mono">{evt.code}</span>
                              <span aria-hidden="true">·</span>
                              <span className={`font-medium ${st.textClass}`}>
                                {st.label}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-[#1F2937] dark:text-[#FFFFFF] truncate">
                              {evt.title}
                            </p>
                            <p className="text-xs text-[#1F2937]/75 dark:text-white/75 tabular-nums">
                              {formatThaiTimeRange(evt.startAt, evt.endAt)} ·{' '}
                              {evt.location}
                            </p>
                          </div>
                          <div className="text-left sm:text-right shrink-0 text-xs tabular-nums">
                            <p className="font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                              {evt.stats.registeredCount} / {evt.maxCapacity}{' '}
                              ที่นั่ง
                            </p>
                            <p className="text-[#1F2937]/70 dark:text-white/70">
                              เช็กอินแล้ว {evt.stats.checkedInCount} คน
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-4 aurora-glass rounded-3xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                    ทางลัดการปฏิบัติงานตามบทบาท
                  </h2>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('my_registrations')}
                      className="w-full text-left p-3.5 border border-[#00B5E2]/30 dark:border-white/[0.14] bg-[#FFFFFF]/80 dark:bg-white/[0.06] rounded-2xl hover:border-[#00B5E2] hover:bg-[#FFFFFF] dark:hover:bg-white/[0.12] transition-all duration-200 text-xs cursor-pointer"
                    >
                      <p className="font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                        Participant · บัตร QR &amp; Certificate
                      </p>
                      <p className="text-[#1F2937]/75 dark:text-white/75 mt-0.5">
                        ตรวจสอบสถานะคิวสำรองและดาวน์โหลด QR Code
                      </p>
                    </button>

                    {hasAnyRole(['staff', 'organizer', 'admin']) && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('scanner')}
                        className="w-full text-left p-3.5 border border-[#00B5E2]/30 dark:border-white/[0.14] bg-[#FFFFFF]/80 dark:bg-white/[0.06] rounded-2xl hover:border-[#00B5E2] hover:bg-[#FFFFFF] dark:hover:bg-white/[0.12] transition-all duration-200 text-xs cursor-pointer"
                      >
                        <p className="font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                          Event Staff · สแกน QR &amp; Walk-in
                        </p>
                        <p className="text-[#1F2937]/75 dark:text-white/75 mt-0.5">
                          เปิดกล้องสแกน Check-in / Check-out หน้างาน
                        </p>
                      </button>
                    )}

                    {hasAnyRole(['organizer', 'approver', 'admin']) && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('analytics')}
                        className="w-full text-left p-3.5 border border-[#00B5E2]/30 dark:border-white/[0.14] bg-[#FFFFFF]/80 dark:bg-white/[0.06] rounded-2xl hover:border-[#00B5E2] hover:bg-[#FFFFFF] dark:hover:bg-white/[0.12] transition-all duration-200 text-xs cursor-pointer"
                      >
                        <p className="font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                          Analytics · วิเคราะห์ผลและส่งออก CSV
                        </p>
                        <p className="text-[#1F2937]/75 dark:text-white/75 mt-0.5">
                          ดูอัตราการเข้าร่วม เวลาเฉลี่ย และสถิติรายคณะ
                        </p>
                      </button>
                    )}

                    {hasAnyRole(['admin']) && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('admin')}
                        className="w-full text-left p-3.5 border border-amber-200 dark:border-amber-500/35 bg-amber-50/70 dark:bg-amber-500/10 rounded-2xl hover:bg-amber-50 dark:hover:bg-amber-500/20 transition-all duration-200 text-xs cursor-pointer"
                      >
                        <p className="font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                          <Sliders className="w-3.5 h-3.5" />
                          Admin · ตรวจสอบ Pending Decisions
                        </p>
                        <p className="text-amber-800 dark:text-amber-200/80 mt-0.5">
                          5 ข้อกำหนดนโยบายที่รอการยืนยันกับอาจารย์
                        </p>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'events' && (
            <EventListView
              events={events}
              loading={eventsLoading}
              initialEventId={selectedEventDetailId}
              onRefresh={loadEvents}
              onCreateEvent={() => {
                setEditingEvent(null);
                setEventModalOpen(true);
              }}
              onEditEvent={(evt) => {
                setEditingEvent(evt);
                setEventModalOpen(true);
              }}
              onOpenOperations={(eventId) => {
                setSelectedOpEventId(eventId);
                setActiveTab('operations');
              }}
            />
          )}

          {activeTab === 'my_registrations' && (
            <MyRegistrationsView
              onBrowseEvents={() => setActiveTab('events')}
            />
          )}

          {activeTab === 'certificates' && (
            <CertificatesPageView
              events={events}
              onBrowseEvents={() => setActiveTab('events')}
              onRefreshEvents={loadEvents}
            />
          )}

          {activeTab === 'scanner' && (
            <StaffScannerView
              events={events}
              initialEventId={selectedOpEventId}
              onRefreshEvents={loadEvents}
            />
          )}

          {activeTab === 'operations' && (
            <OperationsView
              events={events}
              initialEventId={selectedOpEventId}
              onRefreshEvents={loadEvents}
            />
          )}

          {activeTab === 'approvals' && (
            <ApprovalQueueView events={events} onRefresh={loadEvents} />
          )}

          {activeTab === 'speaker' && <SpeakerPortalView events={events} />}

          {activeTab === 'analytics' && <AnalyticsView />}

          {activeTab === 'admin' && <AdminView />}
        </main>
      </div>

      {/* Floating Glass Mobile Bottom Navigation Dock */}
      <nav
        aria-label="เมนูลัดบนมือถือ"
        className="lg:hidden fixed bottom-2 inset-x-3 z-40 h-16 aurora-glass rounded-full px-3 flex items-center justify-around"
      >
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'dashboard'
              ? 'text-[#2E3192] dark:text-[#00B5E2] font-semibold'
              : 'text-[#1F2937]/65 dark:text-white/75'
          }`}
        >
          <Home className="w-4 h-4" />
          <span>หน้าหลัก</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'events'
              ? 'text-[#2E3192] dark:text-[#00B5E2] font-semibold'
              : 'text-[#1F2937]/65 dark:text-white/75'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>กิจกรรม</span>
        </button>

        {/* Center Glowing Pill CTA -> Universal QR Scanner */}
        <button
          type="button"
          onClick={() => {
            setInitialScanCode(null);
            setScannerModalOpen(true);
          }}
          aria-label="สแกน QR Code"
          className="w-14 h-10 rounded-full aurora-pill-cta text-[#FFFFFF] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
        >
          <QrCode className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('certificates')}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'certificates'
              ? 'text-[#2E3192] dark:text-[#00B5E2] font-semibold'
              : 'text-[#1F2937]/65 dark:text-white/75'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>ใบประกาศฯ</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[10px] font-medium text-[#1F2937]/65 dark:text-white/75 whitespace-nowrap cursor-pointer"
        >
          <Settings className="w-4 h-4" />
          <span>เมนู</span>
        </button>
      </nav>

      {/* Welcome / Sign-In Modal */}
      {welcomeSplashOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
          <div className="relative w-full max-w-sm rounded-[36px] overflow-hidden border border-[#00B5E2]/40 bg-[#25277A] text-[#FFFFFF] shadow-2xl p-8 text-center space-y-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full blur-[64px] opacity-85"
              style={{
                background:
                  'radial-gradient(circle at 38% 35%, rgba(0, 181, 226, 0.72), rgba(46, 49, 146, 0.75) 55%, transparent 100%)',
              }}
            />
            <button
              type="button"
              onClick={() => setWelcomeSplashOpen(false)}
              aria-label="ปิดหน้าต่างต้อนรับ"
              className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-white/[0.10] border border-[#00B5E2]/35 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="relative z-10 pt-6 flex justify-center">
              <AuroraWaveformOrb size="lg" active />
            </div>

            <div className="relative z-10 space-y-2 pt-2">
              <h2 className="text-2xl font-semibold leading-snug text-[#FFFFFF]">
                ระบบบริหารจัดการกิจกรรมและเวิร์กช็อปมหาวิทยาลัย
              </h2>
            </div>

            <div className="relative z-10 space-y-3 pt-2">
              <UniversitySignInActions
                layout="column"
                onActionStart={() => setWelcomeSplashOpen(false)}
              />
              <button
                type="button"
                onClick={() => setWelcomeSplashOpen(false)}
                className="text-xs text-white/80 hover:text-[#FFFFFF] transition-colors cursor-pointer pt-1"
              >
                เข้าใช้งานต่อโดยยังไม่เข้าสู่ระบบ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Event Modal */}
      {eventModalOpen && (
        <EventFormModal
          editingEvent={editingEvent}
          onClose={() => {
            setEventModalOpen(false);
            setEditingEvent(null);
          }}
          onSaved={loadEvents}
        />
      )}

      {/* Notifications Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#FFFFFF] dark:bg-[#25277A] backdrop-blur-2xl h-full border-l border-[#00B5E2]/30 dark:border-[#00B5E2]/35 flex flex-col">
            <div className="px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                การแจ้งเตือนและการส่งอีเมล
              </h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                aria-label="ปิดการแจ้งเตือน"
                className="p-1.5 text-[#1F2937]/70 dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#00B5E2]/15 dark:divide-white/[0.10]">
              {notifications.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#1F2937]/65 dark:text-white/70">
                  ยังไม่มีการแจ้งเตือนในขณะนี้
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => !n.isRead && markNotificationRead(n.id)}
                    className={`p-4 space-y-1 cursor-pointer transition-colors ${
                      n.isRead
                        ? 'bg-transparent'
                        : 'bg-[#00B5E2]/10 dark:bg-[#00B5E2]/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#1F2937]/70 dark:text-white/75">
                      <span>
                        {n.channel === 'email_sent' ? 'อีเมล + ระบบ' : 'ในระบบ'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatThaiDateTime(n.sentAt)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
                      {n.title}
                    </p>
                    <p className="text-xs text-[#1F2937] dark:text-white/85 leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Profile Modal */}
      {profileModalOpen && profile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[#FFFFFF] dark:bg-[#25277A] backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                ข้อมูลโปรไฟล์บัญชีมหาวิทยาลัย
              </h3>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                aria-label="ปิดหน้าต่างโปรไฟล์"
                className="p-1.5 text-[#1F2937]/70 dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                  อีเมล (จากบัญชี Google)
                </label>
                <input
                  type="text"
                  disabled
                  value={profile.email}
                  className="w-full px-3.5 py-2 text-xs bg-[#E6F8FD]/50 dark:bg-white/[0.08] border border-[#00B5E2]/30 dark:border-white/[0.14] rounded-2xl text-[#1F2937]/75 dark:text-white/80"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                  ชื่อ-นามสกุล *
                </label>
                <input
                  type="text"
                  required
                  value={pFullName}
                  onChange={(e) => setPFullName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl text-[#1F2937] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#00B5E2]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                    ประเภทบัญชี
                  </label>
                  <select
                    value={pAccountType}
                    onChange={(e) =>
                      setPAccountType(
                        e.target.value as
                          | 'student'
                          | 'faculty'
                          | 'staff'
                          | 'external'
                      )
                    }
                    className="w-full px-3 py-2 text-xs border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl bg-[#FFFFFF] dark:bg-[#2E3192] text-[#1F2937] dark:text-[#FFFFFF]"
                  >
                    <option value="student">นิสิต / นักศึกษา</option>
                    <option value="faculty">อาจารย์ / นักวิจัย</option>
                    <option value="staff">บุคลากร</option>
                    <option value="external">บุคคลภายนอก</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                    รหัสนิสิต / บุคลากร
                  </label>
                  <input
                    type="text"
                    value={pStudentId}
                    onChange={(e) => setPStudentId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl font-mono text-[#1F2937] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                  คณะ / หน่วยงาน
                </label>
                <input
                  type="text"
                  value={pFaculty}
                  onChange={(e) => setPFaculty(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl text-[#1F2937] dark:text-[#FFFFFF]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                    สาขา / ภาควิชา
                  </label>
                  <input
                    type="text"
                    value={pDepartment}
                    onChange={(e) => setPDepartment(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl text-[#1F2937] dark:text-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] dark:text-white/90 mb-1">
                    เบอร์โทรศัพท์
                  </label>
                  <input
                    type="text"
                    value={pPhone}
                    onChange={(e) => setPPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-2xl text-[#1F2937] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-full cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={pSaving}
                  className="px-5 py-2 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.02] transition-all cursor-pointer"
                >
                  {pSaving ? 'กำลังบันทึก...' : 'บันทึกโปรไฟล์'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Public Certificate Verifier Modal */}
      {verifyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[#FFFFFF] dark:bg-[#25277A] backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.12] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#2E3192] dark:text-[#FFFFFF]">
                ตรวจสอบความถูกต้องของ Certificate
              </h3>
              <button
                type="button"
                onClick={() => setVerifyModalOpen(false)}
                aria-label="ปิดหน้าต่างตรวจสอบ"
                className="p-1.5 text-[#1F2937]/70 dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleVerifyCertificate} className="p-6 space-y-4">
              <p className="text-xs text-[#1F2937] dark:text-white/85">
                กรอกรหัส Certificate Code (เช่น CERT-2026-EVT01-0001) เพื่อตรวจสอบข้อมูลจากฐานข้อมูลกลาง
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="CERT-..."
                  className="flex-1 px-3.5 py-2 text-xs font-mono bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] rounded-full text-[#1F2937] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#00B5E2]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  ตรวจสอบ
                </button>
              </div>

              {verifyResult && (
                <div
                  className={`p-4 rounded-2xl border text-xs space-y-1 ${
                    verifyResult.valid
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/40 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <p className="font-semibold flex items-center gap-1.5">
                    {verifyResult.valid && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    )}
                    {verifyResult.message}
                  </p>
                  {verifyResult.valid && (
                    <>
                      <p>ผู้ได้รับ: {verifyResult.recipientName}</p>
                      <p>กิจกรรม: {verifyResult.eventTitle}</p>
                      <p className="tabular-nums">
                        เวลาเข้าร่วม: {verifyResult.attendedMinutes} นาที
                      </p>
                    </>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Universal QR Scanner Modal */}
      <UniversalQrScannerModal
        isOpen={scannerModalOpen}
        initialCode={initialScanCode}
        onClose={() => {
          setScannerModalOpen(false);
          setInitialScanCode(null);
        }}
        onNavigateToEvents={(eventId) => {
          setSelectedEventDetailId(eventId ?? null);
          setActiveTab('events');
        }}
        onOpenMyQr={() => setActiveTab('my_registrations')}
        onOpenStaffScanner={() => setActiveTab('scanner')}
        onRefreshEvents={loadEvents}
      />

      {/* Sign-Up / Sign-In Modal with Microsoft email input */}
      <AuthModal />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <MainShell />
    </AuthProvider>
  );
}
