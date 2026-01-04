# Majlis Session Fund - Sheet Schema

## Overview
Each sheet (tab) in the Google Spreadsheet represents an entity. All sheets include a `schemaVersion` column for migration support.

---

## 1. Settings
Single-row configuration table.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version for this sheet |
| adminToken | String | Shared secret for API auth |
| defaultDueAmount | Number | Default due per member (150) |
| openingCashBalance | Number | Initial fund cash (3000) |
| openingBalanceDate | String | Date of opening (2025-08-27) |
| systemStartDate | String | Earliest allowed date (2025-08-27) |
| currentCycleId | String | ID of current open cycle |
| lastCatchUpRun | String | ISO timestamp of last catch-up |

---

## 2. Cycles
One row per financial cycle.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| cycleId | String | Unique ID (UUID) |
| cycleName | String | "Month YYYY" format (e.g., "September 2025") |
| startDate | String | YYYY-MM-DD (day 27 of previous month) |
| endDate | String | YYYY-MM-DD (day 26 of cycle month) |
| status | String | "Open" or "Closed" |
| dueOverride | Number | Optional override for this cycle's due amount |
| closedAt | String | ISO timestamp when closed (null if open) |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |

---

## 3. Members
One row per member (current state).

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| memberId | String | Unique ID (UUID) |
| displayName | String | Unique display name |
| status | String | "Active" or "Left" or "Pending Settlement" |
| joinCycleId | String | Cycle ID when joined |
| endCycleId | String | Last cycle if left (null if active) |
| phone | String | Optional phone number |
| notes | String | Optional notes |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |
| isDeleted | Boolean | Soft delete flag |

---

## 4. Dues
One row per member per cycle.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| dueId | String | Unique ID (UUID) |
| cycleId | String | Reference to Cycles |
| memberId | String | Reference to Members |
| amount | Number | Due amount (150 or override) |
| paidAmount | Number | Amount paid so far |
| creditApplied | Number | Credit applied to this due |
| status | String | "Paid" / "Partial" / "Not Paid" / "Paid by Credit" |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |

---

## 5. Payments
One row per payment transaction.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| paymentId | String | Unique ID (UUID) |
| cycleId | String | Reference to Cycles |
| memberId | String | Reference to Members |
| amount | Number | Payment amount |
| operationDate | String | YYYY-MM-DD (chosen by admin) |
| method | String | "Cash" / "Bank Transfer" |
| bankId | String | Reference to Banks (if transfer) |
| reference | String | Optional reference number |
| notes | String | Optional notes |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |
| isDeleted | Boolean | Soft delete flag |
| deletedAt | String | ISO timestamp of deletion |
| deletedReason | String | Reason for deletion |

---

## 6. Expenses
One row per expense transaction.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| expenseId | String | Unique ID (UUID) |
| cycleId | String | Reference to Cycles |
| categoryId | String | Reference to Categories |
| type | String | "General" / "Member Purchase" |
| memberId | String | Member ID if Member Purchase, else null |
| amount | Number | Expense amount |
| operationDate | String | YYYY-MM-DD (chosen by admin) |
| description | String | Expense description |
| method | String | "Cash" / "Bank Transfer" |
| bankId | String | Reference to Banks (if transfer) |
| distributeMonths | Integer | For distributed view (e.g., 12 for annual rent) |
| recurringExpenseId | String | Reference if from recurring |
| notes | String | Optional notes |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |
| isDeleted | Boolean | Soft delete flag |
| deletedAt | String | ISO timestamp of deletion |
| deletedReason | String | Reason for deletion |

---

## 7. Recurring_Expenses
Planned/template expenses that repeat.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| recurringId | String | Unique ID (UUID) |
| categoryId | String | Reference to Categories |
| description | String | Description |
| expectedAmount | Number | Expected amount |
| frequency | String | "Monthly" / "Quarterly" / "Annual" |
| dayOfMonth | Integer | Expected day of month (1-28) |
| isActive | Boolean | Whether still active |
| lastPaidCycleId | String | Last cycle this was paid |
| notes | String | Optional notes |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |
| isDeleted | Boolean | Soft delete flag |

---

## 8. Adjustments
Corrections for closed cycle errors.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| adjustmentId | String | Unique ID (UUID) |
| cycleId | String | Cycle where adjustment is recorded |
| memberId | String | Member if member-linked, else null |
| type | String | "Member" / "Fund" |
| amount | Number | Positive or negative |
| operationDate | String | YYYY-MM-DD |
| reason | String | REQUIRED reason for adjustment |
| referenceCycleId | String | Original cycle being corrected |
| referenceType | String | "Payment" / "Expense" / "Due" / "Other" |
| referenceId | String | Original record ID if applicable |
| createdAt | String | ISO timestamp |
| createdBy | String | Admin identifier |
| isDeleted | Boolean | Soft delete flag |

---

## 9. Settlements
Payments to members leaving with credit.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| settlementId | String | Unique ID (UUID) |
| cycleId | String | Cycle when settlement made |
| memberId | String | Reference to Members |
| amount | Number | Settlement amount (positive) |
| operationDate | String | YYYY-MM-DD |
| isPartial | Boolean | Whether partial settlement |
| remainingCredit | Number | Credit remaining after this settlement |
| notes | String | Optional notes |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |
| isDeleted | Boolean | Soft delete flag |

---

## 10. Banks
Bank/payment method reference data.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| bankId | String | Unique ID (UUID) |
| name | String | Bank name |
| isActive | Boolean | Whether available for selection |
| sortOrder | Integer | Display order |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |

---

## 11. Categories
Expense category reference data.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| categoryId | String | Unique ID (UUID) |
| name | String | Category name |
| isActive | Boolean | Whether available for selection |
| sortOrder | Integer | Display order |
| createdAt | String | ISO timestamp |
| updatedAt | String | ISO timestamp |

---

## 12. Audit_Log
Append-only history of all changes.

| Column | Type | Description |
|--------|------|-------------|
| schemaVersion | Integer | Schema version |
| logId | String | Unique ID (UUID) |
| timestamp | String | ISO timestamp |
| action | String | "Create" / "Update" / "Delete" / "CycleClose" / "CatchUp" |
| entityType | String | Sheet name (e.g., "Payments") |
| entityId | String | ID of affected record |
| beforeJson | String | JSON of record before change (null for Create) |
| afterJson | String | JSON of record after change (null for Delete) |
| changedFields | String | Comma-separated list of changed fields |
| adminUser | String | Admin identifier |
| ipAddress | String | Request IP if available |
| notes | String | Additional context |

---

## Schema Version Strategy

### Current Versions
- Global: 1
- All sheets: 1

### Migration Process
1. On app load, check global schemaVersion in Settings
2. If lower than code version, run migrations sequentially
3. Each migration:
   - Adds new columns with defaults
   - Transforms data if needed
   - Updates schemaVersion
4. Migrations are idempotent (safe to re-run)

---

## Indexes / Lookup Strategy

Since Google Sheets doesn't support true indexes, the code uses:
1. Full sheet reads cached in memory during request
2. JavaScript array filtering/finding
3. LockService for write operations to prevent conflicts

---

## Data Integrity Rules

1. **cycleId foreign keys**: Must reference existing Cycles.cycleId
2. **memberId foreign keys**: Must reference existing Members.memberId
3. **displayName uniqueness**: Enforced in code before insert
4. **Date constraints**: operationDate must be within an open cycle
5. **Amount precision**: All numbers stored with max 2 decimal places
