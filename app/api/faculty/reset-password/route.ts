import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { verifyToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// ============================================================
// POST /api/faculty/reset-password
// Admin-only endpoint to securely reset a faculty member's password.
// ============================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate user session
    let sessionToken = request.cookies.get("session")?.value;
    if (!sessionToken) {
      try {
        const cookieStore = await cookies();
        sessionToken = cookieStore.get("session")?.value;
      } catch {
        // fallback for direct test invocation
      }
    }

    if (!sessionToken) {
      return NextResponse.json(
        { error: "Unauthorized: No active session" },
        { status: 401 }
      );
    }

    const payload = await verifyToken(sessionToken);
    if (!payload || !payload.id) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid session" },
        { status: 401 }
      );
    }

    // 2. Authorize ADMIN role
    if (payload.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Admin access required" },
        { status: 403 }
      );
    }

    // 3. Parse and validate body
    const body = await request.json();
    const facultyId = String(body.facultyId ?? "").trim();
    const newPassword = String(body.newPassword ?? "");

    if (!facultyId) {
      return NextResponse.json(
        { error: "Faculty ID is required" },
        { status: 400 }
      );
    }

    if (!newPassword) {
      return NextResponse.json(
        { error: "New password is required" },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "Password must contain at least 8 characters" },
        { status: 400 }
      );
    }

    // 4. Find the existing faculty and linked User
    const faculty = await prisma.faculty.findUnique({
      where: { id: facultyId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!faculty || !faculty.user) {
      return NextResponse.json(
        { error: "Faculty member not found" },
        { status: 404 }
      );
    }

    // 5. Hash password with bcrypt (12 rounds)
    const passwordHash = await bcrypt.hash(newPassword, 12);

    // 6. Update ONLY the linked User's passwordHash
    await prisma.user.update({
      where: { id: faculty.user.id },
      data: { passwordHash },
    });

    // 7. Return safe success response (never leak password or passwordHash)
    return NextResponse.json(
      {
        success: true,
        message: `Password reset successfully for ${faculty.user.firstName} ${faculty.user.lastName}`,
        facultyId: faculty.id,
        email: faculty.user.email,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("POST /api/faculty/reset-password ERROR:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to reset faculty password" },
      { status: 500 }
    );
  }
}
