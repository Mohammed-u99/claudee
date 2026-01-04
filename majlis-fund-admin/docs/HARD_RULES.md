# Majlis Session Fund - Hard Rules Reference

## Timezone & Date Semantics
- **Timezone**: Asia/Riyadh for ALL logic (cycle boundaries, "today", auto-close, display)
- **Apps Script project timezone**: Must be set to Asia/Riyadh
- **Transaction date**: The OPERATION DATE chosen by admin (YYYY-MM-DD), not entry timestamp
- **createdAt**: Internal timestamp only, does not affect cycle membership

## Cycle Model
- **Cycle span**: Day 27 → Day 26 (inclusive)
- **Cycle naming**: "Month YYYY" in English (e.g., "September 2025")
- **System start**: 2025-08-27 (first cycle = "September 2025": Aug 27, 2025 → Sep 26, 2025)
- **Earliest date**: 2025-08-27 - block any entry before this

### Cycle Timeline
- Continuous from "September 2025" to current cycle
- Empty months must appear in selectors
- No transactions outside existing cycle range

### Cycle Automation (at 00:00 on day 27, Asia/Riyadh)
1. Previous cycle auto-closes
2. New cycle opens
3. Dues generated for all active members
4. Pending Credits activate

### Manual Close Button
- DISABLED until 00:00 on day 27
- Only enabled when previous cycle should have closed but is still Open
- Fallback only - no early closure allowed

### Self-Healing Catch-Up (on every app load)
1. Validate "today" (Asia/Riyadh)
2. If today >= 27 and previous cycle still Open:
   - Close previous → open new → generate dues → activate pending credits
3. Ensure cycles exist continuously from September 2025 through current

## Membership
- **Equal members**: No per-member dues differences
- **No prorating**: Full dues for any member active in a cycle (150 SAR or override)
- **Left timing**: Dues stop from cycle AFTER endCycle
- **Unique displayName**: Globally unique across all members (enforces no-rejoin rule)

## Due Amount & Overrides
- **Default**: 150 SAR per active member per cycle
- **Override**: Applies to specific cycle only, set BEFORE cycle starts (before day 27)

## Accounting Model (Cash Basis)
- Payments/expenses count in cycle where OPERATION DATE falls
- NEVER back-allocate payments to previous cycles
- **Closed cycles**: Read-only forever; fixes only via Adjustments

### Balances Per Member
1. **Effective Balance**: dues + payments + active credits + member-linked adjustments
2. **Pending Credit**: From Member Purchases, activates next cycle

## Credits
### Credit Sources & Timing
1. **Overpayment** (cash/transfer): Effective Credit IMMEDIATELY in same cycle
2. **Member Purchases**: Pending Credit → activates at START of NEXT cycle

### FIFO Application (Two Rules)
1. Active credits offset OLDEST unpaid dues first
2. OLDEST recorded credits consumed before newer credits

### Status Rule
- Net Due = 0 due to credit → status = "Paid by Credit"
- Extra payment in same cycle increases future credit, status stays "Paid by Credit"

### UI Display
- Due = 150 (or override)
- Credit Applied (if any)
- Net Due
- Status: Paid / Partial / Not Paid / Paid by Credit

## Transactions - Edit/Delete/Immutability
### Date Constraints
- Create/edit only for transactions with OPERATION DATE in OPEN cycle
- Any date within open cycle is valid

### Edit/Delete Policy
- Allowed ONLY while transaction's cycle is Open
- After cycle closes: NO edit, NO delete, NO date correction
- Fixes via Adjustments only

### Soft Delete
- Set isDeleted flag
- Forbidden after cycle closure

## Settlements
- For members leaving with negative Effective Balance (credit owed)
- Mark member as "Pending Settlement"
- Support PARTIAL settlements
- Each settlement:
  - Outflow reducing fund cash
  - Reduces member credit until zero
- Method: CASH only
- Fund cash can go negative (show warnings)

## Expenses & Distributed View
### Primary View (Cash Basis)
- Expenses counted fully in cycle of operation date

### Distributed View (Informational)
- Multi-month rent distributed across N months equally
- Rounding: 2 decimals, remainder added to FIRST month

## Rounding Policy
- All monetary values: 2 decimal places (SAR)
- Round only at defined points
- Totals must be exact and stable

## Data Architecture
### Separate Sheets Per Entity
- Settings, Cycles, Members, Dues, Payments, Expenses
- Recurring_Expenses, Adjustments, Settlements
- Banks, Categories, Audit_Log

### Schema Versioning
- Each sheet has schemaVersion column
- Global schemaVersion in Settings
- Initializer + migration functions

### Versioning Strategy
- Primary sheets hold CURRENT state
- Audit_Log stores prior versions (append-only, beforeJson/afterJson)

### Integrity & Concurrency
- Backend enforces uniqueness via pre-write checks
- All writes use Apps Script LockService
- Re-check uniqueness inside lock before final write

## Opening Balance
- Date: 2025-08-27
- Amount: 3000 SAR
- Method: Settings.openingCashBalance + ledger-style Opening Balance entry

## Default Data
### Banks
AlAhli, Riyad, STC, D360, Barq, Tickmo

### Expense Categories
Rent, Electricity, Water, Cleaning

## API Security
- Single admin shared-secret token
- Authorization header enforced by backend
