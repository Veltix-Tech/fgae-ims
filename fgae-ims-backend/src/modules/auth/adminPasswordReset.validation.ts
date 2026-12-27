import { z } from "zod";

export const adminPasswordResetSchema = z.object({
  targetUserId: z.string().uuid("Invalid target user ID"),
});
