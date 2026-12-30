import {
  RegistrationError,
  type RegistrationErrorCode,
} from "../contracts/registration";
import { AreaError, areaCodes, type AreaInput } from "../contracts/areas";
import {
  AccessError,
  accessCodes,
  type AccessInput,
} from "../contracts/user-access";
import { portfolioPath, type PortfolioKind } from "../contracts/portfolio";
import type { ParticipantKind } from "../contracts/participant-overview";
import type { ManagerKind } from "../contracts/manager-overview";
import { AccountError, accountCodes } from "../contracts/account";
import { OverviewError } from "../contracts/overview";
import { AuthError, type AuthErrorCode } from "../contracts/auth";
import { envelope } from "../adapters/auth-dto";
import {
  FirstLoginError,
  type FirstLoginErrorCode,
  type FirstLoginInput,
} from "../contracts/first-login";
import { ApplicationError } from "../contracts/application";
import { CorrectionError, correctionCodes } from "../contracts/corrections";
import type { PersonField } from "../contracts/registration";

const knownErrors = new Set<AuthErrorCode>([
  "INVALID_CREDENTIALS",
  "INACTIVE_ACCOUNT",
  "NETWORK",
  "UNAVAILABLE",
  "RATE_LIMITED",
  "SESSION_EXPIRED",
]);
export class AuthClient {
  private accessToken: string | null = null;
  private renewal: Promise<void> | null = null;
  private generation = 0;
  constructor(
    private readonly baseUrl: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  clear() {
    this.generation++;
    this.accessToken = null;
  }
  private setToken(data: Record<string, unknown>, generation: number) {
    if (generation !== this.generation) throw new AuthError("SESSION_EXPIRED");
    const token = data.access_token ?? data.accessToken;
    if (typeof token !== "string" || !token)
      throw new AuthError("INVALID_RESPONSE");
    this.accessToken = token;
  }
  private async request(
    path: string,
    method: string,
    body?: unknown,
    signal?: AbortSignal,
    extraHeaders?: Record<string, string>,
  ) {
    try {
      const fetcher = this.fetcher;
      return await fetcher(`${this.baseUrl}${path}`, {
        method,
        credentials: "include",
        cache: "no-store",
        signal,
        headers: {
          ...extraHeaders,
          ...(body && !(body instanceof FormData)
            ? { "Content-Type": "application/json" }
            : {}),
          ...(this.accessToken
            ? { Authorization: `Bearer ${this.accessToken}` }
            : {}),
        },
        ...(body
          ? { body: body instanceof FormData ? body : JSON.stringify(body) }
          : {}),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        throw error;
      throw new AuthError("NETWORK");
    }
  }
  private async parseEnvelope(response: Response) {
    if (!response.ok) {
      let code: unknown;
      try {
        code = ((await response.json()) as { code?: unknown }).code;
      } catch {
        /* Non-JSON errors use HTTP fallback. */
      }
      if (knownErrors.has(code as AuthErrorCode))
        throw new AuthError(code as AuthErrorCode);
      throw new AuthError(
        response.status === 401
          ? "SESSION_EXPIRED"
          : response.status === 429
            ? "RATE_LIMITED"
            : "UNAVAILABLE",
      );
    }
    try {
      const body = (await response.json()) as { metadata?: unknown };
      return { data: envelope(body), metadata: body.metadata };
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError("INVALID_RESPONSE");
    }
  }
  private async parse(response: Response) {
    return (await this.parseEnvelope(response)).data;
  }
  async login(
    credentials: { email: string; password: string },
    signal?: AbortSignal,
  ) {
    this.clear();
    const generation = this.generation;
    const response = await this.request(
      "/auth/login",
      "POST",
      credentials,
      signal,
    );
    if (response.status === 401) throw new AuthError("INVALID_CREDENTIALS");
    this.setToken(await this.parse(response), generation);
  }
  async refresh() {
    if (!this.renewal) {
      const generation = this.generation;
      this.renewal = this.request("/auth/refresh", "POST")
        .then((r) => this.parse(r))
        .then((data) => this.setToken(data, generation))
        .catch((error) => {
          if (generation === this.generation) this.clear();
          throw error;
        })
        .finally(() => {
          this.renewal = null;
        });
    }
    return this.renewal;
  }
  async me(signal?: AbortSignal) {
    const generation = this.generation;
    let response = await this.request("/auth/me", "GET", undefined, signal);
    if (response.status === 401) {
      await this.refresh();
      response = await this.request("/auth/me", "GET", undefined, signal);
    }
    if (generation !== this.generation) throw new AuthError("SESSION_EXPIRED");
    try {
      return await this.parse(response);
    } catch (error) {
      if (error instanceof AuthError && error.code === "SESSION_EXPIRED")
        this.clear();
      throw error;
    }
  }
  async logout() {
    // C-AUTH-04 is proposed: backend must revoke its refresh cookie, not just the memory token.
    try {
      await this.parse(await this.request("/auth/logout", "POST"));
    } finally {
      this.clear();
    }
  }
  async logoutAll() {
    try {
      const response = await this.request("/auth/logout-all", "POST");
      if (!response.ok) {
        throw new AuthError(
          response.status === 401
            ? "SESSION_EXPIRED"
            : response.status === 429
              ? "RATE_LIMITED"
              : "UNAVAILABLE",
        );
      }
      await response.json().catch(() => ({}));
    } finally {
      this.clear();
    }
  }
  async adminResetPassword(targetUserId: string, signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request(
        "/auth/staff/reset-password",
        "POST",
        { targetUserId },
        signal,
      );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AccessError("SESSION_EXPIRED");
    if (!response.ok) {
      throw new AccessError(
        response.status === 403
          ? "FORBIDDEN"
          : response.status === 404
            ? "NOT_FOUND"
            : response.status === 429
              ? "RATE_LIMITED"
              : "UNAVAILABLE",
      );
    }
    const body = (await response.json()) as { data?: Record<string, unknown> };
    return body?.data ?? {};
  }
  async assignStaffRole(
    input: {
      targetUserId: string;
      roleCode: string;
      scope: { organizationId: string; areaId?: string; branchId?: string };
      reason?: string;
    },
    signal?: AbortSignal,
  ) {
    const generation = this.generation;
    const send = () =>
      this.request("/auth/staff/role", "PATCH", input, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AccessError("SESSION_EXPIRED");
    if (!response.ok) {
      throw new AccessError(
        response.status === 403
          ? "FORBIDDEN"
          : response.status === 404
            ? "NOT_FOUND"
            : response.status === 409
              ? "CONFLICT"
              : response.status === 429
                ? "RATE_LIMITED"
                : "UNAVAILABLE",
      );
    }
    const body = (await response.json()) as { data?: Record<string, unknown> };
    return body?.data ?? {};
  }
  async ownApplication(signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request("/volunteers/applications/me", "GET", undefined, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new ApplicationError("SESSION_EXPIRED");
    if (response.status === 403) throw new ApplicationError("FORBIDDEN");
    const data = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new ApplicationError("SESSION_EXPIRED");
    return data;
  }
  async adminOverview(signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request(
        "/workspaces/super-admin/overview",
        "GET",
        undefined,
        signal,
      );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    if (response.status === 403) throw new OverviewError("FORBIDDEN");
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    return result;
  }
  async managerOverview(kind: ManagerKind, signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request(`/workspaces/${kind}/overview`, "GET", undefined, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    if (response.status === 403) throw new OverviewError("FORBIDDEN");
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    return result;
  }
  async participantOverview(kind: ParticipantKind, signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request(`/workspaces/${kind}/overview`, "GET", undefined, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    if (response.status === 403) throw new OverviewError("FORBIDDEN");
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    return result;
  }
  async areas(input?: AreaInput, signal?: AbortSignal) {
    return this.organization("/areas", input ? "POST" : "GET", input, signal);
  }
  async paymentRequest(
    path: string,
    body: unknown,
    paymentToken: string,
    method = "POST",
  ) {
    const response = await this.request(path, method, body, undefined, {
      "X-Application-Payment-Token": paymentToken,
    });
    return this.parse(response);
  }
  async staffApplicationRequest(body: unknown) {
    let response = await this.request(
      "/api/volunteers/applications/staff-assisted",
      "POST",
      body,
    );
    if (response.status === 401) {
      await this.refresh();
      response = await this.request(
        "/api/volunteers/applications/staff-assisted",
        "POST",
        body,
      );
    }
    if (!response.ok)
      throw new AuthError(
        response.status === 403
          ? "UNAVAILABLE"
          : response.status === 429
            ? "RATE_LIMITED"
            : "UNAVAILABLE",
      );
    const result = (await response.json()) as {
      success?: boolean;
      data?: unknown;
      paymentAccess?: unknown;
    };
    if (result.success !== true || !result.data || !result.paymentAccess)
      throw new AuthError("INVALID_RESPONSE");
    return { application: result.data, paymentAccess: result.paymentAccess };
  }
  async organization(
    path: string,
    method: string,
    input?: unknown,
    signal?: AbortSignal,
  ) {
    const generation = this.generation;
    const idempotencyKey =
      input &&
      typeof input === "object" &&
      "idempotencyKey" in input &&
      typeof input.idempotencyKey === "string"
        ? input.idempotencyKey
        : undefined;
    const send = () =>
      this.request(
        path,
        method,
        input,
        signal,
        idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    if (!response.ok) {
      let code: unknown;
      try {
        code = (await response.json()).code;
      } catch {
        /* HTTP fallback below. */
      }
      if (areaCodes.includes(code as (typeof areaCodes)[number]))
        throw new AreaError(code as (typeof areaCodes)[number]);
      throw new AreaError(
        response.status === 401
          ? "SESSION_EXPIRED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 404
              ? "NOT_FOUND"
              : response.status === 409
                ? "CONFLICT"
                : response.status === 429
                  ? "RATE_LIMITED"
                  : "UNAVAILABLE",
      );
    }
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    return result;
  }
  async organizationWithMetadata(
    path: string,
    method: string,
    input?: unknown,
    signal?: AbortSignal,
  ) {
    const generation = this.generation;
    const idempotencyKey =
      input &&
      typeof input === "object" &&
      "idempotencyKey" in input &&
      typeof input.idempotencyKey === "string"
        ? input.idempotencyKey
        : undefined;
    const send = () =>
      this.request(
        path,
        method,
        input,
        signal,
        idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    if (!response.ok) {
      let code: unknown;
      try {
        code = (await response.json()).code;
      } catch {
        /* HTTP fallback below. */
      }
      if (areaCodes.includes(code as (typeof areaCodes)[number]))
        throw new AreaError(code as (typeof areaCodes)[number]);
      throw new AreaError(
        response.status === 401
          ? "SESSION_EXPIRED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 404
              ? "NOT_FOUND"
              : response.status === 409
                ? "CONFLICT"
                : response.status === 429
                  ? "RATE_LIMITED"
                  : "UNAVAILABLE",
      );
    }
    const result = await this.parseEnvelope(response);
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    return result;
  }
  async organizationRaw(
    path: string,
    method: string,
    input?: unknown,
    signal?: AbortSignal,
  ) {
    let response = await this.request(path, method, input, signal);
    if (response.status === 401) {
      await this.refresh();
      response = await this.request(path, method, input, signal);
    }
    signal?.throwIfAborted();
    if (!response.ok)
      throw new AreaError(
        response.status === 403 ? "FORBIDDEN" : "UNAVAILABLE",
      );
    return (await response.json()) as unknown;
  }
  async userAccess(
    path: string,
    method: string,
    input?: AccessInput | import("../contracts/bulk-access").BulkInput,
    signal?: AbortSignal,
  ) {
    const generation = this.generation;
    const send = () =>
      this.request(
        path,
        method,
        input,
        signal,
        input ? { "Idempotency-Key": input.idempotencyKey } : undefined,
      );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new AccessError("SESSION_EXPIRED");
    if (!response.ok) {
      let code: unknown;
      try {
        code = (await response.json()).code;
      } catch {
        /* HTTP fallback below. */
      }
      if (accessCodes.includes(code as (typeof accessCodes)[number]))
        throw new AccessError(code as (typeof accessCodes)[number]);
      throw new AccessError(
        response.status === 403
          ? "FORBIDDEN"
          : response.status === 404
            ? "NOT_FOUND"
            : response.status === 409
              ? "CONFLICT"
              : response.status === 429
                ? "RATE_LIMITED"
                : "UNAVAILABLE",
      );
    }
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new AccessError("SESSION_EXPIRED");
    return result;
  }
  async portfolio(kind: PortfolioKind, signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request(`${portfolioPath(kind)}/overview`, "GET", undefined, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    if (response.status === 403) throw new OverviewError("FORBIDDEN");
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    return result;
  }
  async hrOverview(signal?: AbortSignal) {
    const generation = this.generation;
    const send = () => this.request("/hr/dashboard", "GET", undefined, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    if (response.status === 403) throw new OverviewError("FORBIDDEN");
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new OverviewError("SESSION_EXPIRED");
    return result;
  }
  async hrStaff(
    path: string,
    method: string,
    input?: unknown,
    signal?: AbortSignal,
  ) {
    const generation = this.generation;
    const send = () => this.request(`/hr${path}`, method, input, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    if (!response.ok)
      throw new AreaError(
        response.status === 401
          ? "SESSION_EXPIRED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 404
              ? "NOT_FOUND"
              : response.status === 429
                ? "RATE_LIMITED"
                : "UNAVAILABLE",
      );
    const result = await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    return result;
  }
  async hrStaffExcelPreview(file: File, signal?: AbortSignal) {
    const form = new FormData();
    form.append("file", file);
    return this.hrStaff("/staff/import/preview", "POST", form, signal);
  }
  async hrStaffExcelConfirm(rows: unknown[], signal?: AbortSignal) {
    return this.hrStaff("/staff/import/confirm", "POST", { rows }, signal);
  }
  async hrStaffExcel(path: string, signal?: AbortSignal) {
    const generation = this.generation;
    const send = () => this.request(path, "GET", undefined, signal);
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    if (!response.ok) throw new AreaError(response.status === 403 ? "FORBIDDEN" : "UNAVAILABLE");
    const blob = await response.blob();
    signal?.throwIfAborted();
    if (generation !== this.generation) throw new AreaError("SESSION_EXPIRED");
    return blob;
  }
  async correction(
    suffix: string,
    method: string,
    body?: unknown,
    signal?: AbortSignal,
    options: {
      key?: string;
      progress?: (percent: number) => void;
      blob?: boolean;
    } = {},
  ) {
    return this.featureRequest(
      "corrections",
      suffix,
      method,
      body,
      signal,
      options,
    );
  }
  async accountRequest(
    suffix: string,
    method: string,
    body?: unknown,
    signal?: AbortSignal,
    options: {
      key?: string;
      progress?: (percent: number) => void;
      blob?: boolean;
    } = {},
  ) {
    return this.featureRequest(
      "account",
      suffix,
      method,
      body,
      signal,
      options,
    );
  }
  async reviewRequest(
    suffix: string,
    method: string,
    body?: unknown,
    signal?: AbortSignal,
    options: {
      key?: string;
      progress?: (percent: number) => void;
      blob?: boolean;
    } = {},
  ) {
    return this.featureRequest("review", suffix, method, body, signal, options);
  }
  private async featureRequest(
    feature: "review" | "account" | "corrections",
    suffix: string,
    method: string,
    body?: unknown,
    signal?: AbortSignal,
    options: {
      key?: string;
      progress?: (percent: number) => void;
      blob?: boolean;
    } = {},
  ) {
    const generation = this.generation;
    const path =
      feature === "review"
        ? `/volunteers/review${suffix}`
        : feature === "account"
          ? `/account/me${suffix}`
          : `/volunteers/applications/me/corrections${suffix}`;
    const send = () =>
      body instanceof FormData
        ? new Promise<Response>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open(method, `${this.baseUrl}${path}`);
            xhr.withCredentials = true;
            xhr.responseType = "blob";
            if (this.accessToken)
              xhr.setRequestHeader(
                "Authorization",
                `Bearer ${this.accessToken}`,
              );
            const abort = () => xhr.abort();
            const cleanup = () => signal?.removeEventListener("abort", abort);
            xhr.upload.onprogress = (event) => {
              if (event.lengthComputable)
                options.progress?.(
                  Math.round((event.loaded / event.total) * 100),
                );
            };
            xhr.onload = () => {
              cleanup();
              if (!xhr.status) reject(new CorrectionError("NETWORK"));
              else
                resolve(
                  new Response(xhr.response as Blob, {
                    status: xhr.status,
                    headers: {
                      "Content-Type":
                        xhr.getResponseHeader("Content-Type") || "",
                    },
                  }),
                );
            };
            xhr.onerror = () => {
              cleanup();
              reject(new CorrectionError("NETWORK"));
            };
            xhr.onabort = () => {
              cleanup();
              reject(new DOMException("Aborted", "AbortError"));
            };
            if (signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }
            signal?.addEventListener("abort", abort, { once: true });
            xhr.send(body);
          })
        : this.request(
            path,
            method,
            body,
            signal,
            options.key ? { "Idempotency-Key": options.key } : undefined,
          );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new CorrectionError("SESSION_EXPIRED");
    if (!response.ok) {
      const dto = (await response.json().catch(() => null)) as {
        code?: (typeof correctionCodes)[number];
        fields?: Record<string, string>;
      } | null;
      if (feature === "review") {
        const code = String(dto?.code ?? "");
        if (
          [
            "EMAIL_IN_USE",
            "DOCUMENT_MISSING",
            "CONFIG_CHANGED",
            "FILE_TYPE",
            "FILE_SIZE",
          ].includes(code)
        )
          throw new RegistrationError(code as RegistrationErrorCode);
        throw new AreaError(
          response.status === 401
            ? "SESSION_EXPIRED"
            : response.status === 403
              ? "FORBIDDEN"
              : response.status === 404
                ? "NOT_FOUND"
                : response.status === 409
                  ? "CONFLICT"
                  : areaCodes.includes(code as (typeof areaCodes)[number])
                    ? (code as (typeof areaCodes)[number])
                    : "UNAVAILABLE",
        );
      }
      if (feature === "account") {
        const code = dto?.code as (typeof accountCodes)[number] | undefined;
        throw new AccountError(
          response.status === 401
            ? "SESSION_EXPIRED"
            : response.status === 403
              ? "FORBIDDEN"
              : code && accountCodes.includes(code)
                ? code
                : response.status === 409
                  ? "CONFLICT"
                  : response.status === 429
                    ? "RATE_LIMITED"
                    : "UNAVAILABLE",
        );
      }
      const fields: Partial<Record<PersonField, string>> = {};
      const messages: Record<string, string> = {
        REQUIRED: "regRequired",
        INVALID_PHONE: "regPhoneInvalid",
        INVALID_NAME: "regNameInvalid",
        INVALID_DATE: "regDateInvalid",
        INVALID_BRANCH: "regBranchInvalid",
      };
      for (const [field, code] of Object.entries(dto?.fields ?? {}))
        if (
          ["fullName", "phone", "birthDate", "gender", "branchId"].includes(
            field,
          ) &&
          messages[code]
        )
          fields[field as PersonField] = messages[code]!;
      throw new CorrectionError(
        response.status === 401
          ? "SESSION_EXPIRED"
          : response.status === 403
            ? "FORBIDDEN"
            : dto?.code && correctionCodes.includes(dto.code)
              ? dto.code
              : response.status === 409
                ? "REVISION_CONFLICT"
                : response.status === 429
                  ? "RATE_LIMITED"
                  : "UNAVAILABLE",
        fields,
      );
    }
    const result = options.blob
      ? await response.blob()
      : await this.parse(response);
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new CorrectionError("SESSION_EXPIRED");
    return result;
  }
  async replaceTemporaryPassword(input: FirstLoginInput, signal?: AbortSignal) {
    const generation = this.generation;
    const send = () =>
      this.request(
        "/auth/change-password",
        "POST",
        {
          currentPassword: input.currentPassword,
          newPassword: input.password,
        },
        signal,
        { "Idempotency-Key": input.idempotencyKey },
      );
    let response = await send();
    if (response.status === 401) {
      await this.refresh();
      response = await send();
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new FirstLoginError("SESSION_EXPIRED");
    const codes: FirstLoginErrorCode[] = [
      "SESSION_EXPIRED",
      "NOT_REQUIRED",
      "WRONG_PASSWORD",
      "SAME_PASSWORD",
      "PASSWORD_REJECTED",
      "CONFIRMATION_MISMATCH",
      "RATE_LIMITED",
    ];
    if (!response.ok) {
      let code: FirstLoginErrorCode | undefined;
      try {
        code = ((await response.json()) as { code?: FirstLoginErrorCode }).code;
      } catch {
        /* HTTP fallback */
      }
      throw new FirstLoginError(
        code && codes.includes(code)
          ? code
          : response.status === 401
            ? "WRONG_PASSWORD"
            : response.status === 429
              ? "RATE_LIMITED"
              : "UNAVAILABLE",
      );
    }
    try {
      await response.json();
    } catch {
      throw new FirstLoginError("UNAVAILABLE");
    }
    signal?.throwIfAborted();
    if (generation !== this.generation)
      throw new FirstLoginError("SESSION_EXPIRED");
    this.clear();
  }
}
