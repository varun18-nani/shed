import { prisma } from "@/lib/prisma";

export type PrismaTransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export interface DispatchTimetablePublishedInput {
  sectionId: string;
  academicYear: string;
  tx?: PrismaTransactionClient;
}

export interface RecipientInfo {
  userId: string;
  role: "ADMIN" | "FACULTY" | "STUDENT";
  name: string;
  email: string;
}

export interface DispatchResult {
  success: boolean;
  sectionId: string;
  sectionName: string;
  academicYear: string;
  recipientCount: number;
  facultyCount: number;
  studentCount: number;
  createdNotificationsCount: number;
}

/**
 * Resolves unique recipient users (active admins, assigned faculty,
 * and enrolled section students) for a published timetable.
 */
export async function resolveTimetableRecipients(
  sectionId: string,
  academicYear: string,
  client: PrismaTransactionClient | typeof prisma = prisma
): Promise<{ sectionName: string; recipients: RecipientInfo[] }> {
  // 1. Fetch section details with enrolled students and their user accounts
  const section = await client.section.findUnique({
    where: { id: sectionId },
    include: {
      students: {
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              isActive: true,
            },
          },
        },
      },
    },
  });

  if (!section) {
    throw new Error(`Section with id ${sectionId} not found`);
  }

  // 2. Fetch faculty assigned to timetable entries for this section and academic year
  const entries = await client.timetableEntry.findMany({
    where: {
      sectionId,
      academicYear,
    },
    include: {
      faculty: {
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              isActive: true,
            },
          },
        },
      },
    },
  });

  // Map ensures each user receives only one notification
  const recipientMap = new Map<string, RecipientInfo>();

  // 3. Add active admin recipients
  const admins = await client.user.findMany({
    where: {
      role: "ADMIN",
      isActive: true,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  });

  for (const admin of admins) {
    if (!recipientMap.has(admin.id)) {
      recipientMap.set(admin.id, {
        userId: admin.id,
        role: "ADMIN",
        name: `${admin.firstName} ${admin.lastName}`.trim(),
        email: admin.email,
      });
    }
  }

  // 4. Add assigned active faculty recipients
  for (const entry of entries) {
    const facUser = entry.faculty?.user;

    if (facUser && facUser.isActive && !recipientMap.has(facUser.id)) {
      recipientMap.set(facUser.id, {
        userId: facUser.id,
        role: "FACULTY",
        name: `${facUser.firstName} ${facUser.lastName}`.trim(),
        email: facUser.email,
      });
    }
  }

  // 5. Add enrolled active student recipients
  for (const student of section.students) {
    const stuUser = student.user;

    if (stuUser && stuUser.isActive && !recipientMap.has(stuUser.id)) {
      recipientMap.set(stuUser.id, {
        userId: stuUser.id,
        role: "STUDENT",
        name: `${stuUser.firstName} ${stuUser.lastName}`.trim(),
        email: stuUser.email,
      });
    }
  }

  return {
    sectionName: section.name,
    recipients: Array.from(recipientMap.values()),
  };
}

/**
 * Creates persistent in-app notifications for all recipients of a published timetable.
 * Compatible with Prisma transactions. Errors propagate to the caller.
 */
export async function dispatchTimetablePublishedNotification(
  input: DispatchTimetablePublishedInput
): Promise<DispatchResult> {
  const { sectionId, academicYear, tx } = input;
  const client = tx ?? prisma;

  const { sectionName, recipients } = await resolveTimetableRecipients(
    sectionId,
    academicYear,
    client
  );

  if (recipients.length === 0) {
    return {
      success: true,
      sectionId,
      sectionName,
      academicYear,
      recipientCount: 0,
      facultyCount: 0,
      studentCount: 0,
      createdNotificationsCount: 0,
    };
  }

  const title = "Timetable Published";
  const message = `The timetable for Section ${sectionName} (${academicYear}) has been published.`;

  const notificationData = recipients.map((recipient) => ({
    userId: recipient.userId,
    title,
    message,
    type: "TIMETABLE_PUBLISHED" as const,
    link:
      recipient.role === "FACULTY"
        ? "/faculty/timetable"
        : recipient.role === "STUDENT"
          ? "/student/timetable"
          : "/admin/timetable",
    isRead: false,
  }));

  const createResult = await client.notification.createMany({
    data: notificationData,
  });

  const facultyCount = recipients.filter(
    (recipient) => recipient.role === "FACULTY"
  ).length;

  const studentCount = recipients.filter(
    (recipient) => recipient.role === "STUDENT"
  ).length;

  return {
    success: true,
    sectionId,
    sectionName,
    academicYear,
    recipientCount: recipients.length,
    facultyCount,
    studentCount,
    createdNotificationsCount: createResult.count,
  };
}
