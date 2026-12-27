import ExcelJS from "exceljs";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/AppError.js";
import { createStaffSchema } from "../auth/auth.validation.js";
import { createStaffAccount } from "../auth/accountManagement.service.js";

import { getHrStaff, getHrVolunteers } from "./hr.service.js";

type StaffRow = {
  email: string;
  phone?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  roleCode: string;
  organizationId: string;
  areaId?: string;
  branchId?: string;
};

export const previewStaffImport = async (buffer: Buffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    buffer as unknown as Parameters<typeof workbook.xlsx.load>[0],
  );

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new AppError("Excel file is empty or has no data rows", 400);
  }

  const headers = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, column) => {
    headers.set(cell.text.trim().toLowerCase(), column);
  });

  const required = [
    "email",
    "firstname",
    "lastname",
    "rolecode",
    "organizationid",
  ];

  const missing = required.filter((header) => !headers.has(header));
  if (missing.length) {
    throw new AppError(`Missing Excel columns: ${missing.join(", ")}`, 400);
  }

  const read = (row: ExcelJS.Row, key: string) => {
    const column = headers.get(key);
    return column ? row.getCell(column).text.trim() : "";
  };

  const validRows: StaffRow[] = [];
  const invalidRows: Array<{ row: number; errors: string[] }> = [];
  const seenEmails = new Set<string>();
  const seenPhones = new Set<string>();

  const dataRows: Array<{ rowNumber: number; data: StaffRow }> = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const data: StaffRow = {
      email: read(row, "email"),
      firstName: read(row, "firstname"),
      lastName: read(row, "lastname"),
      roleCode: read(row, "rolecode"),
      organizationId: read(row, "organizationid"),
      ...(read(row, "phone") && { phone: read(row, "phone") }),
      ...(read(row, "middlename") && {
        middleName: read(row, "middlename"),
      }),
      ...(read(row, "areaid") && { areaId: read(row, "areaid") }),
      ...(read(row, "branchid") && { branchId: read(row, "branchid") }),
    };

    const hasData = Object.values(data).some(
      (value) => typeof value === "string" && value.trim().length > 0,
    );

    if (hasData) {
      dataRows.push({ rowNumber, data });
    }
  });

  if (dataRows.length === 0) {
    throw new AppError("No staff records found in the Excel file", 400);
  }

  if (dataRows.length > 100) {
    throw new AppError("Excel import cannot exceed 100 staff records", 400);
  }

  const emails = dataRows
    .map(({ data }) => data.email.toLowerCase())
    .filter(Boolean);
  const phones = dataRows
    .map(({ data }) => data.phone)
    .filter((v): v is string => Boolean(v));

  const existingUsers = await prisma.user.findMany({
    where: {
      OR: [
        ...(emails.length ? [{ email: { in: emails } }] : []),
        ...(phones.length ? [{ phone: { in: phones } }] : []),
      ],
    },
    select: { email: true, phone: true },
  });

  const existingEmails = new Set(
    existingUsers.map((user) => user.email.toLowerCase()),
  );
  const existingPhones = new Set(
    existingUsers
      .map((user) => user.phone)
      .filter((v): v is string => Boolean(v)),
  );

  for (const { rowNumber, data } of dataRows) {
    const parsed = createStaffSchema.safeParse(data);
    const errors: string[] = [];

    if (!parsed.success) {
      errors.push(...parsed.error.issues.map((issue) => issue.message));
    }

    const email = data.email.toLowerCase();
    if (email && (seenEmails.has(email) || existingEmails.has(email))) {
      errors.push("Duplicate email address");
    }
    if (email) seenEmails.add(email);

    if (data.phone) {
      if (seenPhones.has(data.phone) || existingPhones.has(data.phone)) {
        errors.push("Duplicate phone number");
      }
      seenPhones.add(data.phone);
    }

    if (!parsed.success || errors.length > 0) {
      invalidRows.push({ row: rowNumber, errors });
    } else {
      validRows.push({
        email: parsed.data.email,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        roleCode: parsed.data.roleCode,
        organizationId: parsed.data.organizationId,
        ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.middleName
          ? { middleName: parsed.data.middleName }
          : {}),
        ...(parsed.data.areaId ? { areaId: parsed.data.areaId } : {}),
        ...(parsed.data.branchId ? { branchId: parsed.data.branchId } : {}),
      });
    }
  }

  return {
    totalRows: dataRows.length,
    validCount: validRows.length,
    invalidCount: invalidRows.length,
    validRows,
    invalidRows,
  };
};

