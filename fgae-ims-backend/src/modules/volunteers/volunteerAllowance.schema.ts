import { z } from "zod";

import { createAllowanceSchema } from "../finance/finance.validation.js";

export const volunteerAllowanceSubmissionSchema = createAllowanceSchema.extend({
  volunteerAssignmentId: z.string().uuid(),
}).strict();

export type VolunteerAllowanceSubmissionInput = z.infer<
  typeof volunteerAllowanceSubmissionSchema
>;
