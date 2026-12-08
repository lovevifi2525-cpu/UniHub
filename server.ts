import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  attendanceLogs,
  certificates,
  eventApprovals,
  eventOrganizers,
  eventSpeakers,
  events,
  notifications,
  profiles,
  registrationFormFields,
  registrations,
  roles,
  systemPolicies,
  userRoles,
  waitingList,
} from './src/db/schema.ts';
import {
  createNotification,
  ensureBaselineData,
  generateCertificateCode,
  generateQrToken,
  getEnrichedEvents,
  getSystemPolicies,
  type RoleCode,
} from './src/db/helpers.ts';
import {
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthRequest,
} from './src/middleware/auth.ts';

const app = express();
app.use(express.json({ limit: '5mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Public non-secret auth configuration (Microsoft Entra ID tenant ID for university SSO)
app.get('/api/auth/config', (_req, res) => {
  const microsoftTenantId = (
    process.env.MICROSOFT_TENANT_ID ||
    process.env.VITE_MICROSOFT_TENANT_ID ||
    '0ecb7c82-1b84-4b36-adef-2081b5c1125b'
  ).trim();
  res.json({
    microsoftTenantId,
    universityDomain: 'live4.utcc.ac.th',
  });
});

// Get current authenticated user profile, roles & notifications
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const unreadRows = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.profileId, auth.profile.id),
          eq(notifications.isRead, false)
        )
      );
    const policies = await getSystemPolicies();
    res.json({
      profile: auth.profile,
      roles: auth.roles,
      roleDetails: auth.roleDetails,
      unreadNotifications: unreadRows.length,
      policies,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to load profile';
    res.status(500).json({ error: msg });
  }
});

// Update own profile
app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const { fullName, studentOrStaffId, faculty, department, phone, accountType } =
      req.body || {};

    const [updated] = await db
      .update(profiles)
      .set({
        fullName:
          typeof fullName === 'string' && fullName.trim()
            ? fullName.trim()
            : auth.profile.fullName,
        studentOrStaffId:
          studentOrStaffId !== undefined
            ? String(studentOrStaffId || '').trim() || null
            : auth.profile.studentOrStaffId,
        faculty:
          faculty !== undefined
            ? String(faculty || '').trim() || null
            : auth.profile.faculty,
        department:
          department !== undefined
            ? String(department || '').trim() || null
            : auth.profile.department,
        phone:
          phone !== undefined
            ? String(phone || '').trim() || null
            : auth.profile.phone,
        accountType:
          typeof accountType === 'string' &&
          ['student', 'faculty', 'staff', 'external'].includes(accountType)
            ? accountType
            : auth.profile.accountType,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, auth.profile.id))
      .returning();

    res.json({ profile: updated });
  } catch (error) {
    console.error('Update profile failed:', error);
    res.status(500).json({ error: 'ไม่สามารถอัปเดตข้อมูลโปรไฟล์ได้' });
  }
});

// Get system policies & Pending Decisions
app.get('/api/policies', async (_req, res) => {
  try {
    const policies = await getSystemPolicies();
    res.json({ policies });
  } catch (error) {
    console.error('Load policies failed:', error);
    res.status(500).json({ error: 'ไม่สามารถโหลดนโยบายระบบได้' });
  }
});

// Admin: Update system policies / Pending Decisions
app.patch(
  '/api/policies',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const auth = req.auth!;
      const value = req.body?.policies;
      if (!value || typeof value !== 'object') {
        return res.status(400).json({ error: 'ข้อมูลนโยบายไม่ถูกต้อง' });
      }

      const [updated] = await db
        .insert(systemPolicies)
        .values({
          key: 'pending_decisions',
          value,
          updatedByProfileId: auth.profile.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemPolicies.key,
          set: {
            value,
            updatedByProfileId: auth.profile.id,
            updatedAt: new Date(),
          },
        })
        .returning();

      res.json({ policies: updated.value });
    } catch (error) {
      console.error('Update policies failed:', error);
      res.status(500).json({ error: 'ไม่สามารถบันทึกนโยบายระบบได้' });
    }
  }
);

// List events (public shows published/ongoing/completed; privileged roles see drafts & pending)
app.get('/api/events', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth;
    const allEvents = await getEnrichedEvents(auth?.profile.id);
    const isPrivileged =
      auth?.roles.some((r) =>
        ['organizer', 'staff', 'approver', 'admin', 'speaker'].includes(r)
      ) ?? false;

    const visibleEvents = isPrivileged
      ? allEvents
      : allEvents.filter((e) =>
          ['published', 'ongoing', 'completed'].includes(e.status)
        );

    res.json({ events: visibleEvents });
  } catch (error) {
    console.error('List events failed:', error);
    res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลกิจกรรมได้' });
  }
});

// Get single event detail
app.get('/api/events/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params.id);
    if (!Number.isFinite(eventId)) {
      return res.status(400).json({ error: 'รหัสกิจกรรมไม่ถูกต้อง' });
    }
    const auth = req.auth;
    const allEvents = await getEnrichedEvents(auth?.profile.id);
    const evt = allEvents.find((e) => e.id === eventId);
    if (!evt) {
      return res.status(404).json({ error: 'ไม่พบกิจกรรมที่ต้องการ' });
    }

    const approvals = await db
      .select({
        id: eventApprovals.id,
        decision: eventApprovals.decision,
        comment: eventApprovals.comment,
        submittedAt: eventApprovals.submittedAt,
        reviewedAt: eventApprovals.reviewedAt,
        reviewerName: profiles.fullName,
      })
      .from(eventApprovals)
      .leftJoin(profiles, eq(eventApprovals.reviewedByProfileId, profiles.id))
      .where(eq(eventApprovals.eventId, eventId))
      .orderBy(desc(eventApprovals.submittedAt));

    res.json({ event: evt, approvals });
  } catch (error) {
    console.error('Get event detail failed:', error);
    res.status(500).json({ error: 'ไม่สามารถโหลดรายละเอียดกิจกรรมได้' });
  }
});

// Create Event (FR01)
app.post(
  '/api/events',
  requireAuth,
  requireRole(['organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const auth = req.auth!;
      const body = req.body || {};
      const {
        title,
        subtitle,
        description,
        category,
        coverImageUrl,
        location,
        room,
        startAt,
        endAt,
        maxCapacity,
        eligibilityCriteria,
        allowedAccountTypes,
        allowWalkIn,
        waitingListMode,
        certEnabled,
        certMinMinutes,
        certMinPercent,
        submitForApproval,
        speakers,
        formFields,
      } = body;

      if (!title || !description || !location || !startAt || !endAt) {
        return res
          .status(400)
          .json({ error: 'กรุณากรอกชื่อกิจกรรม รายละเอียด สถานที่ และวันเวลาให้ครบถ้วน' });
      }

      const cap = Number(maxCapacity);
      if (!Number.isFinite(cap) || cap < 1) {
        return res.status(400).json({ error: 'จำนวนผู้เข้าร่วมสูงสุดต้องมากกว่า 0' });
      }

      const start = new Date(startAt);
      const end = new Date(endAt);
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
        return res
          .status(400)
          .json({ error: 'เวลาสิ้นสุดกิจกรรมต้องอยู่หลังเวลาเริ่มต้น' });
      }

      const policies = await getSystemPolicies();
      const requireApproval =
        policies?.approvalWorkflow?.requireApprovalBeforePublish ?? true;

      let initialStatus = 'draft';
      if (submitForApproval) {
        initialStatus = requireApproval ? 'pending_approval' : 'published';
      } else if (body.status === 'published' && auth.roles.includes('admin')) {
        initialStatus = 'published';
      }

      const code = `EVT-${new Date().getFullYear()}-${String(
        Math.floor(100 + Math.random() * 900)
      )}`;

      const [created] = await db
        .insert(events)
        .values({
          code,
          title: String(title).trim(),
          subtitle: subtitle ? String(subtitle).trim() : null,
          description: String(description).trim(),
          category: category || 'workshop',
          coverImageUrl:
            coverImageUrl || '/src/assets/images/workshop_ai_lab_1794832824361.jpg',
          location: String(location).trim(),
          room: room ? String(room).trim() : null,
          startAt: start,
          endAt: end,
          registrationOpenAt: new Date(),
          registrationCloseAt: end,
          maxCapacity: cap,
          eligibilityCriteria: eligibilityCriteria
            ? String(eligibilityCriteria).trim()
            : null,
          allowedAccountTypes: Array.isArray(allowedAccountTypes)
            ? allowedAccountTypes
            : ['student', 'faculty', 'staff'],
          primaryOrganizerId: auth.profile.id,
          status: initialStatus,
          allowWalkIn: allowWalkIn !== false,
          waitingListMode:
            waitingListMode === 'auto_fifo' ? 'auto_fifo' : 'manual_staff',
          certEnabled: certEnabled !== false,
          certMinMinutes: Number(certMinMinutes) || 60,
          certMinPercent: Number(certMinPercent) || 80,
        })
        .returning();

      // Primary Organizer mapping (Rule: 1 primary organizer per event)
      await db.insert(eventOrganizers).values({
        eventId: created.id,
        profileId: auth.profile.id,
        isPrimary: true,
        roleLabel: 'Primary Organizer',
      });

      // Speakers
      if (Array.isArray(speakers) && speakers.length > 0) {
        const validSpeakers = speakers.filter(
          (s: { speakerName?: string }) => s && String(s.speakerName || '').trim()
        );
        if (validSpeakers.length > 0) {
          await db.insert(eventSpeakers).values(
            validSpeakers.map(
              (s: {
                speakerName: string;
                speakerTitle?: string;
                organization?: string;
                topic?: string;
                bio?: string;
              }) => ({
                eventId: created.id,
                speakerName: String(s.speakerName).trim(),
                speakerTitle: s.speakerTitle ? String(s.speakerTitle).trim() : null,
                organization: s.organization ? String(s.organization).trim() : null,
                topic: s.topic ? String(s.topic).trim() : null,
                bio: s.bio ? String(s.bio).trim() : null,
              })
            )
          );
        }
      }

      // Custom registration form fields
      if (Array.isArray(formFields) && formFields.length > 0) {
        const validFields = formFields.filter(
          (f: { label?: string }) => f && String(f.label || '').trim()
        );
        if (validFields.length > 0) {
          await db.insert(registrationFormFields).values(
            validFields.map(
              (
                f: {
                  fieldKey?: string;
                  label: string;
                  fieldType?: string;
                  options?: string[];
                  isRequired?: boolean;
                },
                idx: number
              ) => ({
                eventId: created.id,
                fieldKey:
                  f.fieldKey?.trim() ||
                  `custom_field_${idx + 1}_${Date.now().toString(36)}`,
                label: String(f.label).trim(),
                fieldType: f.fieldType || 'text',
                options: Array.isArray(f.options) ? f.options : [],
                isRequired: Boolean(f.isRequired),
                sortOrder: idx + 1,
              })
            )
          );
        }
      }

      if (initialStatus === 'pending_approval') {
        await db.insert(eventApprovals).values({
          eventId: created.id,
          submittedByProfileId: auth.profile.id,
          decision: 'pending',
          comment: 'ส่งคำขออนุมัติเปิดจัดกิจกรรม',
        });
      }

      res.status(201).json({ event: created });
    } catch (error) {
      console.error('Create event failed:', error);
      res.status(500).json({ error: 'ไม่สามารถสร้างกิจกรรมได้' });
    }
  }
);

