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
      name: "Volunteer payments",
      description:
        "Volunteer application registration-fee payment access and verification",
    },
  ],
  paths: {
    "/api/volunteers/applications": {
      post: {
        tags: ["Volunteers"],
        summary: "Submit a volunteer application",
        description:
          "Automatically accepts applicants who meet the application validation rules and returns a one-time application payment access token. The token is valid for 30 days. Department selection happens when requesting payment.",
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
          "Requires the one-time token returned by application submission in X-Application-Payment-Token. Uses the VOLUNTEER_REGISTRATION_FEE SystemSetting. The integration fails closed until the official Telebirr merchant contract and credentials are configured.",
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

    "/api/finance/allowances": {
      post: {
        tags: ["Finance"],
        summary: "Submit an allowance request",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["amount", "currency", "reason"],
                properties: {
                  amount: { type: "number", exclusiveMinimum: 0 },
                  currency: { type: "string", minLength: 3, maxLength: 3 },
                  reason: { type: "string", minLength: 5, maxLength: 1000 },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Allowance request submitted." },
          "400": { description: "Invalid allowance request." },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or scope." },
        },
      },
    },
    "/api/finance/allowances/finance-queue": {
      get: {
        tags: ["Finance"],
        summary: "Get allowances awaiting Finance review",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Finance allowance queue." },
          "401": { description: "Authentication required." },
          "403": { description: "Finance review permission required." },
        },
      },
    },
    "/api/finance/allowances/dashboard": {
      get: {
        tags: ["Finance"],
        summary: "Get allowance dashboard",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Allowance dashboard data." },
          "401": { description: "Authentication required." },
          "403": { description: "Finance report permission required." },
        },
      },
    },
    "/api/finance/allowances/{id}/forward": {
      post: {
        tags: ["Finance"],
        summary: "Forward allowance to Finance",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Allowance forwarded." },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or scope." },
        },
      },
    },
    "/api/finance/allowances/{id}/supervisor-reject": {
      post: {
        tags: ["Finance"],
        summary: "Reject allowance as supervisor",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["reason"],
                properties: {
                  reason: { type: "string", minLength: 5, maxLength: 1000 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Allowance rejected by supervisor." },
          "400": { description: "A valid rejection reason is required." },
          "401": { description: "Authentication required." },
          "403": { description: "Insufficient permission or scope." },
        },
      },
    },
    "/api/finance/allowances/{id}/finance-approve": {
      post: {
        tags: ["Finance"],
        summary: "Approve allowance as Finance",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Allowance approved by Finance." },
          "401": { description: "Authentication required." },
          "403": { description: "Finance review permission required." },
        },
      },
    },
    "/api/finance/allowances/{id}/finance-reject": {
      post: {
        tags: ["Finance"],
        summary: "Reject allowance as Finance",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["reason"],
                properties: {
                  reason: { type: "string", minLength: 5, maxLength: 1000 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Allowance rejected by Finance." },
          "400": { description: "A valid rejection reason is required." },
          "401": { description: "Authentication required." },
          "403": { description: "Finance rejection permission required." },
        },
      },
    },
    "/api/finance/payments": {
      get: {
        tags: ["Finance"],
        summary: "List registration payments",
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
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: [
                "PENDING",
                "PROCESSING",
                "VERIFIED",
                "FAILED",
                "EXPIRED",
                "UNKNOWN",
              ],
            },
          },
          {
            name: "search",
            in: "query",
            schema: { type: "string", maxLength: 100 },
          },
          {
            name: "from",
            in: "query",
            schema: { type: "string", format: "date-time" },
          },
          {
            name: "to",
            in: "query",
            schema: { type: "string", format: "date-time" },
          },
        ],
        responses: {
          "200": {
            description: "Registration payments and pagination data.",
          },
          "400": { description: "Invalid payment filters." },
          "401": { description: "Authentication required." },
          "403": { description: "Payment view permission required." },
        },
      },
    },
    "/api/finance/payments/dashboard": {
      get: {
        tags: ["Finance"],
        summary: "Get payment dashboard",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Payment dashboard data." },
          "401": { description: "Authentication required." },
          "403": { description: "Finance report permission required." },
        },
      },
    },
    "/api/finance/payments/{id}": {
      get: {
        tags: ["Finance"],
        summary: "Get registration payment details",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Payment details." },
          "400": { description: "Invalid payment ID." },
          "401": { description: "Authentication required." },
          "403": { description: "Payment view permission required." },
          "404": { description: "Payment not found or outside scope." },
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
          "200": {
            description: "HR dashboard retrieved successfully",
          },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied or no assigned area" },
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
            name: "search",
            in: "query",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Staff retrieved successfully" },
          "400": { description: "Invalid pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied" },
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
            name: "search",
            in: "query",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Volunteers retrieved successfully" },
          "400": { description: "Invalid pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied" },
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
            name: "search",
            in: "query",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Applications retrieved successfully" },
          "400": { description: "Invalid pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied" },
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
            name: "search",
            in: "query",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Projects retrieved successfully" },
          "400": { description: "Invalid pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied" },
        },
      },
    },
    "/hr/finance": {
      get: {
        tags: ["HR"],
        summary: "Get HR finance overview",
        description:
          "Returns allowance request totals grouped by currency and status, within the HR user's organizational scope.",
        security: [{ BearerAuth: [] }],
        responses: {
          "200": { description: "Finance overview retrieved successfully" },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied" },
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
            name: "search",
            in: "query",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": { description: "Audit logs retrieved successfully" },
          "400": { description: "Invalid pagination parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "HR access denied" },
        },
      },
    },

    "/api/projects": {
      get: {
        tags: ["Projects"],
        summary: "List projects",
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
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: [
                "DRAFT",
                "SUBMITTED",
                "APPROVED",
                "REJECTED",
                "ACTIVE",
                "COMPLETED",
                "CANCELLED",
              ],
            },
          },
          {
            name: "areaId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "programId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "search",
            in: "query",
            schema: { type: "string", maxLength: 150 },
          },
        ],
        responses: {
          "200": { description: "Projects retrieved successfully" },
          "400": { description: "Invalid query parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
        },
      },
      post: {
        tags: ["Projects"],
        summary: "Create a project with tasks",
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["programId", "areaId", "name", "startDate", "tasks"],
                properties: {
                  programId: { type: "string", format: "uuid" },
                  areaId: { type: "string", format: "uuid" },
                  name: { type: "string", minLength: 2, maxLength: 150 },
                  description: { type: "string", maxLength: 5000 },
                  startDate: { type: "string", format: "date" },
                  endDate: { type: "string", format: "date" },
                  tasks: {
                    type: "array",
                    minItems: 1,
                    maxItems: 100,
                    items: {
                      type: "object",
                      required: ["title"],
                      properties: {
                        title: { type: "string", minLength: 2, maxLength: 150 },
                        description: { type: "string", maxLength: 2000 },
                        dueDate: { type: "string", format: "date" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Project created successfully" },
          "400": { description: "Invalid project data" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
        },
      },
    },
    "/api/projects/{projectId}": {
      get: {
        tags: ["Projects"],
        summary: "Get project by ID",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "projectId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Project retrieved successfully" },
          "400": { description: "Invalid project ID" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Project not found" },
        },
      },
      patch: {
        tags: ["Projects"],
        summary: "Update a project",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "projectId",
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
                type: "object",
                minProperties: 1,
                properties: {
                  name: { type: "string", minLength: 2, maxLength: 150 },
                  description: { type: "string", maxLength: 5000 },
                  startDate: { type: "string", format: "date" },
                  endDate: { type: "string", format: "date" },
                  tasks: {
                    type: "array",
                    minItems: 1,
                    maxItems: 100,
                    items: {
                      type: "object",
                      required: ["title"],
                      properties: {
                        title: { type: "string", minLength: 2, maxLength: 150 },
                        description: { type: "string", maxLength: 2000 },
                        dueDate: { type: "string", format: "date" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Project updated successfully" },
          "400": { description: "Invalid project data" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Project not found" },
        },
      },
    },
    "/api/projects/{projectId}/submit": {
      post: {
        tags: ["Projects"],
        summary: "Submit a project for review",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "projectId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Project submitted successfully" },
          "400": { description: "Invalid project state or ID" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Project not found" },
        },
      },
    },
    "/api/projects/{projectId}/approve": {
      post: {
        tags: ["Projects"],
        summary: "Approve a project",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "projectId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Project approved successfully" },
          "400": { description: "Invalid project state or ID" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Project not found" },
        },
      },
    },
    "/api/projects/{projectId}/reject": {
      post: {
        tags: ["Projects"],
        summary: "Reject a project",
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: "projectId",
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
                type: "object",
                required: ["rejectionReason"],
                properties: {
                  rejectionReason: {
                    type: "string",
                    minLength: 5,
                    maxLength: 1000,
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Project rejected successfully" },
          "400": { description: "Invalid rejection reason or project state" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Project not found" },
        },
      },
    },
    "/api/task-assignments": {
      get: {
        tags: ["Task Assignments"],
        summary: "List task assignments",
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
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: ["PENDING", "IN_PROGRESS", "COMPLETED"],
            },
          },
          {
            name: "taskId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "volunteerAssignmentId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": { description: "Task assignments retrieved successfully" },
          "400": { description: "Invalid query parameters" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
        },
      },
      post: {
        tags: ["Task Assignments"],
        summary: "Assign a project task to a volunteer assignment",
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
          },
        },
        responses: {
          "201": { description: "Task assigned successfully" },
          "400": { description: "Invalid assignment data" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
        },
      },
    },
    "/api/task-assignments/{id}": {
      get: {
        tags: ["Task Assignments"],
        summary: "Get task assignment by ID",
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
          "200": { description: "Task assignment retrieved successfully" },
          "400": { description: "Invalid task assignment ID" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Task assignment not found" },
        },
      },
    },
    "/api/task-assignments/{id}/status": {
      patch: {
        tags: ["Task Assignments"],
        summary: "Update task assignment status",
        description:
          "Allows an authorized user to move a task assignment to IN_PROGRESS or COMPLETED.",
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
                type: "object",
                required: ["status"],
                properties: {
                  status: {
                    type: "string",
                    enum: ["IN_PROGRESS", "COMPLETED"],
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Task status updated successfully" },
          "400": { description: "Invalid status or task assignment ID" },
          "401": { description: "Authentication required" },
          "403": { description: "Insufficient permissions or scope" },
          "404": { description: "Task assignment not found" },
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
      CreateVolunteerApplicationRequest: {
        type: "object",
        required: [
          "firstName",
          "lastName",
          "gender",
          "email",
          "phone",
          "dateOfBirth",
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
          departmentId: { type: "string", format: "uuid" },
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
