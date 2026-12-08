import crypto from 'node:crypto';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.ts';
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
} from '../db/schema.ts';

export type RoleCode =
  | 'participant'
  | 'organizer'
  | 'staff'
  | 'speaker'
  | 'approver'
  | 'admin';

export const ROLE_DEFINITIONS: Array<{
  code: RoleCode;
  nameTh: string;
  nameEn: string;
  description: string;
}> = [
  {
    code: 'participant',
    nameTh: 'ผู้เข้าร่วมกิจกรรม',
    nameEn: 'Participant',
    description:
      'ลงทะเบียนกิจกรรม ตรวจสอบสถานะคิว ดู QR Code ประจำตัว และดาวน์โหลด Certificate',
  },
  {
    code: 'organizer',
    nameTh: 'ผู้จัดกิจกรรม',
    nameEn: 'Event Organizer',
    description:
      'สร้างและแก้ไขกิจกรรม กำหนดแบบฟอร์มลงทะเบียน จัดการผู้เข้าร่วม ออก Certificate และดูรายงาน',
  },
  {
    code: 'staff',
    nameTh: 'เจ้าหน้าที่หน้างาน',
    nameEn: 'Event Staff',
    description:
      'สแกน QR Code เช็กอิน–เช็กเอาต์ ตรวจสอบสิทธิ์ผู้เข้างาน จัดการคิวสำรอง และลงทะเบียน Walk-in',
  },
  {
    code: 'speaker',
    nameTh: 'วิทยากร',
    nameEn: 'Speaker',
    description:
      'ติดตามตารางกิจกรรมที่ได้รับเชิญ ดูหัวข้อบรรยาย และภาพรวมผู้เข้าร่วมกิจกรรม',
  },
  {
    code: 'approver',
    nameTh: 'ผู้อนุมัติ / ผู้บริหาร',
    nameEn: 'Approver / Management',
    description:
      'ตรวจสอบและอนุมัติคำขอจัดกิจกรรม รวมถึงวิเคราะห์ข้อมูลสถิติภาพรวมของมหาวิทยาลัย',
  },
  {
    code: 'admin',
    nameTh: 'ผู้ดูแลระบบ',
    nameEn: 'System Admin',
    description:
      'จัดการบัญชีผู้ใช้ สิทธิ์การเข้าถึง (RBAC) นโยบายระบบ และข้อมูลกิจกรรมทั้งหมด',
  },
];

export const DEFAULT_PENDING_DECISIONS = {
  approvalWorkflow: {
    requireApprovalBeforePublish: true,
    allowMinorWorkshopFastTrack: false,
    status: 'pending_advisor_confirmation',
    note: 'รอยืนยันกับอาจารย์ว่ากิจกรรมทุกประเภทต้องผ่าน Approver ก่อนเปิดรับสมัครหรือไม่ หรือเฉพาะกิจกรรมระดับคณะ/มหาวิทยาลัย',
  },
  speakerScope: {
    speakerCanViewParticipantRoster: false,
    speakerCanUploadMaterials: true,
    status: 'pending_advisor_confirmation',
    note: 'รอยืนยันขอบเขตสิทธิ์ Speaker ว่าสามารถเห็นรายชื่อผู้สมัครได้หรือไม่ (คำนึงถึง PDPA) หรือเห็นเฉพาะยอดรวมและตารางบรรยาย',
  },
  certificateRules: {
    ruleMode: 'percentage_or_minutes',
    defaultMinPercent: 80,
    defaultMinMinutes: 60,
    autoIssueOnCheckout: false,
    status: 'pending_advisor_confirmation',
    note: 'รอยืนยันเกณฑ์การคำนวณเวลาขั้นต่ำ (ร้อยละของเวลากิจกรรม vs จำนวนนาทีขั้นต่ำ) และรูปแบบการกดออกใบรับรองอัตโนมัติหรือโดยผู้จัด',
  },
  waitingListPolicy: {
    defaultPromotionMode: 'manual_staff',
    offerAcceptWindowHours: 12,
    status: 'pending_advisor_confirmation',
    note: 'รอยืนยันการเลื่อนคิวสำรองเมื่อมีที่ว่าง: เลื่อนอัตโนมัติตามลำดับ FIFO พร้อมเวลายืนยันสิทธิ์ หรือให้เจ้าหน้าที่ตรวจสอบและกดเลื่อน',
  },
  notificationAndAuthPolicy: {
    strictUniversityEmailDomain: false,
    allowedDomains: ['live4.utcc.ac.th'],
    reminderHoursBeforeEvent: 24,
    enableEmailDispatch: true,
    status: 'pending_advisor_confirmation',
    note: 'แนะนำให้ใช้อีเมล @live4.utcc.ac.th ในการเข้าสู่ระบบ (รอยืนยันกับอาจารย์ว่าจะเปิดโหมดบังคับโดเมนหรือไม่)',
  },
};