// Update Event (FR01)
app.patch(
  '/api/events/:id',
  requireAuth,
  requireRole(['organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const auth = req.auth!;
      const [existing] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);

      if (!existing) {
        return res.status(404).json({ error: 'ไม่พบกิจกรรม' });
      }

      const isAdmin = auth.roles.includes('admin');
      if (!isAdmin && existing.primaryOrganizerId !== auth.profile.id) {
        return res
          .status(403)
          .json({ error: 'เฉพาะ Primary Organizer หรือ Admin เท่านั้นที่แก้ไขกิจกรรมนี้ได้' });
      }

      const b = req.body || {};
      const [updated] = await db
        .update(events)
        .set({
          title: b.title !== undefined ? String(b.title).trim() : existing.title,
          subtitle:
            b.subtitle !== undefined
              ? String(b.subtitle || '').trim() || null
              : existing.subtitle,
          description:
            b.description !== undefined
              ? String(b.description).trim()
              : existing.description,
          category: b.category || existing.category,
          location:
            b.location !== undefined ? String(b.location).trim() : existing.location,
          room:
            b.room !== undefined
              ? String(b.room || '').trim() || null
              : existing.room,
          startAt: b.startAt ? new Date(b.startAt) : existing.startAt,
          endAt: b.endAt ? new Date(b.endAt) : existing.endAt,
          maxCapacity:
            b.maxCapacity !== undefined
              ? Math.max(1, Number(b.maxCapacity))
              : existing.maxCapacity,
          eligibilityCriteria:
            b.eligibilityCriteria !== undefined
              ? String(b.eligibilityCriteria || '').trim() || null
              : existing.eligibilityCriteria,
          allowWalkIn:
            b.allowWalkIn !== undefined ? Boolean(b.allowWalkIn) : existing.allowWalkIn,
          waitingListMode: b.waitingListMode || existing.waitingListMode,
          certEnabled:
            b.certEnabled !== undefined ? Boolean(b.certEnabled) : existing.certEnabled,
          certMinMinutes:
            b.certMinMinutes !== undefined
              ? Number(b.certMinMinutes)
              : existing.certMinMinutes,
          certMinPercent:
            b.certMinPercent !== undefined
              ? Number(b.certMinPercent)
              : existing.certMinPercent,
          status: b.status || existing.status,
          updatedAt: new Date(),
        })
        .where(eq(events.id, eventId))
        .returning();

      // Update form fields if provided
      if (Array.isArray(b.formFields)) {
        await db
          .delete(registrationFormFields)
          .where(eq(registrationFormFields.eventId, eventId));
        const validFields = b.formFields.filter(
          (f: { label?: string }) => f && String(f.label || '').trim()
        );
        if (validFields.length > 0) {
          await db.insert(registrationFormFields).values(
            validFields.map(
              (
                f: {
                  fieldKey?: string;
                  label: string;
                  fieldType?: string;
                  options?: string[];
                  isRequired?: boolean;
                },
                idx: number
              ) => ({
                eventId,
                fieldKey:
                  f.fieldKey?.trim() ||
                  `custom_field_${idx + 1}_${Date.now().toString(36)}`,
                label: String(f.label).trim(),
                fieldType: f.fieldType || 'text',
                options: Array.isArray(f.options) ? f.options : [],
                isRequired: Boolean(f.isRequired),
                sortOrder: idx + 1,
              })
            )
          );
        }
      }

      // Update speakers if provided
      if (Array.isArray(b.speakers)) {
        await db.delete(eventSpeakers).where(eq(eventSpeakers.eventId, eventId));
        const validSpeakers = b.speakers.filter(
          (s: { speakerName?: string }) => s && String(s.speakerName || '').trim()
        );
        if (validSpeakers.length > 0) {
          await db.insert(eventSpeakers).values(
            validSpeakers.map(
              (s: {
                speakerName: string;
                speakerTitle?: string;
                organization?: string;
                topic?: string;
                bio?: string;
              }) => ({
                eventId,
                speakerName: String(s.speakerName).trim(),
                speakerTitle: s.speakerTitle ? String(s.speakerTitle).trim() : null,
                organization: s.organization ? String(s.organization).trim() : null,
                topic: s.topic ? String(s.topic).trim() : null,
                bio: s.bio ? String(s.bio).trim() : null,
              })
            )
          );
        }
      }

      res.json({ event: updated });
    } catch (error) {
      console.error('Update event failed:', error);
      res.status(500).json({ error: 'ไม่สามารถอัปเดตกิจกรรมได้' });
    }
  }
);

// Submit Event for Approval
app.post(
  '/api/events/:id/submit-approval',
  requireAuth,
  requireRole(['organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const auth = req.auth!;
      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      await db
        .update(events)
        .set({ status: 'pending_approval', updatedAt: new Date() })
        .where(eq(events.id, eventId));

      await db.insert(eventApprovals).values({
        eventId,
        submittedByProfileId: auth.profile.id,
        decision: 'pending',
        comment: req.body?.comment || 'ส่งคำขออนุมัติจัดกิจกรรม',
      });

      res.json({ ok: true, status: 'pending_approval' });
    } catch (error) {
      console.error('Submit approval failed:', error);
      res.status(500).json({ error: 'ไม่สามารถส่งคำขออนุมัติได้' });
    }
  }
);

// Approve / Request Revision / Reject Event (Approver / Management)
app.post(
  '/api/events/:id/approve',
  requireAuth,
  requireRole(['approver', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const auth = req.auth!;
      const { decision, comment, publishImmediately } = req.body || {};

      if (!['approved', 'revision_requested', 'rejected'].includes(decision)) {
        return res.status(400).json({ error: 'สถานะการพิจารณาไม่ถูกต้อง' });
      }

      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      let nextEventStatus = evt.status;
      if (decision === 'approved') {
        nextEventStatus = publishImmediately !== false ? 'published' : 'approved';
      } else if (decision === 'revision_requested') {
        nextEventStatus = 'draft';
      } else if (decision === 'rejected') {
        nextEventStatus = 'rejected';
      }

      await db
        .update(events)
        .set({ status: nextEventStatus, updatedAt: new Date() })
        .where(eq(events.id, eventId));

      await db.insert(eventApprovals).values({
        eventId,
        submittedByProfileId: evt.primaryOrganizerId,
        reviewedByProfileId: auth.profile.id,
        decision,
        comment: comment ? String(comment).trim() : null,
        reviewedAt: new Date(),
      });

      await createNotification({
        profileId: evt.primaryOrganizerId,
        eventId,
        type: 'approval_update',
        title:
          decision === 'approved'
            ? `กิจกรรม "${evt.title}" ได้รับการอนุมัติแล้ว`
            : decision === 'revision_requested'
              ? `กิจกรรม "${evt.title}" ถูกส่งกลับเพื่อแก้ไข`
              : `กิจกรรม "${evt.title}" ไม่ผ่านการอนุมัติ`,
        message: comment
          ? `ความเห็นจากผู้อนุมัติ: ${comment}`
          : `ดำเนินการโดย ${auth.profile.fullName}`,
      });

      res.json({ ok: true, status: nextEventStatus });
    } catch (error) {
      console.error('Approve event failed:', error);
      res.status(500).json({ error: 'ไม่สามารถบันทึกผลการอนุมัติได้' });
    }
  }
);

