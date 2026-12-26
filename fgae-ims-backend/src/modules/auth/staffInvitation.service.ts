import { createStaffAccount } from "./accountManagement.service.js";

type CreateStaffInput = Parameters<typeof createStaffAccount>[0];

export const createStaffAccountWithInvitation = async (
  input: CreateStaffInput,
) => {
  return createStaffAccount(input);
};
