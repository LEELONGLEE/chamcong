/**
 * Security Rules Verification Suite for Dirty Dozen Payloads
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: "create" | "update";
  recordId: string;
  payload: Record<string, unknown>;
  expectedOutcome: "PERMISSION_DENIED";
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: "Shadow/Ghost Field Injection",
    operation: "create",
    recordId: "emp_01",
    payload: {
      employeeCode: "NV001",
      fullName: "Nguyen Van A",
      branch: "Chi nhanh Quan 1",
      position: "Truong ca",
      monthKey: "2026-12",
      baseSalary: 12000000,
      targetAttendanceBonus: 1000000,
      standardWorkDays: 26,
      leaveDays: 1,
      lateDays: 0,
      earlyLeaveDays: 0,
      notes: "",
      workspaceCode: "CONGTY_ABC",
      ownerId: "shared",
      isVerifiedAdmin: true
    },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 2,
    name: "Path Variable Poisoning",
    operation: "create",
    recordId: "invalid$id#with!special@chars",
    payload: {},
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 3,
    name: "Negative Base Salary",
    operation: "create",
    recordId: "emp_03",
    payload: { baseSalary: -5000000 },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 4,
    name: "Excessive Leave Days (> 31)",
    operation: "update",
    recordId: "emp_04",
    payload: { leaveDays: 45 },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 5,
    name: "Invalid Month Format",
    operation: "create",
    recordId: "emp_05",
    payload: { monthKey: "12-2026" },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 6,
    name: "Spoofed Client Timestamp on Create",
    operation: "create",
    recordId: "emp_06",
    payload: { createdAt: "2020-01-01T00:00:00Z" },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 7,
    name: "Mutating Immortal Field createdAt on Update",
    operation: "update",
    recordId: "emp_07",
    payload: { createdAt: "2025-01-01T00:00:00Z" },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 8,
    name: "Cross-Workspace Tampering on Update",
    operation: "update",
    recordId: "emp_08",
    payload: { workspaceCode: "OTHER_WORKSPACE" },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 9,
    name: "Denial of Wallet Oversized Notes (> 500 chars)",
    operation: "create",
    recordId: "emp_09",
    payload: { notes: "A".repeat(600) },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 10,
    name: "Value Type Poisoning on Update",
    operation: "update",
    recordId: "emp_10",
    payload: { lateDays: "three" },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 11,
    name: "Empty Employee Name",
    operation: "create",
    recordId: "emp_11",
    payload: { fullName: "" },
    expectedOutcome: "PERMISSION_DENIED"
  },
  {
    id: 12,
    name: "Identity Spoofing of ownerId",
    operation: "create",
    recordId: "emp_12",
    payload: { ownerId: "spoofed_uid_999" },
    expectedOutcome: "PERMISSION_DENIED"
  }
];