// Participant Registration (FR02 + FR03 Waiting List)
app.post('/api/events/:id/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params.id);
    const auth = req.auth!;
    const body = req.body || {};

    const [evt] = await db
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

    if (!['published', 'ongoing'].includes(evt.status)) {
      return res
        .status(400)
        .json({ error: 'กิจกรรมนี้ยังไม่เปิดรับลงทะเบียนในขณะนี้' });
    }

    // Optional strict university domain check from Pending Decisions policy
    const policies = await getSystemPolicies();
    if (policies?.notificationAndAuthPolicy?.strictUniversityEmailDomain) {
      const allowedDomains: string[] =
        policies.notificationAndAuthPolicy.allowedDomains || ['ac.th'];
      const emailDomain = auth.profile.email.split('@')[1] || '';
      const validDomain = allowedDomains.some(
        (d) => emailDomain === d || emailDomain.endsWith(`.${d}`)
      );
      if (!validDomain) {
        return res.status(403).json({
          error: `นโยบายระบบกำหนดให้ใช้อีเมลมหาวิทยาลัย (${allowedDomains.join(', ')}) ในการลงทะเบียน`,
        });
      }
    }

    const fullName = String(body.fullName || auth.profile.fullName).trim();
    const email = auth.profile.email.toLowerCase();
    const studentOrStaffId =
      String(body.studentOrStaffId || auth.profile.studentOrStaffId || '').trim() ||
      null;
    const faculty =
      String(body.faculty || auth.profile.faculty || '').trim() || null;
    const phone = String(body.phone || auth.profile.phone || '').trim() || null;
    const customAnswers =
      body.customAnswers && typeof body.customAnswers === 'object'
        ? body.customAnswers
        : {};

    // Prevent duplicate registration
    const existingReg = await db
      .select()
      .from(registrations)
      .where(
        and(
          eq(registrations.eventId, eventId),
          eq(registrations.email, email),
          ne(registrations.status, 'cancelled')
        )
      )
      .limit(1);

    if (existingReg.length > 0) {
      return res
        .status(409)
        .json({ error: 'คุณได้ลงทะเบียนเข้าร่วมกิจกรรมนี้ไปแล้ว ไม่สามารถลงทะเบียนซ้ำได้' });
    }

    const existingWait = await db
      .select()
      .from(waitingList)
      .where(
        and(
          eq(waitingList.eventId, eventId),
          eq(waitingList.email, email),
          eq(waitingList.status, 'waiting')
        )
      )
      .limit(1);

    if (existingWait.length > 0) {
      return res
        .status(409)
        .json({ error: 'คุณอยู่ในรายการ Waiting List ของกิจกรรมนี้แล้ว' });
    }

    // Sync profile details if user filled them during registration
    await db
      .update(profiles)
      .set({
        fullName,
        studentOrStaffId: studentOrStaffId || auth.profile.studentOrStaffId,
        faculty: faculty || auth.profile.faculty,
        phone: phone || auth.profile.phone,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, auth.profile.id));

    // Check active confirmed/checked-in capacity
    const activeRegs = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.eventId, eventId),
          ne(registrations.status, 'cancelled')
        )
      );

    if (activeRegs.length >= evt.maxCapacity) {
      // Event is full -> Place in Waiting List (FR03)
      const waitRows = await db
        .select({ queuePosition: waitingList.queuePosition })
        .from(waitingList)
        .where(eq(waitingList.eventId, eventId))
        .orderBy(desc(waitingList.queuePosition))
        .limit(1);

      const nextPos = (waitRows[0]?.queuePosition || 0) + 1;

      // Remove cancelled/expired previous waitlist entry if exists to allow re-joining
      await db
        .delete(waitingList)
        .where(
          and(eq(waitingList.eventId, eventId), eq(waitingList.email, email))
        );

      const [waitEntry] = await db
        .insert(waitingList)
        .values({
          eventId,
          profileId: auth.profile.id,
          fullName,
          email,
          studentOrStaffId,
          faculty,
          phone,
          customAnswers,
          queuePosition: nextPos,
          status: 'waiting',
        })
        .returning();

      await createNotification({
        profileId: auth.profile.id,
        eventId,
        type: 'waitlist_added',
        channel: 'email_queued',
        title: `เข้าสู่คิวสำรอง (Waiting List) ลำดับที่ #${nextPos}`,
        message: `กิจกรรม "${evt.title}" เต็มจำนวนแล้ว ระบบได้บันทึกคุณในลำดับคิวสำรองที่ #${nextPos}`,
      });

      return res.status(201).json({
        mode: 'waitlist',
        waitlist: waitEntry,
        message: `ที่นั่งเต็มแล้ว ระบบบันทึกคุณเข้าสู่ Waiting List ลำดับที่ #${nextPos}`,
      });
    }

    // Clear any prior cancelled registration row for same (eventId, email)
    await db
      .delete(registrations)
      .where(
        and(
          eq(registrations.eventId, eventId),
          eq(registrations.email, email),
          eq(registrations.status, 'cancelled')
        )
      );

    const qrToken = generateQrToken(evt.code);
    const [reg] = await db
      .insert(registrations)
      .values({
        eventId,
        profileId: auth.profile.id,
        fullName,
        email,
        studentOrStaffId,
        faculty,
        phone,
        registrationType: 'online',
        status: 'confirmed',
        qrToken,
        customAnswers,
      })
      .returning();

    await createNotification({
      profileId: auth.profile.id,
      eventId,
      type: 'registration_confirmed',
      channel: 'email_queued',
      title: `ยืนยันการลงทะเบียน: ${evt.title}`,
      message: `รหัส QR Check-in ของคุณคือ ${qrToken} สถานที่: ${evt.location}`,
    });

    res.status(201).json({
      mode: 'registered',
      registration: reg,
      message: 'ลงทะเบียนสำเร็จ และสร้าง QR Code ประจำตัวเรียบร้อยแล้ว',
    });
  } catch (error) {
    console.error('Register event failed:', error);
    res.status(500).json({ error: 'ไม่สามารถลงทะเบียนได้ กรุณาลองใหม่อีกครั้ง' });
  }
});

// My Registrations, Waitlists & Certificates
app.get('/api/my/registrations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const myRegs = await db
      .select()
      .from(registrations)
      .where(eq(registrations.profileId, auth.profile.id))
      .orderBy(desc(registrations.registeredAt));

    const myWaitlists = await db
      .select()
      .from(waitingList)
      .where(eq(waitingList.profileId, auth.profile.id))
      .orderBy(desc(waitingList.requestedAt));

    const myCerts = await db
      .select()
      .from(certificates)
      .where(eq(certificates.profileId, auth.profile.id))
      .orderBy(desc(certificates.issuedAt));

    const allEvents = await db.select().from(events);
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));

    const regLogs =
      myRegs.length > 0
        ? await db
            .select()
            .from(attendanceLogs)
            .where(eq(attendanceLogs.registrationId, myRegs[0].id))
        : [];

    // Fetch logs for all user registrations
    const allLogs = await db
      .select()
      .from(attendanceLogs)
      .orderBy(desc(attendanceLogs.scannedAt));

    const myRegIds = new Set(myRegs.map((r) => r.id));

    res.json({
      registrations: myRegs.map((r) => ({
        ...r,
        event: eventMap.get(r.eventId) || null,
        certificate: myCerts.find((c) => c.registrationId === r.id) || null,
        logs: allLogs.filter((l) => l.registrationId === r.id),
      })),
      waitlists: myWaitlists.map((w) => ({
        ...w,
        event: eventMap.get(w.eventId) || null,
      })),
      certificates: myCerts.map((c) => ({
        ...c,
        event: eventMap.get(c.eventId) || null,
      })),
      _unused: regLogs.length === -1 || myRegIds.size === -1 ? true : undefined,
    });
  } catch (error) {
    console.error('Get my registrations failed:', error);
    res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลการลงทะเบียนของคุณได้' });
  }
});

