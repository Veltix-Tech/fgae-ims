-- Two actionable Volunteer Manager notification types
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'NEW_APPLICATION_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROJECT_ASSIGNMENT_REQUIRED';