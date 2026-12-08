import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. User Profiles (linked to Firebase Auth UID)
export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  studentOrStaffId: text('student_or_staff_id'),
  faculty: text('faculty'),
  department: text('department'),
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  accountType: text('account_type').notNull().default('student'), // student | faculty | staff | external
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Roles Catalog (6 core RBAC roles)
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // participant | organizer | staff | speaker | approver | admin
  nameTh: text('name_th').notNull(),
  nameEn: text('name_en').notNull(),
  description: text('description').notNull(),
});

// 3. User-Role Mapping (Many-to-Many RBAC)
export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    assignedBy: integer('assigned_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_roles_profile_role_idx').on(table.profileId, table.roleId),
  ]
);

// 4. Events & Workshops
export const events = pgTable('events', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  description: text('description').notNull(),
  category: text('category').notNull().default('workshop'), // workshop | seminar | symposium | training | orientation
  coverImageUrl: text('cover_image_url'),
  location: text('location').notNull(),
  room: text('room'),
  startAt: timestamp('start_at').notNull(),
  endAt: timestamp('end_at').notNull(),
  registrationOpenAt: timestamp('registration_open_at'),
  registrationCloseAt: timestamp('registration_close_at'),
  maxCapacity: integer('max_capacity').notNull(),
  eligibilityCriteria: text('eligibility_criteria'),
  allowedAccountTypes: jsonb('allowed_account_types')
    .$type<string[]>()
    .notNull()
    .default(['student', 'faculty', 'staff']),
  primaryOrganizerId: integer('primary_organizer_id')
    .references(() => profiles.id, { onDelete: 'restrict' })
    .notNull(),
  status: text('status').notNull().default('draft'), // draft | pending_approval | approved | published | ongoing | completed | cancelled | rejected
  allowWalkIn: boolean('allow_walk_in').notNull().default(true),
  waitingListMode: text('waiting_list_mode').notNull().default('manual_staff'), // manual_staff | auto_fifo
  certEnabled: boolean('cert_enabled').notNull().default(true),
  certMinMinutes: integer('cert_min_minutes').notNull().default(60),
  certMinPercent: integer('cert_min_percent').notNull().default(80),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Event Organizers (1 Primary + Co-Organizers)
export const eventOrganizers = pgTable(
  'event_organizers',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .references(() => events.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    roleLabel: text('role_label').notNull().default('Co-Organizer'),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('event_organizers_event_profile_idx').on(
      table.eventId,
      table.profileId
    ),
  ]
);

// 6. Event Speakers
export const eventSpeakers = pgTable('event_speakers', {
  id: serial('id').primaryKey(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  profileId: integer('profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  speakerName: text('speaker_name').notNull(),
  speakerTitle: text('speaker_title'),
  organization: text('organization'),
  bio: text('bio'),
  topic: text('topic'),
  sessionStartAt: timestamp('session_start_at'),
  sessionEndAt: timestamp('session_end_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. Dynamic Registration Form Fields
export const registrationFormFields = pgTable('registration_form_fields', {
  id: serial('id').primaryKey(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  fieldKey: text('field_key').notNull(),
  label: text('label').notNull(),
  fieldType: text('field_type').notNull().default('text'), // text | textarea | select | number | checkbox
  options: jsonb('options').$type<string[]>().default([]),
  isRequired: boolean('is_required').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
});

// 8. Registrations (Prevents duplicate email per event)
export const registrations = pgTable(
  'registrations',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .references(() => events.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    studentOrStaffId: text('student_or_staff_id'),
    faculty: text('faculty'),
    phone: text('phone'),
    registrationType: text('registration_type').notNull().default('online'), // online | walk_in | promoted_waitlist
    status: text('status').notNull().default('confirmed'), // confirmed | cancelled | checked_in | checked_out | no_show
    qrToken: text('qr_token').notNull().unique(),
    customAnswers: jsonb('custom_answers')
      .$type<Record<string, string | boolean>>()
      .notNull()
      .default({}),
    registeredByStaffId: integer('registered_by_staff_id').references(
      () => profiles.id,
      { onDelete: 'set null' }
    ),
    totalAttendedMinutes: integer('total_attended_minutes').notNull().default(0),
    isCurrentlyInside: boolean('is_currently_inside').notNull().default(false),
    registeredAt: timestamp('registered_at').defaultNow().notNull(),
    cancelledAt: timestamp('cancelled_at'),
  },
  (table) => [
    uniqueIndex('registrations_event_email_idx').on(table.eventId, table.email),
  ]
);

// 9. Waiting List
export const waitingList = pgTable(
  'waiting_list',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .references(() => events.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    studentOrStaffId: text('student_or_staff_id'),
    faculty: text('faculty'),
    phone: text('phone'),
    customAnswers: jsonb('custom_answers')
      .$type<Record<string, string | boolean>>()
      .notNull()
      .default({}),
    queuePosition: integer('queue_position').notNull(),
    status: text('status').notNull().default('waiting'), // waiting | offered | promoted | expired | cancelled
    requestedAt: timestamp('requested_at').defaultNow().notNull(),
    promotedAt: timestamp('promoted_at'),
    promotedByProfileId: integer('promoted_by_profile_id').references(
      () => profiles.id,
      { onDelete: 'set null' }
    ),
  },
  (table) => [
    uniqueIndex('waiting_list_event_email_idx').on(table.eventId, table.email),
  ]
);

// 10. Attendance Logs (Multi-entry Check-in / Check-out History)
export const attendanceLogs = pgTable('attendance_logs', {
  id: serial('id').primaryKey(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  registrationId: integer('registration_id')
    .references(() => registrations.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(), // check_in | check_out
  scannedAt: timestamp('scanned_at').defaultNow().notNull(),
  scannedByProfileId: integer('scanned_by_profile_id').references(
    () => profiles.id,
    { onDelete: 'set null' }
  ),
  scanMethod: text('scan_method').notNull().default('qr_camera'), // qr_camera | qr_manual | staff_desk
  durationMinutesFromPrev: integer('duration_minutes_from_prev'),
  note: text('note'),
});

// 11. Certificates
export const certificates = pgTable('certificates', {
  id: serial('id').primaryKey(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  registrationId: integer('registration_id')
    .references(() => registrations.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  profileId: integer('profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  certificateCode: text('certificate_code').notNull().unique(),
  recipientName: text('recipient_name').notNull(),
  attendedMinutes: integer('attended_minutes').notNull(),
  attendancePercent: integer('attendance_percent').notNull(),
  status: text('status').notNull().default('issued'), // eligible | issued | revoked
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
  issuedByProfileId: integer('issued_by_profile_id').references(
    () => profiles.id,
    { onDelete: 'set null' }
  ),
  emailSentAt: timestamp('email_sent_at'),
});

// 12. Notifications & Reminders
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  profileId: integer('profile_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  eventId: integer('event_id').references(() => events.id, {
    onDelete: 'cascade',
  }),
  type: text('type').notNull(), // registration_confirmed | waitlist_added | waitlist_promoted | event_reminder | certificate_issued | approval_update
  channel: text('channel').notNull().default('in_app'), // in_app | email_queued | email_sent
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
});

// 13. Event Approvals Workflow
export const eventApprovals = pgTable('event_approvals', {
  id: serial('id').primaryKey(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  submittedByProfileId: integer('submitted_by_profile_id').references(
    () => profiles.id,
    { onDelete: 'set null' }
  ),
  reviewedByProfileId: integer('reviewed_by_profile_id').references(
    () => profiles.id,
    { onDelete: 'set null' }
  ),
  decision: text('decision').notNull().default('pending'), // pending | approved | revision_requested | rejected
  comment: text('comment'),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

// 14. System Policies (Stores configurable draft policies / pending decisions)
export const systemPolicies = pgTable('system_policies', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedByProfileId: integer('updated_by_profile_id').references(
    () => profiles.id,
    { onDelete: 'set null' }
  ),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const profilesRelations = relations(profiles, ({ many }) => ({
  userRoles: many(userRoles),
  organizedEvents: many(events),
  registrations: many(registrations),
  notifications: many(notifications),
}));

export const rolesRelations = relations(roles, ({ many }) => ({
  userRoles: many(userRoles),
}));

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  profile: one(profiles, {
    fields: [userRoles.profileId],
    references: [profiles.id],
  }),
  role: one(roles, {
    fields: [userRoles.roleId],
    references: [roles.id],
  }),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  primaryOrganizer: one(profiles, {
    fields: [events.primaryOrganizerId],
    references: [profiles.id],
  }),
  organizers: many(eventOrganizers),
  speakers: many(eventSpeakers),
  formFields: many(registrationFormFields),
  registrations: many(registrations),
  waitingList: many(waitingList),
  attendanceLogs: many(attendanceLogs),
  certificates: many(certificates),
  approvals: many(eventApprovals),
}));

export const registrationsRelations = relations(registrations, ({ one, many }) => ({
  event: one(events, {
    fields: [registrations.eventId],
    references: [events.id],
  }),
  profile: one(profiles, {
    fields: [registrations.profileId],
    references: [profiles.id],
  }),
  attendanceLogs: many(attendanceLogs),
  certificate: one(certificates, {
    fields: [registrations.id],
    references: [certificates.registrationId],
  }),
}));

export const attendanceLogsRelations = relations(attendanceLogs, ({ one }) => ({
  event: one(events, {
    fields: [attendanceLogs.eventId],
    references: [events.id],
  }),
  registration: one(registrations, {
    fields: [attendanceLogs.registrationId],
    references: [registrations.id],
  }),
}));