// Cancel Registration (+ auto-promote FIFO if configured)
app.post('/api/registrations/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const regId = Number(req.params.id);
    const auth = req.auth!;
    const [reg] = await db
      .select()
      .from(registrations)
      .where(eq(registrations.id, regId))
      .limit(1);

    if (!reg) return res.status(404).json({ error: 'ไม่พบข้อมูลการลงทะเบียน' });

    const isPrivileged = auth.roles.some((r) =>
      ['organizer', 'staff', 'admin'].includes(r)
    );
    if (!isPrivileged && reg.profileId !== auth.profile.id) {
      return res.status(403).json({ error: 'ไม่มีสิทธิ์ยกเลิกการลงทะเบียนนี้' });
    }

    await db
      .update(registrations)
      .set({ status: 'cancelled', cancelledAt: new Date(), isCurrentlyInside: false })
      .where(eq(registrations.id, regId));

    const [evt] = await db
      .select()
      .from(events)
      .where(eq(events.id, reg.eventId))
      .limit(1);

    let promotedUser: { fullName: string; email: string } | null = null;
    if (evt && evt.waitingListMode === 'auto_fifo') {
      const [nextInQueue] = await db
        .select()
        .from(waitingList)
        .where(
          and(eq(waitingList.eventId, evt.id), eq(waitingList.status, 'waiting'))
        )
        .orderBy(asc(waitingList.queuePosition), asc(waitingList.requestedAt))
        .limit(1);

      if (nextInQueue) {
        const qrToken = generateQrToken(evt.code);
        await db.insert(registrations).values({
          eventId: evt.id,
          profileId: nextInQueue.profileId,
          fullName: nextInQueue.fullName,
          email: nextInQueue.email,
          studentOrStaffId: nextInQueue.studentOrStaffId,
          faculty: nextInQueue.faculty,
          phone: nextInQueue.phone,
          registrationType: 'promoted_waitlist',
          status: 'confirmed',
          qrToken,
          customAnswers: nextInQueue.customAnswers,
        });
        await db
          .update(waitingList)
          .set({
            status: 'promoted',
            promotedAt: new Date(),
            promotedByProfileId: auth.profile.id,
          })
          .where(eq(waitingList.id, nextInQueue.id));

        if (nextInQueue.profileId) {
          await createNotification({
            profileId: nextInQueue.profileId,
            eventId: evt.id,
            type: 'waitlist_promoted',
            channel: 'email_queued',
            title: `เลื่อนสิทธิ์จาก Waiting List สำเร็จ: ${evt.title}`,
            message: `มีที่นั่งว่างและระบบได้เลื่อนคุณเป็นผู้เข้าร่วมยืนยันสิทธิ์แล้ว QR Code: ${qrToken}`,
          });
        }
        promotedUser = {
          fullName: nextInQueue.fullName,
          email: nextInQueue.email,
        };
      }
    }

    res.json({ ok: true, promotedUser });
  } catch (error) {
    console.error('Cancel registration failed:', error);
    res.status(500).json({ error: 'ไม่สามารถยกเลิกการลงทะเบียนได้' });
  }
});

// Waiting List Management (FR03)
app.get(
  '/api/events/:id/waiting-list',
  requireAuth,
  requireRole(['organizer', 'staff', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const list = await db
        .select()
        .from(waitingList)
        .where(eq(waitingList.eventId, eventId))
        .orderBy(asc(waitingList.queuePosition), asc(waitingList.requestedAt));
      res.json({ waitingList: list });
    } catch (error) {
      console.error('Get waiting list failed:', error);
      res.status(500).json({ error: 'ไม่สามารถดึงรายการ Waiting List ได้' });
    }
  }
);

app.post(
  '/api/waiting-list/:id/promote',
  requireAuth,
  requireRole(['organizer', 'staff', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const waitId = Number(req.params.id);
      const auth = req.auth!;
      const allowOverCapacity = Boolean(req.body?.allowOverCapacity);

      const [waitEntry] = await db
        .select()
        .from(waitingList)
        .where(eq(waitingList.id, waitId))
        .limit(1);
      if (!waitEntry) {
        return res.status(404).json({ error: 'ไม่พบข้อมูลคิวสำรอง' });
      }
      if (waitEntry.status !== 'waiting' && waitEntry.status !== 'offered') {
        return res
          .status(400)
          .json({ error: 'รายการคิวสำรองนี้ถูกดำเนินการไปแล้ว' });
      }

      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, waitEntry.eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      const activeRegs = await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, evt.id),
            ne(registrations.status, 'cancelled')
          )
        );

      if (activeRegs.length >= evt.maxCapacity && !allowOverCapacity) {
        return res.status(409).json({
          error: `ขณะนี้ที่นั่งเต็ม (${activeRegs.length}/${evt.maxCapacity}) กรุณายกเลิกสิทธิ์ว่างก่อน หรือเลือกอนุญาตขยายที่นั่งหน้างาน`,
        });
      }

      const qrToken = generateQrToken(evt.code);
      const [reg] = await db
        .insert(registrations)
        .values({
          eventId: evt.id,
          profileId: waitEntry.profileId,
          fullName: waitEntry.fullName,
          email: waitEntry.email,
          studentOrStaffId: waitEntry.studentOrStaffId,
          faculty: waitEntry.faculty,
          phone: waitEntry.phone,
          registrationType: 'promoted_waitlist',
          status: 'confirmed',
          qrToken,
          customAnswers: waitEntry.customAnswers,
          registeredByStaffId: auth.profile.id,
        })
        .returning();

      await db
        .update(waitingList)
        .set({
          status: 'promoted',
          promotedAt: new Date(),
          promotedByProfileId: auth.profile.id,
        })
        .where(eq(waitingList.id, waitId));

      if (waitEntry.profileId) {
        await createNotification({
          profileId: waitEntry.profileId,
          eventId: evt.id,
          type: 'waitlist_promoted',
          channel: 'email_queued',
          title: `ได้รับการเลื่อนสิทธิ์เข้าร่วมกิจกรรม: ${evt.title}`,
          message: `เจ้าหน้าที่ได้เลื่อนคิวสำรองของคุณเป็นผู้เข้าร่วมยืนยันสิทธิ์แล้ว QR Code: ${qrToken}`,
        });
      }

      res.json({ ok: true, registration: reg });
    } catch (error) {
      console.error('Promote waiting list failed:', error);
      res.status(500).json({ error: 'ไม่สามารถเลื่อนคิวสำรองได้' });
    }
  }
);

app.post(
  '/api/waiting-list/:id/remove',
  requireAuth,
  requireRole(['organizer', 'staff', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const waitId = Number(req.params.id);
      await db
        .update(waitingList)
        .set({ status: 'cancelled' })
        .where(eq(waitingList.id, waitId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Remove waiting list failed:', error);
      res.status(500).json({ error: 'ไม่สามารถลบรายการคิวสำรองได้' });
    }
  }
);

// QR Code Check-in / Check-out (FR05)
app.post(
  '/api/attendance/scan',
  requireAuth,
  requireRole(['staff', 'organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const auth = req.auth!;
      const { qrToken, eventId, mode = 'auto', scanMethod = 'qr_camera', note } =
        req.body || {};

      if (!qrToken || typeof qrToken !== 'string') {
        return res.status(400).json({ error: 'กรุณาระบุหรือสแกนรหัส QR Code' });
      }

      const cleanToken = qrToken.trim();
      const [reg] = await db
        .select()
        .from(registrations)
        .where(eq(registrations.qrToken, cleanToken))
        .limit(1);

      if (!reg) {
        return res
          .status(404)
          .json({ error: `ไม่พบข้อมูลผู้ลงทะเบียนสำหรับรหัส QR: ${cleanToken}` });
      }

      if (eventId && Number(eventId) !== reg.eventId) {
        return res.status(400).json({
          error: 'QR Code นี้เป็นของกิจกรรมอื่น ไม่ตรงกับกิจกรรมที่เลือกอยู่',
        });
      }

      if (reg.status === 'cancelled') {
        return res
          .status(403)
          .json({ error: 'สิทธิ์การลงทะเบียนนี้ถูกยกเลิกแล้ว ไม่อนุญาตให้เข้างาน' });
      }

      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, reg.eventId))
        .limit(1);

      // Duplicate rapid scan guard (within 20 seconds)
      const [latestLog] = await db
        .select()
        .from(attendanceLogs)
        .where(eq(attendanceLogs.registrationId, reg.id))
        .orderBy(desc(attendanceLogs.scannedAt))
        .limit(1);

      const now = new Date();
      if (latestLog) {
        const diffSec = (now.getTime() - new Date(latestLog.scannedAt).getTime()) / 1000;
        if (diffSec < 20) {
          return res.status(409).json({
            error: `ป้องกันการสแกนซ้ำ: เพิ่งสแกน ${latestLog.action === 'check_in' ? 'Check-in' : 'Check-out'} ให้ ${reg.fullName} เมื่อ ${Math.max(1, Math.round(diffSec))} วินาทีที่แล้ว`,
          });
        }
      }

      let actionToPerform: 'check_in' | 'check_out';
      if (mode === 'check_in') {
        if (reg.isCurrentlyInside) {
          return res.status(409).json({
            error: `${reg.fullName} ได้ Check-in อยู่ในงานแล้ว ไม่สามารถ Check-in ซ้ำได้`,
          });
        }
        actionToPerform = 'check_in';
      } else if (mode === 'check_out') {
        if (!reg.isCurrentlyInside) {
          return res.status(409).json({
            error: `${reg.fullName} ยังไม่ได้ Check-in เข้างาน จึงไม่สามารถ Check-out ได้`,
          });
        }
        actionToPerform = 'check_out';
      } else {
        actionToPerform = reg.isCurrentlyInside ? 'check_out' : 'check_in';
      }

      let sessionMinutes = 0;
      let newTotalMinutes = reg.totalAttendedMinutes;

      if (actionToPerform === 'check_out' && latestLog && latestLog.action === 'check_in') {
        sessionMinutes = Math.max(
          1,
          Math.round(
            (now.getTime() - new Date(latestLog.scannedAt).getTime()) / 60000
          )
        );
        newTotalMinutes += sessionMinutes;
      }

      const [createdLog] = await db
        .insert(attendanceLogs)
        .values({
          eventId: reg.eventId,
          registrationId: reg.id,
          action: actionToPerform,
          scannedAt: now,
          scannedByProfileId: auth.profile.id,
          scanMethod,
          durationMinutesFromPrev:
            actionToPerform === 'check_out' ? sessionMinutes : null,
          note: note ? String(note).trim() : null,
        })
        .returning();

      const [updatedReg] = await db
        .update(registrations)
        .set({
          status: actionToPerform === 'check_in' ? 'checked_in' : 'checked_out',
          isCurrentlyInside: actionToPerform === 'check_in',
          totalAttendedMinutes: newTotalMinutes,
        })
        .where(eq(registrations.id, reg.id))
        .returning();

      res.json({
        ok: true,
        action: actionToPerform,
        sessionMinutes,
        registration: updatedReg,
        event: evt,
        log: createdLog,
        message:
          actionToPerform === 'check_in'
            ? `เช็กอินสำเร็จ: ${reg.fullName}`
            : `เช็กเอาต์สำเร็จ: ${reg.fullName} (+${sessionMinutes} นาที, รวม ${newTotalMinutes} นาที)`,
      });
    } catch (error) {
      console.error('QR scan failed:', error);
      res.status(500).json({ error: 'เกิดข้อผิดพลาดในการบันทึกการสแกน QR Code' });
    }
  }
);

