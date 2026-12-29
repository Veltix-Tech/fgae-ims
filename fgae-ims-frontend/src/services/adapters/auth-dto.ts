import {
  AuthError,
  roles,
  type Identity,
  type Role,
  type RoleGrant,
  type Scope,
} from "../contracts/auth";

export function normalizeApiRole(value: unknown) {
  if (value === "SYSTEM_ADMIN") return "SUPER_ADMIN";
  if (value === "HR_OFFICER") return "HR";
  return value;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AuthError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}
function string(value: unknown): string {
  if (typeof value !== "string" || !value)
    throw new AuthError("INVALID_RESPONSE");
  return value;
}
export function envelope(value: unknown): Record<string, unknown> {
  const body = record(value);
  if (body.success !== true && body.status !== "success")
    throw new AuthError("INVALID_RESPONSE");
  if (body.data === undefined) {
    if (body.user && typeof body.user === "object") return record(body.user);
    throw new AuthError("INVALID_RESPONSE");
  }
  return record(body.data);
}
export function mapIdentity(value: unknown): Identity {
  const dto = record(value);
  if (
    dto.access &&
    typeof dto.access === "object" &&
    !Array.isArray(dto.access)
  ) {
    const access = record(dto.access);
    const role = normalizeApiRole(access.role);
    if (
      typeof dto.id !== "string" ||
      !dto.id ||
      typeof dto.email !== "string" ||
      !dto.email ||
      typeof dto.status !== "string" ||
      !["ACTIVE", "PENDING"].includes(dto.status) ||
      typeof dto.firstName !== "string" ||
      typeof dto.lastName !== "string"
    )
      throw new AuthError("INVALID_RESPONSE");
    const grants: RoleGrant[] = [];
    if (roles.includes(role as Role)) {
      if (role === "SUPER_ADMIN")
        grants.push({
          role: "SUPER_ADMIN",
          scope: { kind: "global", id: "*" },
        });
      else {
        const areaIds = Array.isArray(access.areaIds)
          ? access.areaIds.filter(
              (id): id is string => typeof id === "string" && !!id,
            )
          : [];
        const branchIds = Array.isArray(access.branchIds)
          ? access.branchIds.filter(
              (id): id is string => typeof id === "string" && !!id,
            )
          : [];
        for (const id of areaIds)
          grants.push({ role: role as Role, scope: { kind: "area", id } });
        for (const id of branchIds)
          grants.push({ role: role as Role, scope: { kind: "branch", id } });
      }
    }
    return {
      id: dto.id,
      name: `${dto.firstName} ${dto.lastName}`.trim(),
      email: dto.email,
      grants,
      accountState: dto.status as Identity["accountState"],
      mustChangePassword: Boolean(
        dto.mustChangePassword ?? dto.must_change_password,
      ),
    };
  }
  if (
    !Array.isArray(dto.role_grants) ||
    !["ACTIVE", "PENDING"].includes(String(dto.account_status)) ||
    typeof dto.must_change_password !== "boolean"
  )
    throw new AuthError("INVALID_RESPONSE");
  const grants: RoleGrant[] = [];
  for (const entry of dto.role_grants) {
    const grant = record(entry);
    const role = normalizeApiRole(grant.role);
    // Unknown roles never acquire capabilities. Backend identifiers need agreement (C-AUTH-01).
    if (!roles.includes(role as Role)) continue;
    const scope = record(grant.scope);
    if (
      !["global", "area", "branch", "supervision", "project", "self"].includes(
        String(scope.kind),
      )
    ) {
      throw new AuthError("INVALID_RESPONSE");
    }
    if (role === "SUPER_ADMIN" && scope.kind !== "global")
      throw new AuthError("INVALID_RESPONSE");
    grants.push({
      role: role as Role,
      scope: { kind: scope.kind as Scope["kind"], id: string(scope.id) },
    });
  }
  return {
    id: string(dto.id),
    name: string(dto.display_name),
    email: string(dto.email),
    grants,
    accountState: dto.account_status as Identity["accountState"],
    mustChangePassword: dto.must_change_password,
  };
}