let baselinePromise: Promise<void> | null = null;

export async function ensureBaselineData(): Promise<void> {
  if (!baselinePromise) {
    baselinePromise = runBaselineSeed().catch((err) => {
      baselinePromise = null;
      throw err;
    });
  }
  return baselinePromise;
}

async function runBaselineSeed(): Promise<void> {
  try {
    // 1. Ensure 6 roles exist
    for (const r of ROLE_DEFINITIONS) {
      await db
        .insert(roles)
        .values(r)
        .onConflictDoUpdate({
          target: roles.code,
          set: {
            nameTh: r.nameTh,
            nameEn: r.nameEn,
            description: r.description,
          },
        });
    }

    // 2. Ensure default system policy exists
    await db
      .insert(systemPolicies)
      .values({
        key: 'pending_decisions',
        value: DEFAULT_PENDING_DECISIONS as unknown as Record<string, unknown>,
      })
      .onConflictDoNothing({ target: systemPolicies.key });

    // 3. Check if any events exist; if none, seed realistic university workshops
    const existingEvents = await db.select({ id: events.id }).from(events).limit(1);
    if (existingEvents.length > 0) {
      return;
    }

    // Create baseline faculty organizer & sample student/staff profiles
    const seedProfiles = [
      {
        uid: 'seed-organizer-somchai',
        email: 'somchai.p@university.ac.th',
        fullName: 'ผศ.ดร.สมชาย พัฒนกิจ',
        studentOrStaffId: 'FAC-1042',
        faculty: 'คณะเทคโนโลยีสารสนเทศ',
        department: 'ภาควิชาวิทยาการข้อมูล',
        phone: '02-555-0142',
        accountType: 'faculty',
      },
      {
        uid: 'seed-organizer-nattaporn',
        email: 'nattaporn.s@university.ac.th',
        fullName: 'อ.ดร.ณัฐพร ศิริวัฒน์',
        studentOrStaffId: 'FAC-1088',
        faculty: 'คณะสถาปัตยกรรมศาสตร์และการออกแบบ',
        department: 'สาขานวัตกรรมการออกแบบ',
        phone: '02-555-0188',
        accountType: 'faculty',
      },
      {
        uid: 'seed-student-pimchanok',
        email: 'pimchanok.k@student.university.ac.th',
        fullName: 'นางสาวพิมพ์ชนก กิตติวงศ์',
        studentOrStaffId: '66010428',
        faculty: 'คณะเทคโนโลยีสารสนเทศ',
        department: 'วิทยาการคอมพิวเตอร์',
        phone: '089-412-3301',
        accountType: 'student',
      },
      {
        uid: 'seed-student-tanawat',
        email: 'tanawat.m@student.university.ac.th',
        fullName: 'นายธนวัฒน์ มั่นคง',
        studentOrStaffId: '66010915',
        faculty: 'คณะวิศวกรรมศาสตร์',
        department: 'วิศวกรรมคอมพิวเตอร์',
        phone: '081-775-9021',
        accountType: 'student',
      },
      {
        uid: 'seed-student-kanyarat',
        email: 'kanyarat.w@student.university.ac.th',
        fullName: 'นางสาวกัญญารัตน์ วงศ์สุวรรณ',
        studentOrStaffId: '67020114',
        faculty: 'คณะบริหารธุรกิจ',
        department: 'การจัดการนวัตกรรม',
        phone: '086-229-4410',
        accountType: 'student',
      },
    ];

    const insertedProfileMap = new Map<string, number>();
    for (const p of seedProfiles) {
      const [row] = await db
        .insert(profiles)
        .values(p)
        .onConflictDoUpdate({
          target: profiles.uid,
          set: { fullName: p.fullName },
        })
        .returning({ id: profiles.id, uid: profiles.uid });
      insertedProfileMap.set(row.uid, row.id);
    }

    const allRoles = await db.select().from(roles);
    const roleMap = new Map(allRoles.map((r) => [r.code, r.id]));

    const org1Id = insertedProfileMap.get('seed-organizer-somchai')!;
    const org2Id = insertedProfileMap.get('seed-organizer-nattaporn')!;
    const stu1Id = insertedProfileMap.get('seed-student-pimchanok')!;
    const stu2Id = insertedProfileMap.get('seed-student-tanawat')!;
    const stu3Id = insertedProfileMap.get('seed-student-kanyarat')!;

    for (const pid of [org1Id, org2Id]) {
      for (const rCode of ['organizer', 'speaker', 'participant']) {
        const rid = roleMap.get(rCode);
        if (rid) {
          await db
            .insert(userRoles)
            .values({ profileId: pid, roleId: rid })
            .onConflictDoNothing();
        }
      }
    }
    for (const pid of [stu1Id, stu2Id, stu3Id]) {
      const rid = roleMap.get('participant');
      if (rid) {
        await db
          .insert(userRoles)
          .values({ profileId: pid, roleId: rid })
          .onConflictDoNothing();
      }
    }

    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const hourMs = 60 * 60 * 1000;

    // Event 1: Ongoing/Today Workshop with check-in/out logs & certificates
    const evt1Start = new Date(now.getTime() - 3 * hourMs);
    const evt1End = new Date(now.getTime() + 1 * hourMs);

    // Event 2: Upcoming Seminar
    const evt2Start = new Date(now.getTime() + 4 * dayMs);
    const evt2End = new Date(evt2Start.getTime() + 3 * hourMs);

    // Event 3: Full Workshop (demonstrating Waiting List!)
    const evt3Start = new Date(now.getTime() + 7 * dayMs);
    const evt3End = new Date(evt3Start.getTime() + 4 * hourMs);

    // Event 4: Pending Approval Symposium
    const evt4Start = new Date(now.getTime() + 14 * dayMs);
    const evt4End = new Date(evt4Start.getTime() + 6 * hourMs);

    const [evt1, evt2, evt3, evt4] = await db
      .insert(events)
      .values([
        {
          code: 'EVT-2026-01',
          title: 'อบรมเชิงปฏิบัติการ AI & Data Analytics สำหรับการวิจัยสมัยใหม่',
          subtitle: 'เจาะลึกการวิเคราะห์ข้อมูลด้วย Python และโมเดลภาษาขนาดใหญ่เพื่องานวิจัย',
          description:
            'เวิร์กช็อปภาคปฏิบัติสำหรับนิสิตและคณาจารย์ที่ต้องการประยุกต์ใช้เครื่องมือ AI และ Data Analytics ในการวิเคราะห์ชุดข้อมูลวิจัย การสร้าง Visualization และการตรวจสอบความถูกต้องของผลลัพธ์เชิงสถิติ พร้อมรับ Certificate เมื่อเข้าร่วมครบตามเกณฑ์',
          category: 'workshop',
          coverImageUrl: '/src/assets/images/workshop_ai_lab_1794832824361.jpg',
          location: 'อาคารปฏิบัติการนวัตกรรมดิจิทัล (IT Building)',
          room: 'ห้อง Lab 402 ชั้น 4',
          startAt: evt1Start,
          endAt: evt1End,
          registrationOpenAt: new Date(now.getTime() - 10 * dayMs),
          registrationCloseAt: evt1End,
          maxCapacity: 40,
          eligibilityCriteria: 'นิสิตระดับปริญญาตรี–โท และคณาจารย์ทุกคณะ (ควรนำโน้ตบุ๊กส่วนตัวมาด้วย)',
          allowedAccountTypes: ['student', 'faculty', 'staff'],
          primaryOrganizerId: org1Id,
          status: 'ongoing',
          allowWalkIn: true,
          waitingListMode: 'manual_staff',
          certEnabled: true,
          certMinMinutes: 90,
          certMinPercent: 75,
        },
        {
          code: 'EVT-2026-02',
          title: 'สัมมนาวิชาการสถาปัตยกรรมเมืองยั่งยืนและเทคโนโลยีสีเขียว',
          subtitle: 'ถอดบทเรียนการออกแบบพื้นที่การเรียนรู้คาร์บอนต่ำในรั้วมหาวิทยาลัย',
          description:
            'เวทีบรรยายพิเศษและเสวนาวิชาการร่วมกับผู้เชี่ยวชาญด้านผังเมืองและพลังงานสะอาด เพื่อแลกเปลี่ยนมุมมองการพัฒนาอาคารสีเขียว ระบบจัดการพลังงานอัจฉริยะ และบทบาทของนักศึกษาในการขับเคลื่อน Campus Sustainability',
          category: 'seminar',
          coverImageUrl: '/src/assets/images/seminar_main_auditorium_1794832824989.jpg',
          location: 'หอประชุมใหญ่กลางมหาวิทยาลัย',
          room: 'Auditorium 1',
          startAt: evt2Start,
          endAt: evt2End,
          registrationOpenAt: new Date(now.getTime() - 5 * dayMs),
          registrationCloseAt: evt2Start,
          maxCapacity: 120,
          eligibilityCriteria: 'เปิดรับนิสิต บุคลากร และผู้สนใจทั่วไป',
          allowedAccountTypes: ['student', 'faculty', 'staff', 'external'],
          primaryOrganizerId: org2Id,
          status: 'published',
          allowWalkIn: true,
          waitingListMode: 'auto_fifo',
          certEnabled: true,
          certMinMinutes: 120,
          certMinPercent: 80,
        },
        {
          code: 'EVT-2026-03',
          title: 'Design Thinking Lab: ออกแบบนวัตกรรมบริการในมหาวิทยาลัย',
          subtitle: 'เวิร์กช็อปกลุ่มย่อยจำกัดที่นั่ง เน้นลงมือปฏิบัติจริงแบบ Intensive',
          description:
            'เรียนรู้กระบวนการคิดเชิงออกแบบตั้งแต่ Empathize, Define, Ideate จนถึง Prototype เพื่อแก้ปัญหาบริการภายในมหาวิทยาลัยอย่างเป็นระบบ เนื่องจากเป็นการทำงานกลุ่มย่อยจึงจำกัดจำนวนผู้เข้าร่วม (สามารถลงชื่อเข้า Waiting List ได้เมื่อเต็ม)',
          category: 'workshop',
          coverImageUrl: '/src/assets/images/workshop_design_thinking_1794832825729.jpg',
          location: 'ศูนย์การเรียนรู้ Co-Creation Space',
          room: 'Studio B ชั้น 2',
          startAt: evt3Start,
          endAt: evt3End,
          registrationOpenAt: new Date(now.getTime() - 7 * dayMs),
          registrationCloseAt: evt3Start,
          maxCapacity: 2,
          eligibilityCriteria: 'นิสิตทุกชั้นปีที่สามารถเข้าร่วมกิจกรรมได้ตลอด 4 ชั่วโมง',
          allowedAccountTypes: ['student', 'faculty'],
          primaryOrganizerId: org2Id,
          status: 'published',
          allowWalkIn: false,
          waitingListMode: 'manual_staff',
          certEnabled: true,
          certMinMinutes: 180,
          certMinPercent: 80,
        },
        {
          code: 'EVT-2026-04',
          title: 'มหกรรมนำเสนอผลงานวิจัยและนวัตกรรมนิสิต ประจำปี 2569',
          subtitle: 'เวทีประกวดและแลกเปลี่ยนโครงงานวิจัยระดับปริญญาตรีและบัณฑิตศึกษา',
          description:
            'งานแสดงโปสเตอร์ผลงานวิจัยและต้นแบบนวัตกรรมจาก 8 คณะวิชา พร้อมการประเมินจากคณะกรรมการผู้ทรงคุณวุฒิ (อยู่ระหว่างรอฝ่ายบริหารอนุมัติการจัดงาน)',
          category: 'symposium',
          coverImageUrl: '/src/assets/images/campus_research_symposium_1794832826316.jpg',
          location: 'โถงนิทรรศการ หอสมุดกลางมหาวิทยาลัย',
          room: 'Atrium Zone A-C',
          startAt: evt4Start,
          endAt: evt4End,
          registrationOpenAt: now,
          registrationCloseAt: evt4Start,
          maxCapacity: 80,
          eligibilityCriteria: 'นิสิต คณาจารย์ และนักวิจัย',
          allowedAccountTypes: ['student', 'faculty', 'staff'],
          primaryOrganizerId: org1Id,
          status: 'pending_approval',
          allowWalkIn: true,
          waitingListMode: 'manual_staff',
          certEnabled: true,
          certMinMinutes: 120,
          certMinPercent: 70,
        },
      ])
      .returning();

    // Organizers & Speakers & Form Fields
    await db.insert(eventOrganizers).values([
      { eventId: evt1.id, profileId: org1Id, isPrimary: true, roleLabel: 'Primary Organizer' },
      { eventId: evt2.id, profileId: org2Id, isPrimary: true, roleLabel: 'Primary Organizer' },
      { eventId: evt3.id, profileId: org2Id, isPrimary: true, roleLabel: 'Primary Organizer' },
      { eventId: evt4.id, profileId: org1Id, isPrimary: true, roleLabel: 'Primary Organizer' },
    ]);

    await db.insert(eventSpeakers).values([
      {
        eventId: evt1.id,
        profileId: org1Id,
        speakerName: 'ผศ.ดร.สมชาย พัฒนกิจ',
        speakerTitle: 'หัวหน้าศูนย์วิจัย Data Intelligence',
        organization: 'คณะเทคโนโลยีสารสนเทศ',
        topic: 'LLM Workflows & Reproducible Research Pipelines',
        bio: 'ผู้เชี่ยวชาญด้าน Machine Learning และระบบฐานข้อมูลวิจัยขนาดใหญ่',
        sessionStartAt: evt1Start,
        sessionEndAt: evt1End,
      },
      {
        eventId: evt2.id,
        profileId: org2Id,
        speakerName: 'อ.ดร.ณัฐพร ศิริวัฒน์',
        speakerTitle: 'อาจารย์ประจำสาขานวัตกรรมการออกแบบ',
        organization: 'คณะสถาปัตยกรรมศาสตร์และการออกแบบ',
        topic: 'Net-Zero Campus & Adaptive Learning Spaces',
        bio: 'นักวิจัยด้านสถาปัตยกรรมเพื่อความยั่งยืนและเมืองอัจฉริยะ',
        sessionStartAt: evt2Start,
        sessionEndAt: evt2End,
      },
      {
        eventId: evt3.id,
        profileId: org2Id,
        speakerName: 'อ.ดร.ณัฐพร ศิริวัฒน์',
        speakerTitle: 'Design Thinking Facilitator',
        organization: 'Co-Creation Learning Hub',
        topic: 'Rapid Prototyping for University Services',
        sessionStartAt: evt3Start,
        sessionEndAt: evt3End,
      },
    ]);

    await db.insert(registrationFormFields).values([
      {
        eventId: evt1.id,
        fieldKey: 'experience_level',
        label: 'ระดับทักษะการเขียนโปรแกรม Python / การวิเคราะห์ข้อมูล',
        fieldType: 'select',
        options: ['เริ่มต้น (Beginner)', 'ปานกลาง (Intermediate)', 'ขั้นสูง (Advanced)'],
        isRequired: true,
        sortOrder: 1,
      },
      {
        eventId: evt1.id,
        fieldKey: 'bring_laptop',
        label: 'นำคอมพิวเตอร์พกพามาใช้งานด้วยตนเอง',
        fieldType: 'checkbox',
        options: [],
        isRequired: false,
        sortOrder: 2,
      },
      {
        eventId: evt3.id,
        fieldKey: 'expectation',
        label: 'ปัญหาหรือโจทย์บริการในมหาวิทยาลัยที่สนใจนำมาออกแบบ',
        fieldType: 'textarea',
        options: [],
        isRequired: true,
        sortOrder: 1,
      },
    ]);

    // Approvals history
    await db.insert(eventApprovals).values([
      {
        eventId: evt1.id,
        submittedByProfileId: org1Id,
        reviewedByProfileId: org2Id,
        decision: 'approved',
        comment: 'อนุมัติจัดกิจกรรมและเปิดใช้ห้องปฏิบัติการ IT Lab 402',
        reviewedAt: new Date(now.getTime() - 8 * dayMs),
      },
      {
        eventId: evt2.id,
        submittedByProfileId: org2Id,
        reviewedByProfileId: org1Id,
        decision: 'approved',
        comment: 'อนุมัติใช้หอประชุมใหญ่และงบประมาณสนับสนุนวิทยากร',
        reviewedAt: new Date(now.getTime() - 4 * dayMs),
      },
      {
        eventId: evt4.id,
        submittedByProfileId: org1Id,
        decision: 'pending',
        comment: 'ส่งคำขออนุมัติการใช้พื้นที่หอสมุดกลางและงบจัดทำโปสเตอร์',
      },
    ]);

    // Seed real registrations + attendance logs for Event 1 & full capacity + waiting list for Event 3
    const [reg1, reg2] = await db
      .insert(registrations)
      .values([
        {
          eventId: evt1.id,
          profileId: stu1Id,
          fullName: 'นางสาวพิมพ์ชนก กิตติวงศ์',
          email: 'pimchanok.k@student.university.ac.th',
          studentOrStaffId: '66010428',
          faculty: 'คณะเทคโนโลยีสารสนเทศ',
          phone: '089-412-3301',
          registrationType: 'online',
          status: 'checked_out',
          qrToken: 'UNIEVT-EVT202601-PIM01',
          customAnswers: {
            experience_level: 'ปานกลาง (Intermediate)',
            bring_laptop: true,
          },
          totalAttendedMinutes: 145,
          isCurrentlyInside: false,
          registeredAt: new Date(now.getTime() - 5 * dayMs),
        },
        {
          eventId: evt1.id,
          profileId: stu2Id,
          fullName: 'นายธนวัฒน์ มั่นคง',
          email: 'tanawat.m@student.university.ac.th',
          studentOrStaffId: '66010915',
          faculty: 'คณะวิศวกรรมศาสตร์',
          phone: '081-775-9021',
          registrationType: 'walk_in',
          status: 'checked_in',
          qrToken: 'UNIEVT-EVT202601-TAN02',
          customAnswers: {
            experience_level: 'เริ่มต้น (Beginner)',
            bring_laptop: true,
          },
          registeredByStaffId: org1Id,
          totalAttendedMinutes: 45,
          isCurrentlyInside: true,
          registeredAt: new Date(now.getTime() - 2 * hourMs),
        },
      ])
      .returning();

    // Event 3 full capacity (2/2) + 1 Waiting list entry
    await db.insert(registrations).values([
      {
        eventId: evt3.id,
        profileId: stu1Id,
        fullName: 'นางสาวพิมพ์ชนก กิตติวงศ์',
        email: 'pimchanok.k@student.university.ac.th',
        studentOrStaffId: '66010428',
        faculty: 'คณะเทคโนโลยีสารสนเทศ',
        phone: '089-412-3301',
        registrationType: 'online',
        status: 'confirmed',
        qrToken: 'UNIEVT-EVT202603-PIM01',
        customAnswers: { expectation: 'ระบบจองห้องอ่านหนังสือและคิวลงทะเบียน' },
        totalAttendedMinutes: 0,
        isCurrentlyInside: false,
      },
      {
        eventId: evt3.id,
        profileId: stu2Id,
        fullName: 'นายธนวัฒน์ มั่นคง',
        email: 'tanawat.m@student.university.ac.th',
        studentOrStaffId: '66010915',
        faculty: 'คณะวิศวกรรมศาสตร์',
        phone: '081-775-9021',
        registrationType: 'online',
        status: 'confirmed',
        qrToken: 'UNIEVT-EVT202603-TAN02',
        customAnswers: { expectation: 'การสื่อสารข้อมูลกิจกรรมระหว่างคณะ' },
        totalAttendedMinutes: 0,
        isCurrentlyInside: false,
      },
    ]);

    await db.insert(waitingList).values({
      eventId: evt3.id,
      profileId: stu3Id,
      fullName: 'นางสาวกัญญารัตน์ วงศ์สุวรรณ',
      email: 'kanyarat.w@student.university.ac.th',
      studentOrStaffId: '67020114',
      faculty: 'คณะบริหารธุรกิจ',
      phone: '086-229-4410',
      customAnswers: { expectation: 'ปรับปรุงประสบการณ์ลงทะเบียนกิจกรรมนิสิต' },
      queuePosition: 1,
      status: 'waiting',
    });

    // Attendance logs for Event 1 (showing multi-entry support!)
    await db.insert(attendanceLogs).values([
      {
        eventId: evt1.id,
        registrationId: reg1.id,
        action: 'check_in',
        scannedAt: new Date(evt1Start.getTime() + 5 * 60 * 1000),
        scannedByProfileId: org1Id,
        scanMethod: 'qr_camera',
        note: 'เข้างานรอบเช้า',
      },
      {
        eventId: evt1.id,
        registrationId: reg1.id,
        action: 'check_out',
        scannedAt: new Date(evt1Start.getTime() + 150 * 60 * 1000),
        scannedByProfileId: org1Id,
        scanMethod: 'qr_camera',
        durationMinutesFromPrev: 145,
        note: 'เช็กเอาต์หลังจบภาคปฏิบัติ',
      },
      {
        eventId: evt1.id,
        registrationId: reg2.id,
        action: 'check_in',
        scannedAt: new Date(evt1Start.getTime() + 20 * 60 * 1000),
        scannedByProfileId: org1Id,
        scanMethod: 'staff_desk',
        note: 'ลงทะเบียน Walk-in หน้าห้อง Lab 402',
      },
      {
        eventId: evt1.id,
        registrationId: reg2.id,
        action: 'check_out',
        scannedAt: new Date(evt1Start.getTime() + 65 * 60 * 1000),
        scannedByProfileId: org1Id,
        scanMethod: 'qr_camera',
        durationMinutesFromPrev: 45,
        note: 'พักเบรกออกนอกห้อง',
      },
      {
        eventId: evt1.id,
        registrationId: reg2.id,
        action: 'check_in',
        scannedAt: new Date(evt1Start.getTime() + 80 * 60 * 1000),
        scannedByProfileId: org1Id,
        scanMethod: 'qr_camera',
        note: 'กลับเข้าห้อง Lab ช่วงบ่าย',
      },
    ]);

    // Certificate issued for Pimchanok (145 mins >= 90 mins min)
    await db.insert(certificates).values({
      eventId: evt1.id,
      registrationId: reg1.id,
      profileId: stu1Id,
      certificateCode: 'CERT-2026-EVT01-0001',
      recipientName: 'นางสาวพิมพ์ชนก กิตติวงศ์',
      attendedMinutes: 145,
      attendancePercent: 60,
      status: 'issued',
      issuedByProfileId: org1Id,
      emailSentAt: new Date(now.getTime() - 15 * 60 * 1000),
    });
  } catch (error) {
    console.error('Baseline seed failed:', error);
    throw new Error('Failed to initialize baseline database state.', {
      cause: error,
    });
  }
}