// Participant Self Check-in / Check-out via Event QR
app.post(
  '/api/events/:id/self-checkin',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const auth = req.auth!;
      const mode = String(req.body?.mode || 'auto');

      if (!Number.isFinite(eventId)) {
        return res.status(400).json({ error: 'รหัสกิจกรรมไม่ถูกต้อง' });
      }

      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);

      if (!evt) {
        return res.status(404).json({ error: 'ไม่พบกิจกรรมนี้ในระบบ' });
      }

      if (!['published', 'ongoing'].includes(evt.status)) {
        return res.status(400).json({
          error: 'กิจกรรมนี้ยังไม่เปิดให้เช็กอินหรือปิดกิจกรรมแล้ว',
        });
      }

      const [reg] = await db
        .select()
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            eq(registrations.email, auth.profile.email.toLowerCase()),
            ne(registrations.status, 'cancelled')
          )
        )
        .limit(1);

      if (!reg) {
        return res.status(404).json({
          error: 'คุณยังไม่ได้ลงทะเบียนกิจกรรมนี้ กรุณากดลงทะเบียนก่อนเช็กอิน',
        });
      }

      const [latestLog] = await db
        .select()
        .from(attendanceLogs)
        .where(eq(attendanceLogs.registrationId, reg.id))
        .orderBy(desc(attendanceLogs.scannedAt))
        .limit(1);

      const now = new Date();
      if (latestLog) {
        const diffSec =
          (now.getTime() - new Date(latestLog.scannedAt).getTime()) / 1000;
        if (diffSec < 20) {
          return res.status(409).json({
            error: `ป้องกันการสแกนซ้ำ: เพิ่งบันทึก ${latestLog.action === 'check_in' ? 'Check-in' : 'Check-out'} เมื่อ ${Math.max(1, Math.round(diffSec))} วินาทีที่แล้ว`,
          });
        }
      }

      let actionToPerform: 'check_in' | 'check_out';
      if (mode === 'check_in') {
        if (reg.isCurrentlyInside) {
          return res.status(409).json({
            error: 'คุณได้ Check-in เข้างานอยู่แล้ว',
          });
        }
        actionToPerform = 'check_in';
      } else if (mode === 'check_out') {
        if (!reg.isCurrentlyInside) {
          return res.status(409).json({
            error: 'คุณยังไม่ได้ Check-in เข้างาน จึงไม่สามารถ Check-out ได้',
          });
        }
        actionToPerform = 'check_out';
      } else {
        actionToPerform = reg.isCurrentlyInside ? 'check_out' : 'check_in';
      }

      let sessionMinutes = 0;
      let newTotalMinutes = reg.totalAttendedMinutes;

      if (
        actionToPerform === 'check_out' &&
        latestLog &&
        latestLog.action === 'check_in'
      ) {
        sessionMinutes = Math.max(
          1,
          Math.round(
            (now.getTime() - new Date(latestLog.scannedAt).getTime()) / 60000
          )
        );
        newTotalMinutes += sessionMinutes;
      }

      const [createdLog] = await db
        .insert(attendanceLogs)
        .values({
          eventId: reg.eventId,
          registrationId: reg.id,
          action: actionToPerform,
          scannedAt: now,
          scannedByProfileId: auth.profile.id,
          scanMethod: 'qr_camera',
          durationMinutesFromPrev:
            actionToPerform === 'check_out' ? sessionMinutes : null,
          note: 'Self check-in/out via Event QR',
        })
        .returning();

      const [updatedReg] = await db
        .update(registrations)
        .set({
          status: actionToPerform === 'check_in' ? 'checked_in' : 'checked_out',
          isCurrentlyInside: actionToPerform === 'check_in',
          totalAttendedMinutes: newTotalMinutes,
        })
        .where(eq(registrations.id, reg.id))
        .returning();

      res.json({
        ok: true,
        action: actionToPerform,
        sessionMinutes,
        registration: updatedReg,
        event: evt,
        log: createdLog,
        message:
          actionToPerform === 'check_in'
            ? `เช็กอินเข้างานสำเร็จ: ${evt.title}`
            : `เช็กเอาต์สำเร็จ (+${sessionMinutes} นาที, สะสม ${newTotalMinutes} นาที)`,
      });
    } catch (error) {
      console.error('Self QR check-in failed:', error);
      res.status(500).json({ error: 'ไม่สามารถบันทึกการสแกนเข้า-ออกได้' });
    }
  }
);

