# Security Specification — Hệ Thống Chấm Công & Tính Lương Chuyên Cần

## 1. Data Invariants
1. **Strict Schema Enforcement**: Every document in `/employee_records/{recordId}` must contain strictly the 16 required keys (`employeeCode`, `fullName`, `branch`, `position`, `monthKey`, `baseSalary`, `targetAttendanceBonus`, `standardWorkDays`, `leaveDays`, `lateDays`, `earlyLeaveDays`, `notes`, `workspaceCode`, `ownerId`, `createdAt`, `updatedAt`). Shadow/ghost fields are strictly rejected.
2. **Path Variable Hardening**: `{recordId}` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. **Numeric & Volumetric Boundaries**:
   - `employeeCode`: `1..32` chars, matches `^[a-zA-Z0-9_\-]+$`
   - `fullName`: `1..120` chars
   - `branch`: `1..100` chars
   - `position`: `1..100` chars
   - `monthKey`: `7` chars, matches `^[0-9]{4}-[0-9]{2}$`
   - `baseSalary`: `>= 0` and `<= 1000000000`
   - `targetAttendanceBonus`: `>= 0` and `<= 500000000`
   - `standardWorkDays`: `>= 1` and `<= 31`
   - `leaveDays`: `>= 0` and `<= 31`
   - `lateDays`: `>= 0` and `<= 31`
   - `earlyLeaveDays`: `>= 0` and `<= 31`
   - `notes`: `0..500` chars
   - `workspaceCode`: `1..64` chars, matches `^[a-zA-Z0-9_\-]+$`
4. **Immutability & Temporal Integrity**:
   - `createdAt` must equal `request.time` on `create` and remain immutable on `update`.
   - `updatedAt` must equal `request.time` on `create` and `update`.
   - `workspaceCode` and `ownerId` are immutable on `update`.
5. **Query Enforcer**: `allow list` requires `resource.data.workspaceCode is string && resource.data.workspaceCode.size() >= 1 && resource.data.workspaceCode.size() <= 64`.

## 2. The "Dirty Dozen" Payloads

1. **Ghost/Shadow Field Injection**: Valid payload + `"isAdmin": true` -> Rejected by `hasOnly()`.
2. **Oversized ID Poisoning**: `{recordId}` with 250 characters or special chars `$%^` -> Rejected by `isValidId(recordId)`.
3. **Negative Base Salary**: `"baseSalary": -5000000` -> Rejected by `baseSalary >= 0`.
4. **Impossible Leave Days**: `"leaveDays": 45` -> Rejected by `leaveDays <= 31`.
5. **Invalid Month Format**: `"monthKey": "2026/13"` -> Rejected by regex `^[0-9]{4}-[0-9]{2}$`.
6. **Spoofed Client Timestamp on Create**: `"createdAt": Timestamp.fromMillis(1000)` -> Rejected by `incoming().createdAt == request.time`.
7. **Mutating Immortal Field `createdAt` on Update**: Changing `createdAt` during update -> Rejected by `incoming().createdAt == existing().createdAt`.
8. **Mutating `workspaceCode` on Update**: Moving record across workspaces -> Rejected by `incoming().workspaceCode == existing().workspaceCode`.
9. **Oversized Notes String (Denial of Wallet)**: `"notes"` with 2000 characters -> Rejected by `notes.size() <= 500`.
10. **Type Poisoning on Update**: Updating `lateDays` to `"three"` -> Rejected by `isValidEmployeeRecord(incoming())`.
11. **Empty Full Name**: `"fullName": ""` -> Rejected by `fullName.size() >= 1`.
12. **Owner Spoofing When Authenticated**: Authenticated user setting `ownerId` to another UID -> Rejected by `ownerId` identity verification.