export const confirmStaffImport = async (
  actorId: string,
  rows: unknown,
  metadata?: { ipAddress?: string; userAgent?: string },
) => {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 100) {
    throw new AppError("Provide between 1 and 100 valid staff rows", 400);
  }

  const created: unknown[] = [];
  const failed: Array<{ index: number; message: string }> = [];

  for (const [index, row] of rows.entries()) {
    const parsed = createStaffSchema.safeParse(row);

    if (!parsed.success) {
      failed.push({ index: index + 1, message: "Invalid staff data" });
      continue;
    }

    try {
      const result = await createStaffAccount({
        actorId,
        email: parsed.data.email,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        roleCode: parsed.data.roleCode,
        organizationId: parsed.data.organizationId,
        ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.middleName
          ? { middleName: parsed.data.middleName }
          : {}),
        ...(parsed.data.areaId ? { areaId: parsed.data.areaId } : {}),
        ...(parsed.data.branchId ? { branchId: parsed.data.branchId } : {}),
        ...(metadata ? { metadata } : {}),
      });
      created.push({
        staff: {
          id: result.user.id,
          firstName: result.user.firstName,
          middleName: result.user.middleName,
          lastName: result.user.lastName,
          email: result.user.email,
          phone: result.user.phone,
        },
        role: result.role,
        organizationId: result.organizationId,
        areaId: result.areaId,
        branchId: result.branchId,
        initialPassword: result.initialPassword,
      });
    } catch (error) {
      failed.push({
        index: index + 1,
        message:
          error instanceof Error ? error.message : "Account creation failed",
      });
    }
  }

  return {
    createdCount: created.length,
    failedCount: failed.length,
    created,
    failed,
  };
};

export const exportHrRecords = async (
  userId: string,
  type: "staff" | "volunteers",
  selectedIds?: string[],
) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(
    type === "staff" ? "Staff" : "Volunteers",
  );

  if (type === "staff") {
    sheet.columns = [
      { header: "First Name", key: "firstName", width: 20 },
      { header: "Middle Name", key: "middleName", width: 20 },
      { header: "Last Name", key: "lastName", width: 20 },
      { header: "Email", key: "email", width: 30 },
      { header: "Phone", key: "phone", width: 18 },
      { header: "Role", key: "role", width: 24 },
      { header: "Status", key: "status", width: 15 },
      { header: "Created At", key: "createdAt", width: 22 },
    ];

    let page = 1;
    let totalPages = 1;

    do {
      const result = await getHrStaff(userId, page, 100, undefined);
      totalPages = result.pagination.totalPages;

      for (const item of result.items) {
        if (selectedIds !== undefined && !selectedIds.includes(item.id)) {
          continue;
        }

        sheet.addRow({
          firstName: item.firstName,
          middleName: item.middleName ?? "",
          lastName: item.lastName,
          email: item.email,
          phone: item.phone ?? "",
          role: item.roleAssignments
            .map((assignment) => assignment.role.name)
            .join(", "),
          status: item.status,
          createdAt: item.createdAt,
        });
      }

      page++;
    } while (page <= totalPages);
  } else {
    sheet.columns = [
      { header: "Volunteer Number", key: "volunteerNumber", width: 22 },
      { header: "First Name", key: "firstName", width: 20 },
      { header: "Last Name", key: "lastName", width: 20 },
      { header: "Email", key: "email", width: 30 },
      { header: "Phone", key: "phone", width: 18 },
      { header: "Department", key: "department", width: 24 },
      { header: "Application Status", key: "applicationStatus", width: 22 },
      { header: "Registered At", key: "registeredAt", width: 22 },
    ];

    let page = 1;
    let totalPages = 1;

    do {
      const result = await getHrVolunteers(userId, page, 100, undefined);
      totalPages = result.pagination.totalPages;

      for (const item of result.items) {
        if (selectedIds !== undefined && !selectedIds.includes(item.id)) {
          continue;
        }

        sheet.addRow({
          volunteerNumber: item.volunteerNumber,
          firstName: item.person.firstName,
          lastName: item.person.lastName,
          email: item.person.email ?? "",
          phone: item.person.phone ?? "",
          department: item.department.name,
          applicationStatus: item.application?.status ?? "",
          registeredAt: item.registeredAt,
        });
      }

      page++;
    } while (page <= totalPages);
  }

  sheet.getRow(1).font = { bold: true };

  return Buffer.from(await workbook.xlsx.writeBuffer());
};

export const generateStaffImportTemplate = async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Staff Import");

  sheet.columns = [
    { header: "email", key: "email", width: 30 },
    { header: "phone", key: "phone", width: 20 },
    { header: "firstName", key: "firstName", width: 20 },
    { header: "middleName", key: "middleName", width: 20 },
    { header: "lastName", key: "lastName", width: 20 },
    { header: "roleCode", key: "roleCode", width: 25 },
    { header: "organizationId", key: "organizationId", width: 38 },
    { header: "areaId", key: "areaId", width: 38 },
    { header: "branchId", key: "branchId", width: 38 },
  ];

  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const instructions = workbook.addWorksheet("Instructions");
  instructions.addRows([
    ["STAFF IMPORT INSTRUCTIONS"],
    ["Complete one row per staff member in the Staff Import sheet."],
    ["Required: email, firstName, lastName, roleCode, organizationId."],
    ["Optional: phone, middleName, areaId, branchId."],
    ["Use valid UUIDs for organizationId, areaId, and branchId."],
    ["Use role codes such as HR_OFFICER, FINANCE_OFFICER, PROJECT_MANAGER."],
    ["Maximum: 100 staff records per import."],
  ]);

  return Buffer.from(await workbook.xlsx.writeBuffer());
};