// Universal QR Code Resolver (Tickets, Events, Certificates, URLs)
app.get('/api/qr/resolve', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const rawInput = String(req.query.code || '').trim();
    if (!rawInput) {
      return res.status(400).json({ error: 'กรุณาระบุรหัส QR Code' });
    }

    let kind: 'ticket' | 'event' | 'certificate' | 'unknown' = 'unknown';
    let cleanCode = rawInput;

    const unwrapInput = (input: string) => {
      let current = input.trim();
      for (let i = 0; i < 3; i++) {
        if (/^https?:\/\//i.test(current)) {
          try {
            const url = new URL(current);
            const scanParam =
              url.searchParams.get('scan') ||
              url.searchParams.get('qr') ||
              url.searchParams.get('token');
            if (scanParam) {
              current = scanParam.trim();
              continue;
            }
            const eventParam = url.searchParams.get('event');
            if (eventParam) {
              kind = 'event';
              cleanCode = eventParam.trim();
              return;
            }
            const certParam = url.searchParams.get('cert');
            if (certParam) {
              kind = 'certificate';
              cleanCode = certParam.trim();
              return;
            }
          } catch {
            // ignore URL parse failure
          }
        }
        break;
      }

      if (/^UNIEVENT:EVENT:/i.test(current)) {
        kind = 'event';
        cleanCode = current.replace(/^UNIEVENT:EVENT:/i, '').trim();
      } else if (/^UNIEVENT:TICKET:/i.test(current)) {
        kind = 'ticket';
        cleanCode = current.replace(/^UNIEVENT:TICKET:/i, '').trim();
      } else if (/^UNIEVENT:CERT:/i.test(current)) {
        kind = 'certificate';
        cleanCode = current.replace(/^UNIEVENT:CERT:/i, '').trim();
      } else if (/^UNIEVT-/i.test(current)) {
        kind = 'ticket';
        cleanCode = current;
      } else if (/^CERT-/i.test(current)) {
        kind = 'certificate';
        cleanCode = current;
      } else if (/^EVT-/i.test(current)) {
        kind = 'event';
        cleanCode = current;
      } else {
        cleanCode = current;
      }
    };

    unwrapInput(rawInput);

    // Fallback DB detection when prefix is unknown
    if (kind === 'unknown') {
      const [maybeReg] = await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(eq(registrations.qrToken, cleanCode))
        .limit(1);
      if (maybeReg) {
        kind = 'ticket';
      } else {
        const [maybeCert] = await db
          .select({ id: certificates.id })
          .from(certificates)
          .where(eq(certificates.certificateCode, cleanCode))
          .limit(1);
        if (maybeCert) {
          kind = 'certificate';
        } else {
          const [maybeEvt] = await db
            .select({ id: events.id })
            .from(events)
            .where(eq(events.code, cleanCode))
            .limit(1);
          if (maybeEvt) {
            kind = 'event';
          }
        }
      }
    }

    if (kind === 'certificate') {
      const [cert] = await db
        .select()
        .from(certificates)
        .where(eq(certificates.certificateCode, cleanCode))
        .limit(1);
      if (!cert) {
        return res.status(404).json({
          kind: 'certificate',
          valid: false,
          code: cleanCode,
          error: `ไม่พบใบประกาศนียบัตรรหัส ${cleanCode} ในระบบ`,
        });
      }
      const [evt] = await db
        .select({
          id: events.id,
          title: events.title,
          code: events.code,
          startAt: events.startAt,
          endAt: events.endAt,
          location: events.location,
        })
        .from(events)
        .where(eq(events.id, cert.eventId))
        .limit(1);

      return res.json({
        kind: 'certificate',
        valid: true,
        code: cleanCode,
        certificate: cert,
        event: evt || null,
      });
    }

    if (kind === 'event') {
      const auth = req.auth;
      const allEvents = await getEnrichedEvents(auth?.profile.id);
      const evt = allEvents.find(
        (e) =>
          e.code.toLowerCase() === cleanCode.toLowerCase() ||
          String(e.id) === cleanCode
      );
      if (!evt) {
        return res.status(404).json({
          kind: 'event',
          code: cleanCode,
          error: `ไม่พบกิจกรรมรหัส ${cleanCode} ในระบบ`,
        });
      }
      const isPrivileged =
        auth?.roles.some((r) =>
          ['organizer', 'staff', 'approver', 'admin', 'speaker'].includes(r)
        ) ?? false;
      if (
        !isPrivileged &&
        !['published', 'ongoing', 'completed'].includes(evt.status)
      ) {
        return res.status(404).json({
          kind: 'event',
          code: cleanCode,
          error: 'กิจกรรมนี้ยังไม่เปิดเผยแพร่สู่สาธารณะ',
        });
      }
      return res.json({
        kind: 'event',
        code: evt.code,
        event: evt,
      });
    }

    if (kind === 'ticket') {
      if (!req.auth) {
        return res.json({
          kind: 'ticket',
          code: cleanCode,
          requiresAuth: true,
          message: 'กรุณาเข้าสู่ระบบเพื่อตรวจสอบหรือสแกนบัตร QR Code',
        });
      }
      const auth = req.auth;
      const [reg] = await db
        .select()
        .from(registrations)
        .where(eq(registrations.qrToken, cleanCode))
        .limit(1);

      if (!reg) {
        return res.status(404).json({
          kind: 'ticket',
          code: cleanCode,
          error: `ไม่พบข้อมูลบัตรลงทะเบียนสำหรับรหัส QR: ${cleanCode}`,
        });
      }

      const canScanAttendance = auth.roles.some((r) =>
        ['staff', 'organizer', 'admin'].includes(r)
      );
      const isOwner =
        reg.profileId === auth.profile.id ||
        reg.email.toLowerCase() === auth.profile.email.toLowerCase();

      if (!canScanAttendance && !isOwner) {
        return res.status(403).json({
          error: 'ไม่มีสิทธิ์เข้าถึงบัตร QR Code ของผู้เข้าร่วมท่านอื่น',
        });
      }

      const allEvents = await getEnrichedEvents(auth.profile.id);
      const evt = allEvents.find((e) => e.id === reg.eventId) || null;
      const logs = await db
        .select()
        .from(attendanceLogs)
        .where(eq(attendanceLogs.registrationId, reg.id))
        .orderBy(desc(attendanceLogs.scannedAt));

      return res.json({
        kind: 'ticket',
        code: cleanCode,
        registration: { ...reg, logs },
        event: evt,
        canScanAttendance,
        isOwner,
      });
    }

    return res.status(404).json({
      error: `ไม่พบข้อมูลสำหรับรหัส QR: ${cleanCode}`,
    });
  } catch (error) {
    console.error('Resolve QR failed:', error);
    res.status(500).json({ error: 'ไม่สามารถตรวจสอบรหัส QR Code ได้' });
  }
});

// Walk-in Registration & Immediate Check-in (FR06)
app.post(
  '/api/events/:id/walk-in',
  requireAuth,
  requireRole(['staff', 'organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const auth = req.auth!;
      const { fullName, email, studentOrStaffId, faculty, phone, allowOverCapacity } =
        req.body || {};

      if (!fullName || !email) {
        return res
          .status(400)
          .json({ error: 'กรุณากรอกชื่อ-นามสกุล และอีเมลผู้เข้าร่วม Walk-in' });
      }

      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      if (!evt.allowWalkIn && !auth.roles.includes('admin')) {
        return res
          .status(403)
          .json({ error: 'กิจกรรมนี้ปิดรับผู้เข้าร่วมแบบ Walk-in' });
      }

      const cleanEmail = String(email).trim().toLowerCase();
      const dup = await db
        .select()
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            eq(registrations.email, cleanEmail),
            ne(registrations.status, 'cancelled')
          )
        )
        .limit(1);

      if (dup.length > 0) {
        return res.status(409).json({
          error: `อีเมล ${cleanEmail} ลงทะเบียนในกิจกรรมนี้แล้ว สามารถใช้ QR Code (${dup[0].qrToken}) เพื่อ Check-in ได้เลย`,
        });
      }

      const activeRegs = await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            ne(registrations.status, 'cancelled')
          )
        );

      if (activeRegs.length >= evt.maxCapacity && !allowOverCapacity) {
        return res.status(409).json({
          error: `ที่นั่งเต็มแล้ว (${activeRegs.length}/${evt.maxCapacity}) หากต้องการรับเพิ่มหน้างานกรุณายืนยันสิทธิ์รับเกินจำนวน`,
        });
      }

      // Check if profile exists for this email
      const [matchedProfile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.email, cleanEmail))
        .limit(1);

      const qrToken = generateQrToken(evt.code);
      const [reg] = await db
        .insert(registrations)
        .values({
          eventId,
          profileId: matchedProfile?.id || null,
          fullName: String(fullName).trim(),
          email: cleanEmail,
          studentOrStaffId: studentOrStaffId ? String(studentOrStaffId).trim() : null,
          faculty: faculty ? String(faculty).trim() : null,
          phone: phone ? String(phone).trim() : null,
          registrationType: 'walk_in',
          status: 'checked_in',
          qrToken,
          registeredByStaffId: auth.profile.id,
          isCurrentlyInside: true,
        })
        .returning();

      await db.insert(attendanceLogs).values({
        eventId,
        registrationId: reg.id,
        action: 'check_in',
        scannedByProfileId: auth.profile.id,
        scanMethod: 'staff_desk',
        note: 'ลงทะเบียน Walk-in และเช็กอินหน้างาน',
      });

      res.status(201).json({
        ok: true,
        registration: reg,
        message: `ลงทะเบียน Walk-in และเช็กอินให้ ${reg.fullName} เรียบร้อยแล้ว`,
      });
    } catch (error) {
      console.error('Walk-in failed:', error);
      res.status(500).json({ error: 'ไม่สามารถบันทึกผู้เข้าร่วม Walk-in ได้' });
    }
  }
);

// Attendance Management Detail (FR08)
app.get(
  '/api/events/:id/attendance',
  requireAuth,
  requireRole(['staff', 'organizer', 'approver', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      const regs = await db
        .select()
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            ne(registrations.status, 'cancelled')
          )
        )
        .orderBy(desc(registrations.registeredAt));

      const logs = await db
        .select()
        .from(attendanceLogs)
        .where(eq(attendanceLogs.eventId, eventId))
        .orderBy(desc(attendanceLogs.scannedAt));

      const certs = await db
        .select()
        .from(certificates)
        .where(eq(certificates.eventId, eventId));

      const eventDurationMinutes = Math.max(
        1,
        Math.round(
          (new Date(evt.endAt).getTime() - new Date(evt.startAt).getTime()) /
            60000
        )
      );

      const enrichedRegs = regs.map((r) => {
        const personLogs = logs.filter((l) => l.registrationId === r.id);
        const attendancePercent = Math.min(
          100,
          Math.round((r.totalAttendedMinutes / eventDurationMinutes) * 100)
        );
        const isEligibleForCert =
          evt.certEnabled &&
          (r.totalAttendedMinutes >= evt.certMinMinutes ||
            attendancePercent >= evt.certMinPercent);

        return {
          ...r,
          attendancePercent,
          isEligibleForCert,
          certificate: certs.find((c) => c.registrationId === r.id) || null,
          logs: personLogs,
        };
      });

      res.json({
        event: evt,
        eventDurationMinutes,
        registrations: enrichedRegs,
        logs,
      });
    } catch (error) {
      console.error('Get attendance failed:', error);
      res.status(500).json({ error: 'ไม่สามารถโหลดข้อมูลการเข้าร่วมได้' });
    }
  }
);

