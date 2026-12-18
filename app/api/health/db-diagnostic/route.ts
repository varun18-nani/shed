import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function isAuthorized(authHeader: string | null, expectedToken: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const providedToken = authHeader.slice(7).trim();
  if (!providedToken) {
    return false;
  }

  const providedBuffer = Buffer.from(providedToken, "utf8");
  const expectedBuffer = Buffer.from(expectedToken, "utf8");

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

export async function GET(request: NextRequest) {
  const expectedToken = process.env.DIAGNOSTIC_TOKEN?.trim();

  if (!expectedToken) {
    return NextResponse.json(
      { error: "Diagnostic endpoint disabled" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  if (!isAuthorized(request.headers.get("authorization"), expectedToken)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const [dbMetaRows, users, adminUsers, timeSlots, timetableEntries] =
      await Promise.all([
        prisma.$queryRaw<
          Array<{ database: string; schema: string; version: string }>
        >`SELECT current_database() AS database, current_schema() AS schema, version() AS version`,
        prisma.user.count(),
        prisma.user.count({ where: { role: "ADMIN" } }),
        prisma.timeSlot.count(),
        prisma.timetableEntry.count(),
      ]);

    const dbMeta = dbMetaRows[0];

    return NextResponse.json(
      {
        database: dbMeta?.database ?? null,
        schema: dbMeta?.schema ?? null,
        postgresVersion: dbMeta?.version ?? null,
        counts: {
          users,
          adminUsers,
          timeSlots,
          timetableEntries,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    console.error("GET /api/health/db-diagnostic failed");
    return NextResponse.json(
      { error: "Diagnostic query failed" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}