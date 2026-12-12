import prisma from "../../config/db.js";
import type { Permission } from "../auth/permissions.js";

export const hasPermission = async (
  userId: string,
  permission: Permission,
): Promise<boolean> => {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      status: "ACTIVE",
      roleAssignments: {
        some: {
          revokedAt: null,
          role: {
            permissions: {
              some: {
                permission: {
                 key: permission,
                },
              },
            },
          },
        },
      },
    },
    select: {
      id: true,
    },
  });

  return Boolean(user);
};