// Mark No-Show for registrants who never checked in
app.post(
  '/api/events/:id/mark-noshow',
  requireAuth,
  requireRole(['organizer', 'staff', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const updated = await db
        .update(registrations)
        .set({ status: 'no_show' })
        .where(
          and(
            eq(registrations.eventId, eventId),
            eq(registrations.status, 'confirmed')
          )
        )
        .returning({ id: registrations.id });

      res.json({ ok: true, count: updated.length });
    } catch (error) {
      console.error('Mark no-show failed:', error);
      res.status(500).json({ error: 'ไม่สามารถอัปเดตสถานะ No-show ได้' });
    }
  }
);

// Certificate Management & Issuing (FR07)
app.post(
  '/api/events/:id/certificates/issue',
  requireAuth,
  requireRole(['organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const auth = req.auth!;
      const targetRegistrationId = req.body?.registrationId
        ? Number(req.body.registrationId)
        : null;

      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      const eventDurationMinutes = Math.max(
        1,
        Math.round(
          (new Date(evt.endAt).getTime() - new Date(evt.startAt).getTime()) /
            60000
        )
      );

      const regs = await db
        .select()
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            ne(registrations.status, 'cancelled')
          )
        );

      const existingCerts = await db
        .select()
        .from(certificates)
        .where(eq(certificates.eventId, eventId));
      const existingRegIdSet = new Set(existingCerts.map((c) => c.registrationId));

      const candidates = regs.filter((r) => {
        if (targetRegistrationId && r.id !== targetRegistrationId) return false;
        if (existingRegIdSet.has(r.id)) return false;
        const pct = Math.min(
          100,
          Math.round((r.totalAttendedMinutes / eventDurationMinutes) * 100)
        );
        return (
          r.totalAttendedMinutes >= evt.certMinMinutes || pct >= evt.certMinPercent
        );
      });

      const issued = [];
      for (const r of candidates) {
        const pct = Math.min(
          100,
          Math.round((r.totalAttendedMinutes / eventDurationMinutes) * 100)
        );
        const certCode = generateCertificateCode(evt.code, r.id);
        const [cert] = await db
          .insert(certificates)
          .values({
            eventId,
            registrationId: r.id,
            profileId: r.profileId,
            certificateCode: certCode,
            recipientName: r.fullName,
            attendedMinutes: r.totalAttendedMinutes,
            attendancePercent: pct,
            status: 'issued',
            issuedByProfileId: auth.profile.id,
          })
          .returning();
        issued.push(cert);

        if (r.profileId) {
          await createNotification({
            profileId: r.profileId,
            eventId,
            type: 'certificate_issued',
            channel: 'email_queued',
            title: `ได้รับใบรับรองอิเล็กทรอนิกส์ (Certificate): ${evt.title}`,
            message: `รหัสอ้างอิง ${certCode} (เวลาเข้าร่วม ${r.totalAttendedMinutes} นาที) สามารถดาวน์โหลดได้ในระบบ`,
          });
        }
      }

      res.json({
        ok: true,
        issuedCount: issued.length,
        certificates: issued,
      });
    } catch (error) {
      console.error('Issue certificates failed:', error);
      res.status(500).json({ error: 'ไม่สามารถออก Certificate ได้' });
    }
  }
);

// Send Certificate via Email (FR07)
app.post(
  '/api/certificates/:id/send-email',
  requireAuth,
  requireRole(['organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const certId = Number(req.params.id);
      const [cert] = await db
        .update(certificates)
        .set({ emailSentAt: new Date() })
        .where(eq(certificates.id, certId))
        .returning();

      if (!cert) return res.status(404).json({ error: 'ไม่พบใบรับรอง' });

      if (cert.profileId) {
        await createNotification({
          profileId: cert.profileId,
          eventId: cert.eventId,
          type: 'certificate_issued',
          channel: 'email_sent',
          title: `ส่ง Certificate ทางอีเมลแล้ว (${cert.certificateCode})`,
          message: `ระบบได้จัดส่งสำเนาใบรับรองอิเล็กทรอนิกส์ไปยังอีเมลของคุณเรียบร้อยแล้ว`,
        });
      }
      res.json({ ok: true, certificate: cert });
    } catch (error) {
      console.error('Send certificate email failed:', error);
      res.status(500).json({ error: 'ไม่สามารถส่งอีเมลใบรับรองได้' });
    }
  }
);

// Public Certificate Verification
app.get('/api/certificates/verify/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    const [cert] = await db
      .select()
      .from(certificates)
      .where(eq(certificates.certificateCode, code))
      .limit(1);
    if (!cert) {
      return res.status(404).json({ valid: false, error: 'ไม่พบรหัสใบรับรองนี้ในระบบ' });
    }
    const [evt] = await db
      .select({
        title: events.title,
        code: events.code,
        startAt: events.startAt,
        endAt: events.endAt,
        location: events.location,
      })
      .from(events)
      .where(eq(events.id, cert.eventId))
      .limit(1);
    res.json({ valid: true, certificate: cert, event: evt || null });
  } catch (error) {
    console.error('Verify certificate failed:', error);
    res.status(500).json({ error: 'ไม่สามารถตรวจสอบใบรับรองได้' });
  }
});

// Send Pre-Event Reminder (FR04)
app.post(
  '/api/events/:id/send-reminder',
  requireAuth,
  requireRole(['organizer', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      const regs = await db
        .select()
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            eq(registrations.status, 'confirmed')
          )
        );

      let sentCount = 0;
      for (const r of regs) {
        if (r.profileId) {
          await createNotification({
            profileId: r.profileId,
            eventId,
            type: 'event_reminder',
            channel: 'email_sent',
            title: `แจ้งเตือนก่อนเริ่มกิจกรรม: ${evt.title}`,
            message: `กรุณาเตรียม QR Code (${r.qrToken}) เพื่อเช็กอิน ณ ${evt.location} ${evt.room || ''}`,
          });
          sentCount++;
        }
      }

      res.json({
        ok: true,
        sentCount,
        totalConfirmed: regs.length,
        message: `ส่งแจ้งเตือนไปยังผู้ลงทะเบียนที่มีบัญชีในระบบจำนวน ${sentCount} รายเรียบร้อยแล้ว`,
      });
    } catch (error) {
      console.error('Send reminder failed:', error);
      res.status(500).json({ error: 'ไม่สามารถส่งแจ้งเตือนได้' });
    }
  }
);

// Notifications
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.profileId, auth.profile.id))
      .orderBy(desc(notifications.sentAt))
      .limit(50);
    res.json({ notifications: rows });
  } catch (error) {
    console.error('Get notifications failed:', error);
    res.status(500).json({ error: 'ไม่สามารถโหลดการแจ้งเตือนได้' });
  }
});

app.patch(
  '/api/notifications/:id/read',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const auth = req.auth!;
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.id, id),
            eq(notifications.profileId, auth.profile.id)
          )
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark notification read failed:', error);
      res.status(500).json({ error: 'ไม่สามารถอัปเดตสถานะการแจ้งเตือนได้' });
    }
  }
);

