-- Create notification enum
CREATE TYPE "NotificationType" AS ENUM (
    'TIMETABLE_PUBLISHED',
    'TIMETABLE_UPDATED',
    'TIMETABLE_ARCHIVED',
    'SYSTEM_ALERT'
);

-- Create notification table
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL DEFAULT 'TIMETABLE_PUBLISHED',
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- Create indexes
CREATE INDEX "Notification_userId_idx"
ON "Notification"("userId");

CREATE INDEX "Notification_userId_isRead_idx"
ON "Notification"("userId", "isRead");

CREATE INDEX "Notification_createdAt_idx"
ON "Notification"("createdAt");

-- Create user relation
ALTER TABLE "Notification"
ADD CONSTRAINT "Notification_userId_fkey"
FOREIGN KEY ("userId")
REFERENCES "User"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
