export type RoleCode =
  | 'participant'
  | 'organizer'
  | 'staff'
  | 'speaker'
  | 'approver'
  | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  studentOrStaffId: string | null;
  faculty: string | null;
  department: string | null;
  phone: string | null;
  avatarUrl: string | null;
  accountType: 'student' | 'faculty' | 'staff' | 'external';
  isActive: boolean;
  createdAt: string;
}

export interface RoleDetail {
  id: number;
  code: RoleCode;
  nameTh: string;
  nameEn: string;
  description?: string;
}

export interface EventSpeaker {
  id?: number;
  eventId?: number;
  speakerName: string;
  speakerTitle?: string | null;
  organization?: string | null;
  bio?: string | null;
  topic?: string | null;
}

export interface RegistrationFormField {
  id?: number;
  eventId?: number;
  fieldKey: string;
  label: string;
  fieldType: 'text' | 'textarea' | 'select' | 'number' | 'checkbox';
  options?: string[];
  isRequired: boolean;
  sortOrder?: number;
}

export interface RegistrationRecord {
  id: number;
  eventId: number;
  profileId: number | null;
  fullName: string;
  email: string;
  studentOrStaffId: string | null;
  faculty: string | null;
  phone: string | null;
  registrationType: 'online' | 'walk_in' | 'promoted_waitlist';
  status: 'confirmed' | 'cancelled' | 'checked_in' | 'checked_out' | 'no_show';
  qrToken: string;
  customAnswers: Record<string, string | boolean>;
  totalAttendedMinutes: number;
  isCurrentlyInside: boolean;
  registeredAt: string;
  attendancePercent?: number;
  isEligibleForCert?: boolean;
  certificate?: CertificateRecord | null;
  logs?: AttendanceLogRecord[];
  event?: EventItem | null;
}

export interface WaitingListRecord {
  id: number;
  eventId: number;
  profileId: number | null;
  fullName: string;
  email: string;
  studentOrStaffId: string | null;
  faculty: string | null;
  phone: string | null;
  queuePosition: number;
  status: 'waiting' | 'offered' | 'promoted' | 'expired' | 'cancelled';
  requestedAt: string;
  promotedAt: string | null;
  event?: EventItem | null;
}

export interface AttendanceLogRecord {
  id: number;
  eventId: number;
  registrationId: number;
  action: 'check_in' | 'check_out';
  scannedAt: string;
  scanMethod: string;
  durationMinutesFromPrev: number | null;
  note: string | null;
}

export interface CertificateRecord {
  id: number;
  eventId: number;
  registrationId: number;
  certificateCode: string;
  recipientName: string;
  attendedMinutes: number;
  attendancePercent: number;
  status: 'eligible' | 'issued' | 'revoked';
  issuedAt: string;
  emailSentAt: string | null;
  event?: EventItem | null;
}

export interface EventItem {
  id: number;
  code: string;
  title: string;
  subtitle: string | null;
  description: string;
  category: 'workshop' | 'seminar' | 'symposium' | 'training' | 'orientation';
  coverImageUrl: string | null;
  location: string;
  room: string | null;
  startAt: string;
  endAt: string;
  maxCapacity: number;
  eligibilityCriteria: string | null;
  allowedAccountTypes: string[];
  primaryOrganizerId: number;
  primaryOrganizer: {
    id: number;
    fullName: string;
    email: string;
    faculty: string | null;
  } | null;
  status:
    | 'draft'
    | 'pending_approval'
    | 'approved'
    | 'published'
    | 'ongoing'
    | 'completed'
    | 'cancelled'
    | 'rejected';
  allowWalkIn: boolean;
  waitingListMode: 'manual_staff' | 'auto_fifo';
  certEnabled: boolean;
  certMinMinutes: number;
  certMinPercent: number;
  speakers: EventSpeaker[];
  formFields: RegistrationFormField[];
  latestApproval?: {
    decision: string;
    comment: string | null;
    submittedAt: string;
    reviewedAt: string | null;
  } | null;
  stats: {
    registeredCount: number;
    remainingSeats: number;
    isFull: boolean;
    waitingListCount: number;
    checkedInCount: number;
    currentlyInsideCount: number;
    walkInCount: number;
    noShowCount: number;
    avgAttendedMinutes: number;
    certificateCount: number;
  };
  myRegistration: RegistrationRecord | null;
  myWaitlist: WaitingListRecord | null;
}

export interface NotificationItem {
  id: number;
  eventId: number | null;
  type: string;
  channel: string;
  title: string;
  message: string;
  isRead: boolean;
  sentAt: string;
}

export interface SystemPolicies {
  approvalWorkflow: {
    requireApprovalBeforePublish: boolean;
    allowMinorWorkshopFastTrack: boolean;
    status: string;
    note: string;
  };
  speakerScope: {
    speakerCanViewParticipantRoster: boolean;
    speakerCanUploadMaterials: boolean;
    status: string;
    note: string;
  };
  certificateRules: {
    ruleMode: string;
    defaultMinPercent: number;
    defaultMinMinutes: number;
    autoIssueOnCheckout: boolean;
    status: string;
    note: string;
  };
  waitingListPolicy: {
    defaultPromotionMode: 'manual_staff' | 'auto_fifo';
    offerAcceptWindowHours: number;
    status: string;
    note: string;
  };
  notificationAndAuthPolicy: {
    strictUniversityEmailDomain: boolean;
    allowedDomains: string[];
    reminderHoursBeforeEvent: number;
    enableEmailDispatch: boolean;
    status: string;
    note: string;
  };
}

export interface AnalyticsOverview {
  summary: {
    totalEvents: number;
    publishedOrActiveEvents: number;
    totalRegistrations: number;
    totalAttended: number;
    attendanceRate: number;
    walkInCount: number;
    noShowCount: number;
    avgAttendedMinutes: number;
    totalCertificates: number;
    totalWaitingList: number;
  };
  facultyBreakdown: Array<{ faculty: string; count: number }>;
  eventBreakdown: Array<{
    id: number;
    code: string;
    title: string;
    category: string;
    status: string;
    startAt: string;
    maxCapacity: number;
    registeredCount: number;
    attendedCount: number;
    attendanceRate: number;
    walkInCount: number;
    noShowCount: number;
    waitingListCount: number;
    avgAttendedMinutes: number;
    certificateCount: number;
    scanLogsCount: number;
  }>;
}