// Analytics Dashboard Overview (FR09)
app.get(
  '/api/analytics/overview',
  requireAuth,
  requireRole(['organizer', 'approver', 'admin', 'staff']),
  async (_req: AuthRequest, res) => {
    try {
      await ensureBaselineData();
      const [allEvents, allRegs, allWaitlists, allCerts, allLogs] =
        await Promise.all([
          db.select().from(events).orderBy(asc(events.startAt)),
          db
            .select()
            .from(registrations)
            .where(ne(registrations.status, 'cancelled')),
          db.select().from(waitingList),
          db.select().from(certificates),
          db.select().from(attendanceLogs),
        ]);

      const totalRegistrations = allRegs.length;
      const attendedRegs = allRegs.filter(
        (r) =>
          r.status === 'checked_in' ||
          r.status === 'checked_out' ||
          r.totalAttendedMinutes > 0 ||
          r.isCurrentlyInside
      );
      const totalAttended = attendedRegs.length;
      const walkInCount = allRegs.filter(
        (r) => r.registrationType === 'walk_in'
      ).length;
      const noShowCount = allRegs.filter((r) => r.status === 'no_show').length;
      const attendanceRate =
        totalRegistrations > 0
          ? Math.round((totalAttended / totalRegistrations) * 100)
          : 0;

      const avgAttendedMinutes =
        attendedRegs.length > 0
          ? Math.round(
              attendedRegs.reduce((s, r) => s + r.totalAttendedMinutes, 0) /
                attendedRegs.length
            )
          : 0;

      // Faculty participation breakdown
      const facultyCounts = new Map<string, number>();
      for (const r of allRegs) {
        const fac = r.faculty || 'ไม่ระบุคณะ';
        facultyCounts.set(fac, (facultyCounts.get(fac) || 0) + 1);
      }

      // Per-event analytics
      const eventBreakdown = allEvents.map((evt) => {
        const evtRegs = allRegs.filter((r) => r.eventId === evt.id);
        const evtAttended = evtRegs.filter(
          (r) =>
            r.status === 'checked_in' ||
            r.status === 'checked_out' ||
            r.totalAttendedMinutes > 0 ||
            r.isCurrentlyInside
        );
        const evtWalkIn = evtRegs.filter(
          (r) => r.registrationType === 'walk_in'
        ).length;
        const evtNoShow = evtRegs.filter((r) => r.status === 'no_show').length;
        const evtWait = allWaitlists.filter(
          (w) => w.eventId === evt.id && w.status === 'waiting'
        ).length;
        const evtCerts = allCerts.filter((c) => c.eventId === evt.id).length;
        const avgMin =
          evtAttended.length > 0
            ? Math.round(
                evtAttended.reduce((s, r) => s + r.totalAttendedMinutes, 0) /
                  evtAttended.length
              )
            : 0;

        return {
          id: evt.id,
          code: evt.code,
          title: evt.title,
          category: evt.category,
          status: evt.status,
          startAt: evt.startAt,
          maxCapacity: evt.maxCapacity,
          registeredCount: evtRegs.length,
          attendedCount: evtAttended.length,
          attendanceRate:
            evtRegs.length > 0
              ? Math.round((evtAttended.length / evtRegs.length) * 100)
              : 0,
          walkInCount: evtWalkIn,
          noShowCount: evtNoShow,
          waitingListCount: evtWait,
          avgAttendedMinutes: avgMin,
          certificateCount: evtCerts,
          scanLogsCount: allLogs.filter((l) => l.eventId === evt.id).length,
        };
      });

      res.json({
        summary: {
          totalEvents: allEvents.length,
          publishedOrActiveEvents: allEvents.filter((e) =>
            ['published', 'ongoing', 'completed'].includes(e.status)
          ).length,
          totalRegistrations,
          totalAttended,
          attendanceRate,
          walkInCount,
          noShowCount,
          avgAttendedMinutes,
          totalCertificates: allCerts.length,
          totalWaitingList: allWaitlists.filter((w) => w.status === 'waiting')
            .length,
        },
        facultyBreakdown: Array.from(facultyCounts.entries())
          .map(([faculty, count]) => ({ faculty, count }))
          .sort((a, b) => b.count - a.count),
        eventBreakdown,
      });
    } catch (error) {
      console.error('Analytics overview failed:', error);
      res.status(500).json({ error: 'ไม่สามารถประมวลผลรายงานวิเคราะห์ได้' });
    }
  }
);

// CSV / Excel-compatible Export for Event (FR09)
app.get(
  '/api/events/:id/export',
  requireAuth,
  requireRole(['organizer', 'approver', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const [evt] = await db
        .select()
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1);
      if (!evt) return res.status(404).json({ error: 'ไม่พบกิจกรรม' });

      const regs = await db
        .select()
        .from(registrations)
        .where(eq(registrations.eventId, eventId))
        .orderBy(asc(registrations.registeredAt));

      const certs = await db
        .select()
        .from(certificates)
        .where(eq(certificates.eventId, eventId));
      const certMap = new Map(certs.map((c) => [c.registrationId, c]));

      const eventDurationMinutes = Math.max(
        1,
        Math.round(
          (new Date(evt.endAt).getTime() - new Date(evt.startAt).getTime()) /
            60000
        )
      );

      const escapeCsv = (val: unknown) => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const headers = [
        'รหัสกิจกรรม',
        'ชื่อ-นามสกุล',
        'อีเมล',
        'รหัสนิสิต/บุคลากร',
        'คณะ/หน่วยงาน',
        'ประเภทการลงทะเบียน',
        'สถานะ',
        'เวลาเข้าร่วมสะสม (นาที)',
        'ร้อยละการเข้าร่วม (%)',
        'QR Token',
        'รหัส Certificate',
        'วันที่ลงทะเบียน',
      ];

      const rows = regs.map((r) => {
        const pct = Math.min(
          100,
          Math.round((r.totalAttendedMinutes / eventDurationMinutes) * 100)
        );
        const cert = certMap.get(r.id);
        return [
          evt.code,
          r.fullName,
          r.email,
          r.studentOrStaffId || '',
          r.faculty || '',
          r.registrationType,
          r.status,
          r.totalAttendedMinutes,
          pct,
          r.qrToken,
          cert?.certificateCode || '-',
          new Date(r.registeredAt).toISOString(),
        ]
          .map(escapeCsv)
          .join(',');
      });

      const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${evt.code}-attendance-report.csv"`
      );
      res.send(csvContent);
    } catch (error) {
      console.error('Export CSV failed:', error);
      res.status(500).json({ error: 'ไม่สามารถส่งออกรายงาน CSV ได้' });
    }
  }
);

// Admin: User & Role Management (RBAC)
app.get(
  '/api/admin/users',
  requireAuth,
  requireRole(['admin']),
  async (_req: AuthRequest, res) => {
    try {
      const [allProfiles, allRoles, allUserRoles] = await Promise.all([
        db.select().from(profiles).orderBy(asc(profiles.id)),
        db.select().from(roles).orderBy(asc(roles.id)),
        db.select().from(userRoles),
      ]);

      const roleById = new Map(allRoles.map((r) => [r.id, r]));

      const users = allProfiles.map((p) => {
        const assigned = allUserRoles
          .filter((ur) => ur.profileId === p.id)
          .map((ur) => roleById.get(ur.roleId))
          .filter(Boolean);
        return {
          ...p,
          roles: assigned.map((r) => r!.code),
          roleDetails: assigned,
        };
      });

      res.json({ users, availableRoles: allRoles });
    } catch (error) {
      console.error('Admin list users failed:', error);
      res.status(500).json({ error: 'ไม่สามารถโหลดรายชื่อผู้ใช้ได้' });
    }
  }
);

app.patch(
  '/api/admin/users/:id/roles',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const targetProfileId = Number(req.params.id);
      const auth = req.auth!;
      const roleCodes: RoleCode[] = Array.isArray(req.body?.roles)
        ? req.body.roles
        : [];

      if (roleCodes.length === 0) {
        return res
          .status(400)
          .json({ error: 'ต้องกำหนดบทบาทอย่างน้อย 1 บทบาทให้ผู้ใช้' });
      }

      if (targetProfileId === auth.profile.id && !roleCodes.includes('admin')) {
        return res.status(400).json({
          error: 'ไม่สามารถถอดสิทธิ์ System Admin ของตนเองได้ขณะใช้งาน',
        });
      }

      const allRoles = await db.select().from(roles);
      const matchedRoles = allRoles.filter((r) =>
        roleCodes.includes(r.code as RoleCode)
      );
      if (matchedRoles.length === 0) {
        return res.status(400).json({ error: 'ไม่พบสิทธิ์ที่ระบุ' });
      }

      await db
        .delete(userRoles)
        .where(eq(userRoles.profileId, targetProfileId));
      await db.insert(userRoles).values(
        matchedRoles.map((r) => ({
          profileId: targetProfileId,
          roleId: r.id,
          assignedBy: auth.profile.id,
        }))
      );

      res.json({ ok: true, roles: matchedRoles.map((r) => r.code) });
    } catch (error) {
      console.error('Update user roles failed:', error);
      res.status(500).json({ error: 'ไม่สามารถอัปเดตสิทธิ์ผู้ใช้ได้' });
    }
  }
);

app.patch(
  '/api/admin/users/:id/status',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthRequest, res) => {
    try {
      const targetProfileId = Number(req.params.id);
      const auth = req.auth!;
      const isActive = Boolean(req.body?.isActive);

      if (targetProfileId === auth.profile.id && !isActive) {
        return res.status(400).json({ error: 'ไม่สามารถระงับบัญชีของตนเองได้' });
      }

      const [updated] = await db
        .update(profiles)
        .set({ isActive, updatedAt: new Date() })
        .where(eq(profiles.id, targetProfileId))
        .returning();

      res.json({ ok: true, profile: updated });
    } catch (error) {
      console.error('Toggle user status failed:', error);
      res.status(500).json({ error: 'ไม่สามารถเปลี่ยนสถานะผู้ใช้ได้' });
    }
  }
);

// Start Vite dev middleware or serve static build
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
