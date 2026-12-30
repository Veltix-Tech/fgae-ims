const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "FGAE-IMS Backend API",
    version: "1.0.0",
    description:
      "API documentation for the FGAE-IMS backend. Authentication uses short-lived JWT access tokens and an HttpOnly refresh-token cookie.",
  },
  servers: [
    {
      url: "http://localhost:5000",
      description: "Local development server",
    },
  ],
  tags: [
    {
      name: "Authentication",
      description:
        "Staff authentication, account activation, and password management",
    },
    {
      name: "Volunteers",
      description: "Volunteer applications and account invitations",
    },
    {
      name: "Volunteer deployments",
      description: "Volunteer project deployments and lifecycle management",
    },
    {
      name: "Project tasks",
      description:
        "Project-scoped tasks, Field Supervisor delegation, and volunteer task assignments",
    },
    {
      name: "Task progress",
      description:
        "Volunteer task progress submissions, private evidence, and supervisor reviews",
    },
    {
      name: "Performance evaluations",
      description:
        "Two-stage 1-to-10 volunteer performance evaluations and scoped reporting",
    },
    {
      name: "Volunteer payments",
      description:
        "Volunteer application registration-fee payment access and verification",
    },
    {
      name: "Audit logs",
      description: "Administrative audit history and request metadata",
    },
    {
      name: "HR",
      description: "Area-scoped staff, volunteer, project, and audit reporting",
    },
  ],
  paths: {
    "/api/volunteers/applications": {
      post: {
        tags: ["Volunteers"],
        summary: "Submit a volunteer application",
        description:
          "Applicants select an active Department during application submission. The application returns a one-time payment access token valid for 30 days, and the selected Department is retained when the Volunteer record is created.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateVolunteerApplicationRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description:
              "Application created with a one-time payment access token.",
          },
          "400": {
            description:
              "Invalid application information or applicant is under 18.",
          },
          "409": {
            description:
              "A person with the submitted email or phone already exists.",
          },
          "429": {
            description: "Too many application submissions from this client.",
          },
        },
      },
    },
    "/api/volunteer-applications/{applicationId}/payments": {
      post: {
        tags: ["Volunteer payments"],
        summary: "Generate a registration-fee payment request",
        description:
          "Requires the one-time token returned by application submission in X-Application-Payment-Token. The departmentId must match the active Department selected in the application. Uses the VOLUNTEER_REGISTRATION_FEE SystemSetting. The integration fails closed until the official Telebirr merchant contract and credentials are configured.",
        security: [{ ApplicationPaymentToken: [] }],
        parameters: [
          {
            name: "applicationId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateVolunteerRegistrationPaymentRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description:
              "Payment request created and pending by the configured provider.",
          },
          "400": { description: "Invalid or inactive department." },
          "401": { description: "Application payment token is missing." },
          "404": { description: "Application or token is not found." },
          "409": {
            description:
              "Application is not awaiting payment or has a pending payment.",
          },
          "503": {
            description:
              "Registration fee or Telebirr integration is not configured.",
          },
        },
      },
    },
    "/api/volunteer-applications/{applicationId}/payments/{paymentReference}": {
      get: {
        tags: ["Volunteer payments"],
        summary: "Retrieve registration payment status",
        security: [{ ApplicationPaymentToken: [] }],
        parameters: [
          {
            name: "applicationId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "paymentReference",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            description: "Payment status and non-sensitive payment details.",
          },
          "401": { description: "Application payment token is missing." },
          "404": {
            description: "Application, token, or payment is not found.",
          },
        },
      },
    },
    "/api/volunteer-applications/{applicationId}/payments/{paymentReference}/verify":
      {
        post: {
          tags: ["Volunteer payments"],
          summary: "Verify registration payment with Telebirr",
          description:
            "The server queries the configured provider and checks the payment reference, amount, currency, and provider order references. Client-submitted confirmation is never trusted. A successful provider confirmation marks the application REGISTERED. Reconciliation is unavailable until the official Telebirr merchant contract is implemented and configured.",
          security: [{ ApplicationPaymentToken: [] }],
          parameters: [
            {
              name: "applicationId",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
            {
              name: "paymentReference",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": {
              description: "Provider status retrieved and locally reconciled.",
            },
            "401": { description: "Application payment token is missing." },
            "404": {
              description: "Application, token, or payment is not found.",
            },
            "409": {
              description:
                "Provider confirmation does not match the recorded payment.",
            },
            "503": {
              description:
                "Telebirr verification is unavailable until the official provider contract is configured.",
            },
          },
        },
      },
    "/api/volunteers/applications/{applicationId}/payment-request": {
      post: {
        tags: ["Volunteer payments"],
        summary: "Generate a registration payment request as staff",
        description:
          "Requires VOLUNTEER_CREATE permission and the applicant's one-time payment token. The token must be supplied in addition to the authenticated staff access token.",
        security: [{ BearerAuth: [], ApplicationPaymentToken: [] }],
        parameters: [
          {
            name: "applicationId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateVolunteerRegistrationPaymentRequest",
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Payment request created by the configured provider.",
          },
          "401": {
            description:
              "Authentication or application payment token is missing.",
          },
          "403": { description: "VOLUNTEER_CREATE permission is required." },
          "404": { description: "Application or token is not found." },
          "503": { description: "Telebirr integration is not configured." },
        },
      },
    },
    "/api/payments/{paymentId}": {
      get: {
        tags: ["Volunteer payments"],
        summary: "Retrieve payment status as staff",
        description:
          "Requires VOLUNTEER_READ permission and access to the application's preferred branch. Out-of-scope payments return 404.",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "paymentId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Payment status and non-sensitive payment details.",
          },
          "401": { description: "Authentication is required." },
          "403": { description: "VOLUNTEER_READ permission is required." },
          "404": {
            description:
              "Payment does not exist or is outside the user's scope.",
          },
        },
      },
    },
    "/api/payments/telebirr/callback": {
      post: {
        tags: ["Volunteer payments"],
        summary: "Receive a Telebirr payment callback",
        description:
          "Public provider callback endpoint. Raw request bytes are preserved for signature verification. Callback processing fails closed until FGAE supplies the official callback-signature contract and the provider adapter is implemented.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object", additionalProperties: true },
            },
          },
        },
        responses: {
          "200": { description: "Verified provider callback processed." },
          "400": { description: "Callback body is invalid or unavailable." },
          "401": { description: "Provider callback authentication failed." },
          "503": {
            description: "Telebirr callback verification is not configured.",
          },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Log in",
        description:
          "Authenticates a staff member and sets the refresh-token cookie.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          "200": {
            description:
              "Login successful. Returns an access token and user information.",
          },
          "401": {
            description: "Invalid credentials or account cannot log in.",
          },
          "429": { description: "Too many login attempts." },
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Authentication"],
        summary: "Refresh access token",
        description:
          "Uses the HttpOnly refresh-token cookie to rotate the session and issue a new access token.",
        security: [{ RefreshCookie: [] }],
        responses: {
          "200": {
            description: "Access token refreshed and refresh cookie rotated.",
          },
          "401": {
            description:
              "Refresh token is missing, invalid, expired, or revoked.",
          },
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Authentication"],
        summary: "Log out",
        description:
          "Logs out the current refresh-token session and clears the refresh cookie.",
        security: [{ RefreshCookie: [] }],
        responses: {
          "200": { description: "Logout completed." },
          "401": { description: "Refresh token is invalid." },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Authentication"],
        summary: "Get current user",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": {
            description: "Returns the authenticated user's information.",
          },
          "401": {
            description: "Authentication required or access token invalid.",
          },
        },
      },
    },
    "/auth/logout-all": {
      post: {
        tags: ["Authentication"],
        summary: "Log out from all devices",
        description:
          "Revokes all active sessions belonging to the authenticated user.",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "All active sessions revoked." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/auth/activate": {
      post: {
        tags: ["Authentication"],
        summary: "Activate staff account",
        description:
          "Uses an invitation token to activate an account and set its password.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ActivateRequest" },
            },
          },
        },
        responses: {
          "200": { description: "Account activated successfully." },
          "400": {
            description: "Invalid, expired, or already-used activation token.",
          },
        },
      },
    },
    "/auth/resend-activation": {
      post: {
        tags: ["Authentication"],
        summary: "Resend activation invitation",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/EmailRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Generic response to prevent account enumeration.",
          },
          "429": { description: "Too many requests." },
        },
      },
    },
    "/volunteers/{id}/account-invitation/resend": {
      post: {
        tags: ["Volunteers"],
        summary: "Send or resend a volunteer account invitation",
        description:
          "Creates or reissues an activation invitation only for a registered volunteer with verified payment. Requires the volunteer:create permission.",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Invitation email sent successfully." },
          "400": {
            description: "Volunteer is not eligible for an invitation.",
          },
          "401": { description: "Authentication required." },
          "403": { description: "Volunteer creation permission required." },
          "503": { description: "Invitation could not be completed." },
        },
      },
    },
    "/auth/forgot-password": {
      post: {
        tags: ["Authentication"],
        summary: "Request password reset",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/EmailRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Generic response whether or not the account exists.",
          },
          "429": { description: "Too many requests." },
        },
      },
    },
    "/auth/reset-password": {
      post: {
        tags: ["Authentication"],
        summary: "Reset password",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ResetPasswordRequest" },
            },
          },
        },
        responses: {
          "200": { description: "Password reset successfully." },
          "400": {
            description: "Invalid, expired, or already-used reset token.",
          },
        },
      },
    },
    "/auth/change-password": {
      post: {
        tags: ["Authentication"],
        summary: "Change password",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ChangePasswordRequest" },
            },
          },
        },
        responses: {
          "200": { description: "Password changed successfully." },
          "401": {
            description:
              "Authentication failed or current password is incorrect.",
          },
        },
      },
    },
    "/auth/staff": {
      post: {
        tags: ["Authentication"],
        summary: "Create staff account",
        description:
          "Creates a staff account and sends an activation invitation. Requires USER_CREATE permission.",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateStaffRequest" },
            },
          },
        },
        responses: {
          "201": {
            description: "Staff account created and invitation processed.",
          },
          "401": { description: "Authentication required." },
          "403": {
            description: "Insufficient permissions or organizational scope.",
          },
        },
      },
    },
    "/api/volunteer-assignments": {
      get: {
        tags: ["Volunteer deployments"],
        summary: "List volunteer deployments",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          },
          ...[
            "volunteerId",
            "projectId",
            "branchId",
            "healthFacilityId",
            "supervisorId",
          ].map((name) => ({
            name,
            in: "query",
            schema: { type: "string", format: "uuid" },
          })),
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: ["ACTIVE", "COMPLETED", "TERMINATED"],
            },
          },
          ...["startDate", "endDate"].map((name) => ({
            name,
            in: "query",
            schema: { type: "string", format: "date" },
          })),
        ],
        responses: {
          "200": { description: "Deployments and pagination metadata." },
          "400": { description: "Invalid filters." },
          "401": { description: "Authentication required." },
          "403": { description: "Volunteer read permission required." },
        },
      },
      post: {
        tags: ["Volunteer deployments"],
        summary: "Create a volunteer deployment",
        description:
          "Requires TASK_ASSIGN or VOLUNTEER_UPDATE permission and access to the selected branch.",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateVolunteerAssignmentRequest",
              },
            },
          },
        },
        responses: {
          "201": { description: "Deployment created." },
          "400": {
            description:
              "Invalid volunteer, project, branch, facility, supervisor, or date.",
          },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or branch scope." },
          "409": { description: "Project, branch, or facility is inactive." },
        },
      },
    },
    "/api/volunteer-assignments/{id}": {
      get: {
        tags: ["Volunteer deployments"],
        summary: "Get a volunteer deployment",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Deployment details." },
          "400": { description: "Invalid deployment ID." },
          "401": { description: "Authentication required." },
          "403": { description: "Volunteer read permission required." },
          "404": { description: "Deployment not found or outside scope." },
        },
      },
      patch: {
        tags: ["Volunteer deployments"],
        summary: "Update an active volunteer deployment",
        description:
          "Requires TASK_ASSIGN or VOLUNTEER_UPDATE permission and access to the deployment branch.",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/UpdateVolunteerAssignmentRequest",
              },
            },
          },
        },
        responses: {
          "200": { description: "Deployment updated." },
          "400": { description: "Invalid update or date range." },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or branch scope." },
          "404": { description: "Deployment not found or outside scope." },
          "409": { description: "Deployment is no longer active." },
        },
      },
    },
    "/api/volunteer-assignments/{id}/complete": {
      patch: {
        tags: ["Volunteer deployments"],
        summary: "Complete an active deployment",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Deployment completed with its actual end date.",
          },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or branch scope." },
          "404": { description: "Deployment not found or outside scope." },
          "409": { description: "Deployment is not active or cannot end yet." },
        },
      },
    },
    "/api/volunteer-assignments/{id}/terminate": {
      patch: {
        tags: ["Volunteer deployments"],
        summary: "Terminate an active deployment",
        description:
          "No termination reason is accepted because the database schema has no field to persist one.",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Deployment terminated with its actual end date.",
          },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or branch scope." },
          "404": { description: "Deployment not found or outside scope." },
          "409": { description: "Deployment is not active or cannot end yet." },
        },
      },
    },
    "/api/projects/{projectId}/volunteer-assignments": {
      get: {
        tags: ["Volunteer deployments"],
        summary: "List deployments for a project",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "projectId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          },
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: ["ACTIVE", "COMPLETED", "TERMINATED"],
            },
          },
        ],
        responses: {
          "200": {
            description: "Project deployments and pagination metadata.",
          },
          "400": { description: "Invalid project ID or filters." },
          "401": { description: "Authentication required." },
          "403": { description: "Volunteer read permission required." },
          "404": { description: "Project not found or outside scope." },
        },
      },
    },
    "/api/supervisors/{supervisorId}/volunteer-assignments": {
      get: {
        tags: ["Volunteer deployments"],
        summary: "List deployments for a supervisor",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "supervisorId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
          },
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: ["ACTIVE", "COMPLETED", "TERMINATED"],
            },
          },
        ],
        responses: {
          "200": {
            description: "Supervisor deployments and pagination metadata.",
          },
          "400": { description: "Invalid supervisor ID or filters." },
          "401": { description: "Authentication required." },
          "403": { description: "Volunteer read permission required." },
          "404": { description: "Eligible supervisor not found." },
        },
      },
    },
    "/api/audit-log": {
      get: {
        tags: ["Audit logs"],
        summary: "List audit logs",
        description:
          "Requires AUDIT_LOG_READ. SUPER_ADMIN sees system-wide logs; area and branch managers are restricted to their assigned organizational scope.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "actorId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "action", in: "query", schema: { type: "string" } },
          { name: "entity", in: "query", schema: { type: "string" } },
          { name: "entityId", in: "query", schema: { type: "string" } },
          { name: "startDate", in: "query", schema: { type: "string", format: "date-time" } },
          { name: "endDate", in: "query", schema: { type: "string", format: "date-time" } },
          { name: "requestId", in: "query", schema: { type: "string" } },
          { name: "httpMethod", in: "query", schema: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE"] } },
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } },
        ],
        responses: {
          "200": { description: "Paginated audit logs." },
          "400": { description: "Invalid filters or date range." },
          "401": { description: "Authentication required." },
          "403": { description: "AUDIT_LOG_READ permission or scope unavailable." },
        },
      },
    },
    "/api/audit-log/{id}": {
      get: {
        tags: ["Audit logs"],
        summary: "Get an audit log",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Complete audit record." },
          "400": { description: "Invalid audit log ID." },
          "401": { description: "Authentication required." },
          "403": { description: "AUDIT_LOG_READ permission or scope unavailable." },
          "404": { description: "Audit log not found or outside scope." },
        },
      },
    },
    "/api/v1/projects": {
      get: {
        tags: ["Project tasks"],
        summary: "List projects in the caller's organizational scope",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Scoped projects and pagination metadata." },
          "401": { description: "Authentication required." },
          "403": { description: "PROJECT_READ permission unavailable." },
        },
      },
      post: {
        tags: ["Project tasks"],
        summary: "Create a project with Department-linked tasks",
        description:
          "Every task requires an existing Department. Project scope is validated against the caller's organizational assignments.",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object" } } },
        },
        responses: {
          "201": { description: "Project created." },
          "400": { description: "Invalid project, task, or Department." },
          "401": { description: "Authentication required." },
          "403": { description: "PROJECT_CREATE permission or scope unavailable." },
        },
      },
    },
    "/api/v1/projects/{projectId}": {
      get: {
        tags: ["Project tasks"],
        summary: "Get a project",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Project details." },
          "403": { description: "PROJECT_READ permission or scope unavailable." },
          "404": { description: "Project not found." },
        },
      },
      patch: {
        tags: ["Project tasks"],
        summary: "Update a project",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object" } } },
        },
        responses: {
          "200": { description: "Project updated." },
          "400": { description: "Invalid project changes." },
          "403": { description: "PROJECT_UPDATE permission or scope unavailable." },
          "404": { description: "Project not found." },
        },
      },
    },
    "/api/v1/projects/{projectId}/tasks": {
      get: {
        tags: ["Project tasks"],
        summary: "List project tasks",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Project tasks with Department and assignment summaries." },
          "403": { description: "TASK_READ permission or scope unavailable." },
        },
      },
      post: {
        tags: ["Project tasks"],
        summary: "Create a project task",
        description: "departmentId is mandatory and must reference an existing Department.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["title", "departmentId"],
                properties: {
                  title: { type: "string" },
                  departmentId: { type: "string", format: "uuid" },
                  description: { type: "string" },
                  priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "URGENT"] },
                },
              },
            },
            "/api/v1/projects/{projectId}/tasks/{taskId}": {
              patch: {
                tags: ["Project tasks"],
                summary: "Update a project task",
                description:
                  "A task Department, when changed, must reference an active Department. Volunteer assignment eligibility always uses the Department currently stored on the task.",
                security: [{ BearerAuth: [] }],
                parameters: [
                  { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
                  { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
                ],
                requestBody: {
                  required: true,
                  content: { "application/json": { schema: { type: "object" } } },
                },
                responses: {
                  "200": { description: "Task updated." },
                  "400": { description: "Invalid task or Department." },
                  "403": { description: "TASK_UPDATE permission or scope unavailable." },
                  "404": { description: "Project task not found." },
                },
              },
            },
            "/api/v1/projects/{projectId}/submit": {
              post: {
                tags: ["Project tasks"],
                summary: "Submit a project for approval",
                security: [{ BearerAuth: [] }],
                parameters: [
                  { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
                ],
                responses: {
                  "200": { description: "Project submitted for review." },
                  "403": { description: "PROJECT_SUBMIT permission or scope unavailable." },
                  "409": { description: "Project is not in a submittable state." },
                },
              },
            },
            "/api/v1/projects/{projectId}/review": {
              post: {
                tags: ["Project tasks"],
                summary: "Approve or reject a project",
                security: [{ BearerAuth: [] }],
                parameters: [
                  { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
                ],
                requestBody: {
                  required: true,
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        required: ["decision"],
                        properties: {
                          decision: { type: "string", enum: ["APPROVE", "REJECT"] },
                          rejectionReason: { type: "string" },
                        },
                      },
                    },
                  },
                },
                responses: {
                  "200": { description: "Project review recorded." },
                  "400": { description: "Invalid decision or missing rejection reason." },
                  "403": { description: "PROJECT_APPROVE permission or scope unavailable." },
                  "409": { description: "Project is not awaiting review." },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Task created." },
          "400": { description: "Invalid task or Department." },
          "403": { description: "TASK_CREATE permission or scope unavailable." },
        },
      },
    },
    "/api/v1/tasks/supervised": {
      get: {
        tags: ["Project tasks"],
        summary: "List tasks currently delegated to the Field Supervisor",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Active task-supervisor assignments in the caller's scope." },
          "403": { description: "TASK_READ permission unavailable." },
        },
      },
    },
    "/api/v1/tasks/{taskId}/supervisor-assignments": {
      get: {
        tags: ["Project tasks"],
        summary: "List task supervisor assignment history",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Supervisor assignment history." },
          "403": { description: "TASK_READ permission or scope unavailable." },
          "404": { description: "Task not found." },
        },
      },
      post: {
        tags: ["Project tasks"],
        summary: "Assign a task to a Field Supervisor",
        description: "Only an authorized manager can delegate a task within their organizational scope.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["supervisorId"],
                properties: { supervisorId: { type: "string", format: "uuid" }, notes: { type: "string" } },
              },
            },
          },
        },
        responses: {
          "201": { description: "Supervisor assigned; prior assignment is retained in history." },
          "400": { description: "Invalid supervisor assignment." },
          "403": { description: "TASK_SUPERVISOR_ASSIGN permission or scope unavailable." },
          "404": { description: "Task or eligible Field Supervisor not found." },
        },
      },
    },
    "/api/v1/tasks/{taskId}/eligible-volunteers": {
      get: {
        tags: ["Project tasks"],
        summary: "List volunteers eligible for a task",
        description:
          "Eligibility uses the task's stored Department, project deployment, branch/area scope, active volunteer status, and supervisor authorization. Department is not accepted from the client.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Eligible volunteers and deployment details." },
          "403": { description: "TASK_ASSIGN permission or scope unavailable." },
          "404": { description: "Task not found or not delegated to caller." },
        },
      },
    },
    "/api/v1/task-assignments": {
      get: {
        tags: ["Project tasks"],
        summary: "List task assignments",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Task assignments visible to the caller." },
          "403": { description: "TASK_READ permission or scope unavailable." },
        },
      },
      post: {
        tags: ["Project tasks"],
        summary: "Assign a deployed volunteer to a task",
        description:
          "The task Department must match the volunteer's registered Department. Active project deployment and current task-supervisor authorization are also required.",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["taskId", "volunteerAssignmentId"],
                properties: {
                  taskId: { type: "string", format: "uuid" },
                  volunteerAssignmentId: { type: "string", format: "uuid" },
                },
              },
            },
            "/api/v1/task-assignments/{id}": {
              get: {
                tags: ["Project tasks"],
                summary: "Get a task assignment",
                security: [{ BearerAuth: [] }],
                parameters: [
                  { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
                ],
                responses: {
                  "200": { description: "Task assignment details." },
                  "403": { description: "TASK_READ permission or scope unavailable." },
                  "404": { description: "Task assignment not found." },
                },
              },
            },
            "/api/v1/task-assignments/{id}/status": {
              patch: {
                tags: ["Project tasks"],
                summary: "Update volunteer task status",
                description:
                  "A task can be marked complete only after a 100% progress submission is approved by its Field Supervisor.",
                security: [{ BearerAuth: [] }],
                parameters: [
                  { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
                ],
                requestBody: {
                  required: true,
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        required: ["status"],
                        properties: { status: { type: "string", enum: ["IN_PROGRESS", "COMPLETED"] } },
                      },
                    },
                  },
                },
                responses: {
                  "200": { description: "Task status updated." },
                  "403": { description: "Only the assigned volunteer can update task status." },
                  "409": { description: "Task transition is invalid or progress approval is missing." },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Volunteer assigned to the task." },
          "400": { description: "Department, deployment, or assignment validation failed." },
          "403": { description: "TASK_ASSIGN permission or scope unavailable." },
        },
      },
    },
    "/api/v1/task-assignments/{taskAssignmentId}/progress": {
      get: {
        tags: ["Task progress"],
        summary: "List progress submissions for a task assignment",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "taskAssignmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Progress submission and review history." },
          "403": { description: "TASK_READ permission or scope unavailable." },
          "404": { description: "Task assignment not found." },
        },
      },
      post: {
        tags: ["Task progress"],
        summary: "Submit volunteer task progress",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "taskAssignmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/TaskProgressSubmission" } } },
        },
        responses: {
          "201": { description: "Progress submission created." },
          "400": { description: "Invalid progress or submission state." },
          "403": { description: "Only the assigned volunteer can submit progress." },
        },
      },
    },
    "/api/v1/task-progress/my": {
      get: {
        tags: ["Task progress"],
        summary: "List the caller's progress submissions",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Volunteer-owned task progress history." },
          "403": { description: "TASK_PROGRESS_SUBMIT permission unavailable." },
        },
      },
    },
    "/api/v1/task-progress/{submissionId}/review": {
      post: {
        tags: ["Task progress"],
        summary: "Approve or request revisions to a progress submission",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "submissionId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["decision"],
                properties: {
                  decision: { type: "string", enum: ["APPROVED", "REVISION_REQUESTED"] },
                  notes: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Review recorded in submission history." },
          "400": { description: "Invalid review or a revision reason is required." },
          "403": { description: "Only the authorized task Field Supervisor can review." },
        },
      },
    },
    "/api/v1/task-progress/{submissionId}/evidence": {
      post: {
        tags: ["Task progress"],
        summary: "Upload private evidence for a progress submission",
        description: "Raw PDF, JPEG, or PNG body; maximum 10 MB. Evidence is not publicly served.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "submissionId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/pdf": { schema: { type: "string", format: "binary" } },
            "image/jpeg": { schema: { type: "string", format: "binary" } },
            "image/png": { schema: { type: "string", format: "binary" } },
          },
        },
        responses: {
          "201": { description: "Evidence stored with private metadata." },
          "400": { description: "Unsupported content type or invalid file signature." },
          "413": { description: "Evidence exceeds the 10 MB limit." },
          "403": { description: "Only the assigned volunteer can upload evidence." },
        },
      },
    },
    "/api/v1/task-progress/evidence/{evidenceId}": {
      get: {
        tags: ["Task progress"],
        summary: "Download authorized task evidence",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "evidenceId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Evidence file bytes." },
          "403": { description: "Evidence is outside the caller's authorized scope." },
          "404": { description: "Evidence not found." },
        },
      },
    },
    "/api/v1/task-assignments/{taskAssignmentId}/evaluations": {
      post: {
        tags: ["Performance evaluations"],
        summary: "Submit a volunteer performance evaluation",
        description:
          "Field Supervisors submit 1-to-10 ratings and written feedback. The evaluation remains private to the volunteer until management confirms it.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "taskAssignmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/PerformanceEvaluationSubmission" } },
          },
        },
        responses: {
          "201": { description: "Evaluation version submitted." },
          "400": { description: "Invalid rating or evaluation state." },
          "403": { description: "Only the authorized task Field Supervisor can evaluate." },
        },
      },
    },
    "/api/v1/performance-evaluations/my": {
      get: {
        tags: ["Performance evaluations"],
        summary: "List the caller's confirmed evaluations",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Volunteer-owned, management-confirmed evaluations." },
          "403": { description: "TASK_EVALUATION_OWN_READ permission unavailable." },
        },
      },
    },
    "/api/v1/performance-evaluations": {
      get: {
        tags: ["Performance evaluations"],
        summary: "List scoped performance evaluations",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "volunteerId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "projectId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "departmentId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "supervisorId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["PENDING_CONFIRMATION", "CONFIRMED", "RETURNED_FOR_REVISION"] } },
          { name: "minRating", in: "query", schema: { type: "integer", minimum: 1, maximum: 10 } },
          { name: "maxRating", in: "query", schema: { type: "integer", minimum: 1, maximum: 10 } },
          { name: "startDate", in: "query", schema: { type: "string", format: "date" } },
          { name: "endDate", in: "query", schema: { type: "string", format: "date" } },
        ],
        responses: {
          "200": { description: "Evaluations in the caller's authorized organizational scope." },
          "403": { description: "TASK_EVALUATION_READ permission unavailable." },
        },
      },
      "/api/v1/performance-evaluations/{evaluationId}": {
        get: {
          tags: ["Performance evaluations"],
          summary: "Get an authorized performance evaluation",
          description:
            "Volunteers can see only their own confirmed evaluation; management and the evaluating Field Supervisor are limited by role and scope.",
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: "evaluationId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: {
            "200": { description: "Evaluation and version history visible to the caller." },
            "403": { description: "Evaluation read permission unavailable." },
            "404": { description: "Evaluation not found or not visible to the caller." },
          },
        },
      },
    },
    "/api/v1/performance-evaluations/{evaluationId}/review": {
      post: {
        tags: ["Performance evaluations"],
        summary: "Confirm or return an evaluation",
        description: "The evaluator cannot confirm their own evaluation.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "evaluationId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["decision"],
                properties: {
                  decision: { type: "string", enum: ["CONFIRMED", "RETURNED_FOR_REVISION"] },
                  notes: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Management review recorded." },
          "400": { description: "Invalid decision or required return reason missing." },
          "403": { description: "Management confirmation permission or scope unavailable." },
        },
      },
    },
    "/api/v1/performance-reports/volunteers/{volunteerId}": {
      get: {
        tags: ["Performance evaluations"],
        summary: "Get scoped volunteer performance summary",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "volunteerId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Summary of confirmed evaluations in the caller's organizational scope." },
          "403": { description: "TASK_PERFORMANCE_REPORT permission or scope unavailable." },
          "404": { description: "Volunteer not found or outside scope." },
        },
      },
    },
    "/hr/dashboard": {
      get: {
        tags: ["HR"],
        summary: "Get HR dashboard",
        description:
          "Returns area-scoped counts for staff, volunteers, applications, projects, and allowance requests.",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "HR dashboard retrieved successfully." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied or no assigned area." },
        },
      },
    },
    "/hr/staff": {
      get: {
        tags: ["HR"],
        summary: "List staff",
        description:
          "Returns paginated staff records within the HR user's organizational scope.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Staff retrieved successfully." },
          "400": { description: "Invalid pagination parameters." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied." },
        },
      },
    },
    "/hr/volunteers": {
      get: {
        tags: ["HR"],
        summary: "List volunteers",
        description:
          "Returns paginated volunteer records within the HR user's organizational scope.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Volunteers retrieved successfully." },
          "400": { description: "Invalid pagination parameters." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied." },
        },
      },
    },
    "/hr/applications": {
      get: {
        tags: ["HR"],
        summary: "List volunteer applications",
        description:
          "Returns paginated volunteer applications within the HR user's organizational scope.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Applications retrieved successfully." },
          "400": { description: "Invalid pagination parameters." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied." },
        },
      },
    },
    "/hr/projects": {
      get: {
        tags: ["HR"],
        summary: "List projects",
        description:
          "Returns paginated projects within the HR user's organizational scope.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Projects retrieved successfully." },
          "400": { description: "Invalid pagination parameters." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied." },
        },
      },
    },
    "/hr/finance": {
      get: {
        tags: ["HR"],
        summary: "Get HR finance overview",
        description:
          "Returns allowance request totals grouped by currency and status within the HR user's organizational scope.",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Finance overview retrieved successfully." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied." },
        },
      },
    },
    "/hr/audit-logs": {
      get: {
        tags: ["HR"],
        summary: "List audit logs",
        description:
          "Returns paginated audit logs within the HR user's organizational scope. Super Admin can view all logs.",
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": { description: "Audit logs retrieved successfully." },
          "400": { description: "Invalid pagination parameters." },
          "401": { description: "Authentication required." },
          "403": { description: "HR access denied." },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Use the access token returned by login or refresh.",
      },
      RefreshCookie: {
        type: "apiKey",
        in: "cookie",
        name: "refreshToken",
        description: "HttpOnly refresh-token cookie set by the login endpoint.",
      },
      ApplicationPaymentToken: {
        type: "apiKey",
        in: "header",
        name: "X-Application-Payment-Token",
        description:
          "One-time opaque application payment token returned only at application submission.",
      },
    },
    schemas: {
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: {
            type: "string",
            format: "email",
            example: "staff@example.com",
          },
          password: { type: "string", example: "YourPassword123!" },
        },
      },
      ActivateRequest: {
        type: "object",
        required: ["activationToken", "password"],
        properties: {
          activationToken: { type: "string" },
          password: { type: "string", minLength: 12 },
        },
      },
      EmailRequest: {
        type: "object",
        required: ["email"],
        properties: {
          email: {
            type: "string",
            format: "email",
            example: "staff@example.com",
          },
        },
      },
      ResetPasswordRequest: {
        type: "object",
        required: ["token", "newPassword"],
        properties: {
          token: { type: "string" },
          newPassword: { type: "string", minLength: 12 },
        },
      },
      ChangePasswordRequest: {
        type: "object",
        required: ["currentPassword", "newPassword"],
        properties: {
          currentPassword: { type: "string" },
          newPassword: { type: "string", minLength: 12 },
        },
      },
      CreateStaffRequest: {
        type: "object",
        required: [
          "email",
          "firstName",
          "lastName",
          "roleCode",
          "organizationId",
        ],
        properties: {
          email: { type: "string", format: "email" },
          phone: { type: "string" },
          firstName: { type: "string" },
          middleName: { type: "string" },
          lastName: { type: "string" },
          roleCode: {
            type: "string",
            enum: [
              "SUPER_ADMIN",
              "AREA_MANAGER",
              "PROJECT_MANAGER",
              "BRANCH_MANAGER",
              "VOLUNTEER_MANAGER",
              "FIELD_SUPERVISOR",
              "HR_OFFICER",
              "FINANCE_OFFICER",
              "VOLUNTEER",
            ],
          },
          organizationId: { type: "string", format: "uuid" },
          areaId: { type: "string", format: "uuid" },
        },
      },
      TaskProgressSubmission: {
        type: "object",
        required: ["progressPercent", "description"],
        additionalProperties: false,
        properties: {
          progressPercent: { type: "integer", minimum: 0, maximum: 100 },
          description: { type: "string", minLength: 3, maxLength: 5000 },
          workCompleted: { type: "string", maxLength: 5000 },
          challenges: { type: "string", maxLength: 5000 },
        },
      },
      PerformanceEvaluationSubmission: {
        type: "object",
        required: ["overallRating", "feedback"],
        additionalProperties: false,
        properties: {
          overallRating: { type: "integer", minimum: 1, maximum: 10 },
          feedback: { type: "string", minLength: 10, maxLength: 5000 },
          strengths: { type: "string", maxLength: 3000 },
          areasForImprovement: { type: "string", maxLength: 3000 },
        },
      },
      CreateVolunteerApplicationRequest: {
        type: "object",
        required: [
          "firstName",
          "lastName",
          "gender",
          "email",
          "phone",
          "dateOfBirth",
          "departmentId",
          "preferredBranchId",
        ],
        additionalProperties: false,
        properties: {
          firstName: { type: "string", minLength: 2, maxLength: 100 },
          lastName: { type: "string", minLength: 2, maxLength: 100 },
          grandFatherName: { type: "string", maxLength: 50 },
          gender: { type: "string", enum: ["MALE", "FEMALE"] },
          email: { type: "string", format: "email", maxLength: 254 },
          phone: { type: "string" },
          dateOfBirth: {
            type: "string",
            example: "1998/05/15",
            description: "Ethiopian date in YYYY/MM/DD format.",
          },
          departmentId: {
            type: "string",
            format: "uuid",
            description: "An active Department selected by the applicant.",
          },
          preferredBranchId: { type: "string", format: "uuid" },
          availability: { type: "object" },
          skillIds: {
            type: "array",
            items: { type: "string", format: "uuid" },
          },
          interestIds: {
            type: "array",
            items: { type: "string", format: "uuid" },
          },
        },
      },
      CreateVolunteerRegistrationPaymentRequest: {
        type: "object",
        required: ["departmentId"],
        additionalProperties: false,
        properties: {
          departmentId: {
            type: "string",
            format: "uuid",
            description: "Must match the Department selected in the application.",
          },
        },
      },
      CreateVolunteerAssignmentRequest: {
        type: "object",
        required: [
          "volunteerId",
          "projectId",
          "branchId",
          "supervisorId",
          "startDate",
        ],
        additionalProperties: false,
        properties: {
          volunteerId: { type: "string", format: "uuid" },
          projectId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          healthFacilityId: { type: "string", format: "uuid" },
          supervisorId: { type: "string", format: "uuid" },
          startDate: { type: "string", format: "date" },
          endDate: { type: "string", format: "date" },
        },
      },
      UpdateVolunteerAssignmentRequest: {
        type: "object",
        minProperties: 1,
        additionalProperties: false,
        properties: {
          supervisorId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          healthFacilityId: { type: "string", format: "uuid", nullable: true },
          startDate: { type: "string", format: "date" },
          endDate: { type: "string", format: "date", nullable: true },
        },
      },
    },
  },
};

export default openApiSpec;