export class AuthDomainError extends Error {
  status = 403;
  constructor(message: string) {
    super(message);
    this.name = 'AuthDomainError';
  }
}

export async function getOrCreateProfileWithRoles(decoded: DecodedIdToken) {
  try {
    await ensureBaselineData();

    const signInProvider = decoded.firebase?.sign_in_provider || '';
    const email = (decoded.email || '').trim().toLowerCase();

    const effectiveEmail = email || `${decoded.uid}@university.ac.th`;
    const displayName = decoded.name || effectiveEmail.split('@')[0];
    const inferredAccountType =
      effectiveEmail.endsWith('@live4.utcc.ac.th') ||
      effectiveEmail.includes('student')
        ? 'student'
        : 'staff';

    // 1. Try finding profile by current Firebase UID
    let [profile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, decoded.uid))
      .limit(1);

    // 2. If not found by UID, preserve existing user & roles by matching verified email or Microsoft university SSO
    const isTrustedEmailForLinking =
      decoded.email_verified === true ||
      (signInProvider === 'microsoft.com' &&
        (email.endsWith('@live4.utcc.ac.th') ||
          email.endsWith('@utcc.ac.th')));

    if (!profile && email && isTrustedEmailForLinking) {
      const [existingByEmail] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.email, effectiveEmail))
        .limit(1);

      if (existingByEmail) {
        const [linkedProfile] = await db
          .update(profiles)
          .set({
            uid: decoded.uid,
            avatarUrl: existingByEmail.avatarUrl || decoded.picture || null,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, existingByEmail.id))
          .returning();
        profile = linkedProfile;
      }
    }

    // 3. Otherwise create a brand new profile, or refresh existing UID row
    if (!profile) {
      const [upserted] = await db
        .insert(profiles)
        .values({
          uid: decoded.uid,
          email: effectiveEmail,
          fullName: displayName,
          avatarUrl: decoded.picture || null,
          accountType: inferredAccountType,
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: {
            email: effectiveEmail,
            avatarUrl: decoded.picture || null,
            updatedAt: new Date(),
          },
        })
        .returning();
      profile = upserted;
    } else if (profile.email !== effectiveEmail || (!profile.avatarUrl && decoded.picture)) {
      const [refreshed] = await db
        .update(profiles)
        .set({
          email: effectiveEmail,
          avatarUrl: profile.avatarUrl || decoded.picture || null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profile.id))
        .returning();
      profile = refreshed;
    }

    // Check existing roles for this profile (never overwrite existing roles!)
    const existingRoles = await db
      .select({
        code: roles.code,
        nameTh: roles.nameTh,
        nameEn: roles.nameEn,
      })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.profileId, profile.id));

    if (existingRoles.length === 0) {
      // Check if ANY real non-seed admin exists in system yet
      const adminRoleRows = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.code, 'admin'))
        .limit(1);

      let hasExistingAdmin = false;
      if (adminRoleRows.length > 0) {
        const admins = await db
          .select({ id: userRoles.id })
          .from(userRoles)
          .where(eq(userRoles.roleId, adminRoleRows[0].id))
          .limit(1);
        hasExistingAdmin = admins.length > 0;
      }

      const allRoleRows = await db.select().from(roles);
      if (!hasExistingAdmin) {
        // First authenticated user becomes System Admin + can exercise all 6 roles
        await db
          .insert(userRoles)
          .values(
            allRoleRows.map((r) => ({
              profileId: profile.id,
              roleId: r.id,
              assignedBy: profile.id,
            }))
          )
          .onConflictDoNothing();
      } else {
        // Subsequent users start as Participant
        const participantRole = allRoleRows.find((r) => r.code === 'participant');
        if (participantRole) {
          await db
            .insert(userRoles)
            .values({
              profileId: profile.id,
              roleId: participantRole.id,
            })
            .onConflictDoNothing();
        }
      }
    }

    const finalRoles = await db
      .select({
        id: roles.id,
        code: roles.code,
        nameTh: roles.nameTh,
        nameEn: roles.nameEn,
      })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.profileId, profile.id));

    return {
      profile,
      roles: finalRoles.map((r) => r.code as RoleCode),
      roleDetails: finalRoles,
    };
  } catch (error) {
    if (error instanceof AuthDomainError) {
      throw error;
    }
    console.error('getOrCreateProfileWithRoles failed:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export function generateQrToken(eventCode: string): string {
  const cleanCode = eventCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `UNIEVT-${cleanCode}-${suffix}`;
}

export function generateCertificateCode(eventCode: string, regId: number): string {
  const cleanCode = eventCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const hash = crypto
    .createHash('sha256')
    .update(`${cleanCode}-${regId}-${Date.now()}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `CERT-${cleanCode}-${String(regId).padStart(4, '0')}-${hash}`;
}

export async function getEnrichedEvents(currentProfileId?: number) {
  try {
    await ensureBaselineData();

    const eventRows = await db
      .select()
      .from(events)
      .orderBy(asc(events.startAt));

    if (eventRows.length === 0) return [];

    const eventIds = eventRows.map((e) => e.id);
    const organizerIds = Array.from(
      new Set(eventRows.map((e) => e.primaryOrganizerId))
    );

    const [
      organizerProfiles,
      speakersRows,
      formFieldRows,
      regRows,
      waitlistRows,
      certRows,
      approvalRows,
    ] = await Promise.all([
      db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          faculty: profiles.faculty,
        })
        .from(profiles)
        .where(inArray(profiles.id, organizerIds)),
      db
        .select()
        .from(eventSpeakers)
        .where(inArray(eventSpeakers.eventId, eventIds)),
      db
        .select()
        .from(registrationFormFields)
        .where(inArray(registrationFormFields.eventId, eventIds))
        .orderBy(asc(registrationFormFields.sortOrder)),
      db
        .select()
        .from(registrations)
        .where(inArray(registrations.eventId, eventIds)),
      db
        .select()
        .from(waitingList)
        .where(inArray(waitingList.eventId, eventIds))
        .orderBy(asc(waitingList.queuePosition)),
      db
        .select()
        .from(certificates)
        .where(inArray(certificates.eventId, eventIds)),
      db
        .select()
        .from(eventApprovals)
        .where(inArray(eventApprovals.eventId, eventIds))
        .orderBy(desc(eventApprovals.submittedAt)),
    ]);

    const profileMap = new Map(organizerProfiles.map((p) => [p.id, p]));

    return eventRows.map((evt) => {
      const activeRegs = regRows.filter(
        (r) => r.eventId === evt.id && r.status !== 'cancelled'
      );
      const checkedInRegs = activeRegs.filter(
        (r) =>
          r.status === 'checked_in' ||
          r.status === 'checked_out' ||
          r.totalAttendedMinutes > 0 ||
          r.isCurrentlyInside
      );
      const insideCount = activeRegs.filter((r) => r.isCurrentlyInside).length;
      const walkInCount = activeRegs.filter(
        (r) => r.registrationType === 'walk_in'
      ).length;
      const activeWaitlist = waitlistRows.filter(
        (w) => w.eventId === evt.id && (w.status === 'waiting' || w.status === 'offered')
      );
      const evtCerts = certRows.filter(
        (c) => c.eventId === evt.id && c.status === 'issued'
      );

      const totalMinutesSum = checkedInRegs.reduce(
        (acc, r) => acc + (r.totalAttendedMinutes || 0),
        0
      );
      const avgMinutes =
        checkedInRegs.length > 0
          ? Math.round(totalMinutesSum / checkedInRegs.length)
          : 0;

      const myReg = currentProfileId
        ? regRows.find(
            (r) =>
              r.eventId === evt.id &&
              r.profileId === currentProfileId &&
              r.status !== 'cancelled'
          ) || null
        : null;

      const myWait = currentProfileId
        ? waitlistRows.find(
            (w) =>
              w.eventId === evt.id &&
              w.profileId === currentProfileId &&
              (w.status === 'waiting' || w.status === 'offered')
          ) || null
        : null;

      return {
        ...evt,
        primaryOrganizer: profileMap.get(evt.primaryOrganizerId) || null,
        speakers: speakersRows.filter((s) => s.eventId === evt.id),
        formFields: formFieldRows.filter((f) => f.eventId === evt.id),
        latestApproval: approvalRows.find((a) => a.eventId === evt.id) || null,
        stats: {
          registeredCount: activeRegs.length,
          remainingSeats: Math.max(0, evt.maxCapacity - activeRegs.length),
          isFull: activeRegs.length >= evt.maxCapacity,
          waitingListCount: activeWaitlist.length,
          checkedInCount: checkedInRegs.length,
          currentlyInsideCount: insideCount,
          walkInCount,
          noShowCount: activeRegs.filter((r) => r.status === 'no_show').length,
          avgAttendedMinutes: avgMinutes,
          certificateCount: evtCerts.length,
        },
        myRegistration: myReg,
        myWaitlist: myWait,
      };
    });
  } catch (error) {
    console.error('getEnrichedEvents failed:', error);
    throw new Error('Failed to load events.', { cause: error });
  }
}

export async function getSystemPolicies() {
  await ensureBaselineData();
  const [row] = await db
    .select()
    .from(systemPolicies)
    .where(eq(systemPolicies.key, 'pending_decisions'))
    .limit(1);
  return (row?.value || DEFAULT_PENDING_DECISIONS) as typeof DEFAULT_PENDING_DECISIONS;
}

export async function createNotification(input: {
  profileId: number;
  eventId?: number | null;
  type: string;
  channel?: string;
  title: string;
  message: string;
}) {
  try {
    await db.insert(notifications).values({
      profileId: input.profileId,
      eventId: input.eventId ?? null,
      type: input.type,
      channel: input.channel || 'in_app',
      title: input.title,
      message: input.message,
    });
  } catch (error) {
    console.error('createNotification warning:', error);
  }
}
