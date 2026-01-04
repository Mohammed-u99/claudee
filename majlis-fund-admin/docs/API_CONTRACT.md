# Majlis Session Fund - API Contract

## Overview
All API calls are made to the same Apps Script Web App deployment.
- **UI**: Served via `doGet()` when no action parameter
- **API**: Routed via `doGet(?action=...)` or `doPost` with action in body

## Authentication
All API requests require the `Authorization` header:
```
Authorization: Bearer <admin-token>
```

## Common Response Format
```json
{
  "success": true,
  "data": { ... },
  "error": null,
  "timestamp": "2025-09-15T10:30:00.000Z"
}
```

Error Response:
```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Display name already exists"
  },
  "timestamp": "2025-09-15T10:30:00.000Z"
}
```

---

## Endpoints

### 1. Settings

#### GET /settings
Get system settings.

**Response:**
```json
{
  "success": true,
  "data": {
    "defaultDueAmount": 150,
    "openingCashBalance": 3000,
    "openingBalanceDate": "2025-08-27",
    "systemStartDate": "2025-08-27",
    "currentCycleId": "uuid-123",
    "lastCatchUpRun": "2025-09-27T00:00:00.000Z"
  }
}
```

---

### 2. Cycles

#### GET /cycles
Get all cycles (continuous timeline).

**Query Parameters:**
- `status` (optional): "Open" | "Closed"

**Response:**
```json
{
  "success": true,
  "data": {
    "cycles": [
      {
        "cycleId": "uuid-001",
        "cycleName": "September 2025",
        "startDate": "2025-08-27",
        "endDate": "2025-09-26",
        "status": "Closed",
        "dueOverride": null,
        "closedAt": "2025-09-27T00:00:00.000Z"
      },
      {
        "cycleId": "uuid-002",
        "cycleName": "October 2025",
        "startDate": "2025-09-27",
        "endDate": "2025-10-26",
        "status": "Open",
        "dueOverride": null,
        "closedAt": null
      }
    ],
    "currentCycleId": "uuid-002"
  }
}
```

#### POST /cycles/close
Manually close cycle (fallback only).

**Request:**
```json
{
  "action": "closeCycle",
  "cycleId": "uuid-001"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "closedCycleId": "uuid-001",
    "newCycleId": "uuid-002",
    "duesGenerated": 10,
    "creditsActivated": 2
  }
}
```

#### POST /cycles/override
Set due override for future cycle.

**Request:**
```json
{
  "action": "setDueOverride",
  "cycleId": "uuid-003",
  "dueOverride": 200
}
```

---

### 3. Members

#### GET /members
Get all members.

**Query Parameters:**
- `status` (optional): "Active" | "Left" | "Pending Settlement"
- `includeDeleted` (optional): true/false

**Response:**
```json
{
  "success": true,
  "data": {
    "members": [
      {
        "memberId": "uuid-m1",
        "displayName": "Ahmed",
        "status": "Active",
        "joinCycleId": "uuid-001",
        "joinCycleName": "September 2025",
        "endCycleId": null,
        "phone": "0501234567",
        "notes": "",
        "effectiveBalance": -150,
        "pendingCredit": 0
      }
    ]
  }
}
```

#### POST /members
Create new member.

**Request:**
```json
{
  "action": "createMember",
  "displayName": "Mohammed",
  "phone": "0509876543",
  "notes": "",
  "joinCycleId": "uuid-002"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "memberId": "uuid-m2",
    "displayName": "Mohammed"
  }
}
```

**Errors:**
- `DUPLICATE_NAME`: Display name already exists

#### PUT /members/:id
Update member.

**Request:**
```json
{
  "action": "updateMember",
  "memberId": "uuid-m1",
  "phone": "0501111111",
  "notes": "Updated notes"
}
```

#### POST /members/:id/leave
Mark member as left.

**Request:**
```json
{
  "action": "memberLeave",
  "memberId": "uuid-m1",
  "endCycleId": "uuid-002"
}
```

---

### 4. Dues

#### GET /dues
Get dues for cycles.

**Query Parameters:**
- `cycleId` (optional): Single cycle
- `memberId` (optional): Single member
- `startCycle` (optional): Range start (cycleName)
- `endCycle` (optional): Range end (cycleName)

**Response:**
```json
{
  "success": true,
  "data": {
    "dues": [
      {
        "dueId": "uuid-d1",
        "cycleId": "uuid-001",
        "cycleName": "September 2025",
        "memberId": "uuid-m1",
        "memberName": "Ahmed",
        "amount": 150,
        "paidAmount": 150,
        "creditApplied": 0,
        "netDue": 0,
        "status": "Paid"
      }
    ],
    "summary": {
      "totalDues": 1500,
      "totalPaid": 1200,
      "totalCreditApplied": 150,
      "totalOutstanding": 150
    }
  }
}
```

---

### 5. Payments

#### GET /payments
Get payments.

**Query Parameters:**
- `cycleId` (optional): Single cycle
- `memberId` (optional): Single member
- `startDate` (optional): YYYY-MM-DD
- `endDate` (optional): YYYY-MM-DD

**Response:**
```json
{
  "success": true,
  "data": {
    "payments": [
      {
        "paymentId": "uuid-p1",
        "cycleId": "uuid-001",
        "cycleName": "September 2025",
        "memberId": "uuid-m1",
        "memberName": "Ahmed",
        "amount": 150,
        "operationDate": "2025-09-01",
        "method": "Cash",
        "bankId": null,
        "bankName": null,
        "reference": "",
        "notes": "",
        "createdAt": "2025-09-01T10:00:00.000Z"
      }
    ],
    "total": 150
  }
}
```

#### POST /payments
Create payment.

**Request:**
```json
{
  "action": "createPayment",
  "memberId": "uuid-m1",
  "amount": 150,
  "operationDate": "2025-09-15",
  "method": "Bank Transfer",
  "bankId": "uuid-b1",
  "reference": "TRF-12345",
  "notes": ""
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "paymentId": "uuid-p2",
    "cycleId": "uuid-002",
    "creditGenerated": 0,
    "duesUpdated": [
      {
        "dueId": "uuid-d2",
        "previousStatus": "Not Paid",
        "newStatus": "Paid",
        "amountApplied": 150
      }
    ]
  }
}
```

**Errors:**
- `INVALID_DATE`: Operation date not within open cycle
- `CYCLE_CLOSED`: Cannot record in closed cycle

#### PUT /payments/:id
Update payment (only if cycle open).

**Request:**
```json
{
  "action": "updatePayment",
  "paymentId": "uuid-p1",
  "amount": 160,
  "notes": "Corrected amount"
}
```

#### DELETE /payments/:id
Soft delete payment (only if cycle open).

**Request:**
```json
{
  "action": "deletePayment",
  "paymentId": "uuid-p1",
  "reason": "Recorded in error"
}
```

---

### 6. Expenses

#### GET /expenses
Get expenses.

**Query Parameters:**
- `cycleId` (optional): Single cycle
- `type` (optional): "General" | "Member Purchase"
- `categoryId` (optional): Filter by category

**Response:**
```json
{
  "success": true,
  "data": {
    "expenses": [
      {
        "expenseId": "uuid-e1",
        "cycleId": "uuid-001",
        "cycleName": "September 2025",
        "categoryId": "uuid-c1",
        "categoryName": "Rent",
        "type": "General",
        "memberId": null,
        "memberName": null,
        "amount": 1000,
        "operationDate": "2025-09-01",
        "description": "September rent",
        "method": "Bank Transfer",
        "bankId": "uuid-b1",
        "bankName": "AlAhli",
        "distributeMonths": 1,
        "notes": ""
      }
    ],
    "total": 1000,
    "distributedView": [
      {
        "cycleName": "September 2025",
        "distributedAmount": 1000
      }
    ]
  }
}
```

#### POST /expenses
Create expense.

**Request (General):**
```json
{
  "action": "createExpense",
  "categoryId": "uuid-c1",
  "type": "General",
  "amount": 1000,
  "operationDate": "2025-09-01",
  "description": "September rent",
  "method": "Bank Transfer",
  "bankId": "uuid-b1",
  "distributeMonths": 1,
  "notes": ""
}
```

**Request (Member Purchase):**
```json
{
  "action": "createExpense",
  "categoryId": "uuid-c2",
  "type": "Member Purchase",
  "memberId": "uuid-m1",
  "amount": 50,
  "operationDate": "2025-09-15",
  "description": "Snacks for meeting",
  "method": "Cash",
  "notes": ""
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "expenseId": "uuid-e2",
    "cycleId": "uuid-002",
    "pendingCreditCreated": 50
  }
}
```

---

### 7. Recurring Expenses

#### GET /recurringExpenses
Get recurring expense templates.

**Response:**
```json
{
  "success": true,
  "data": {
    "recurringExpenses": [
      {
        "recurringId": "uuid-r1",
        "categoryId": "uuid-c1",
        "categoryName": "Rent",
        "description": "Monthly rent",
        "expectedAmount": 1000,
        "frequency": "Monthly",
        "dayOfMonth": 1,
        "isActive": true,
        "lastPaidCycleId": "uuid-001",
        "lastPaidCycleName": "September 2025",
        "isPaidThisCycle": false
      }
    ]
  }
}
```

#### POST /recurringExpenses
Create recurring expense template.

**Request:**
```json
{
  "action": "createRecurring",
  "categoryId": "uuid-c1",
  "description": "Monthly rent",
  "expectedAmount": 1000,
  "frequency": "Monthly",
  "dayOfMonth": 1
}
```

#### POST /recurringExpenses/:id/pay
Mark recurring expense as paid (creates actual expense).

**Request:**
```json
{
  "action": "payRecurring",
  "recurringId": "uuid-r1",
  "actualAmount": 1000,
  "operationDate": "2025-10-01",
  "method": "Bank Transfer",
  "bankId": "uuid-b1"
}
```

---

### 8. Adjustments

#### GET /adjustments
Get adjustments.

**Query Parameters:**
- `cycleId` (optional): Filter by cycle
- `memberId` (optional): Filter by member
- `type` (optional): "Member" | "Fund"

**Response:**
```json
{
  "success": true,
  "data": {
    "adjustments": [
      {
        "adjustmentId": "uuid-a1",
        "cycleId": "uuid-002",
        "cycleName": "October 2025",
        "memberId": "uuid-m1",
        "memberName": "Ahmed",
        "type": "Member",
        "amount": 50,
        "operationDate": "2025-10-15",
        "reason": "Correcting September payment that was recorded incorrectly",
        "referenceCycleId": "uuid-001",
        "referenceCycleName": "September 2025",
        "referenceType": "Payment",
        "referenceId": "uuid-p1"
      }
    ],
    "summary": {
      "memberAdjustments": 50,
      "fundAdjustments": 0,
      "total": 50
    }
  }
}
```

#### POST /adjustments
Create adjustment.

**Request:**
```json
{
  "action": "createAdjustment",
  "memberId": "uuid-m1",
  "type": "Member",
  "amount": 50,
  "operationDate": "2025-10-15",
  "reason": "Correcting September payment recorded as 100 instead of 150",
  "referenceCycleId": "uuid-001",
  "referenceType": "Payment",
  "referenceId": "uuid-p1"
}
```

---

### 9. Settlements

#### GET /settlements
Get settlements.

**Query Parameters:**
- `memberId` (optional): Filter by member
- `cycleId` (optional): Filter by cycle

**Response:**
```json
{
  "success": true,
  "data": {
    "settlements": [
      {
        "settlementId": "uuid-s1",
        "cycleId": "uuid-003",
        "cycleName": "November 2025",
        "memberId": "uuid-m5",
        "memberName": "Khalid",
        "amount": 200,
        "operationDate": "2025-11-15",
        "isPartial": true,
        "remainingCredit": 100,
        "notes": "Partial settlement"
      }
    ],
    "totalSettled": 200
  }
}
```

#### POST /settlements
Create settlement.

**Request:**
```json
{
  "action": "createSettlement",
  "memberId": "uuid-m5",
  "amount": 200,
  "operationDate": "2025-11-15",
  "notes": "Partial settlement, remaining 100 SAR"
}
```

---

### 10. Banks

#### GET /banks
Get bank list.

**Response:**
```json
{
  "success": true,
  "data": {
    "banks": [
      { "bankId": "uuid-b1", "name": "AlAhli", "isActive": true },
      { "bankId": "uuid-b2", "name": "Riyad", "isActive": true },
      { "bankId": "uuid-b3", "name": "STC", "isActive": true },
      { "bankId": "uuid-b4", "name": "D360", "isActive": true },
      { "bankId": "uuid-b5", "name": "Barq", "isActive": true },
      { "bankId": "uuid-b6", "name": "Tickmo", "isActive": true }
    ]
  }
}
```

---

### 11. Categories

#### GET /categories
Get expense categories.

**Response:**
```json
{
  "success": true,
  "data": {
    "categories": [
      { "categoryId": "uuid-c1", "name": "Rent", "isActive": true },
      { "categoryId": "uuid-c2", "name": "Electricity", "isActive": true },
      { "categoryId": "uuid-c3", "name": "Water", "isActive": true },
      { "categoryId": "uuid-c4", "name": "Cleaning", "isActive": true }
    ]
  }
}
```

---

### 12. Audit Log

#### GET /audit
Get audit log entries.

**Query Parameters:**
- `entityType` (optional): Filter by entity
- `entityId` (optional): Filter by record ID
- `action` (optional): Filter by action type
- `startDate` (optional): YYYY-MM-DD
- `endDate` (optional): YYYY-MM-DD
- `limit` (optional): Max records (default 100)

**Response:**
```json
{
  "success": true,
  "data": {
    "logs": [
      {
        "logId": "uuid-l1",
        "timestamp": "2025-09-15T10:30:00.000Z",
        "action": "Create",
        "entityType": "Payments",
        "entityId": "uuid-p1",
        "beforeJson": null,
        "afterJson": "{...}",
        "changedFields": "",
        "adminUser": "admin",
        "notes": ""
      }
    ]
  }
}
```

---

### 13. Snapshot (Batch)

#### GET /snapshot
Get complete data snapshot for reporting.

**Query Parameters:**
- `startCycle`: Start cycle name (e.g., "September 2025")
- `endCycle`: End cycle name (e.g., "December 2025")

**Response:**
```json
{
  "success": true,
  "data": {
    "generatedAt": "2025-12-20T10:00:00.000Z",
    "range": {
      "startCycle": "September 2025",
      "endCycle": "December 2025"
    },
    "summary": {
      "totalDues": 6000,
      "totalPayments": 5500,
      "totalCreditsApplied": 300,
      "totalExpenses": 4000,
      "totalAdjustments": 50,
      "totalSettlements": 200,
      "netCash": 1350,
      "openingBalance": 3000,
      "closingBalance": 4350
    },
    "cycles": [...],
    "members": [...],
    "dues": [...],
    "payments": [...],
    "expenses": [...],
    "adjustments": [...],
    "settlements": [...]
  }
}
```

---

### 14. Dashboard

#### GET /dashboard
Get dashboard summary.

**Response:**
```json
{
  "success": true,
  "data": {
    "currentCycle": {
      "cycleId": "uuid-002",
      "cycleName": "October 2025",
      "startDate": "2025-09-27",
      "endDate": "2025-10-26",
      "status": "Open",
      "daysRemaining": 12
    },
    "fundStatus": {
      "currentCash": 5000,
      "openingBalance": 3000,
      "totalInflows": 3500,
      "totalOutflows": 1500,
      "pendingSettlements": 300
    },
    "memberStatus": {
      "totalActive": 10,
      "totalLeft": 2,
      "pendingSettlement": 1
    },
    "currentCycleDues": {
      "totalDue": 1500,
      "totalPaid": 900,
      "totalCreditApplied": 150,
      "totalOutstanding": 450,
      "paidCount": 6,
      "partialCount": 2,
      "unpaidCount": 2
    },
    "memberBalances": [
      {
        "memberId": "uuid-m1",
        "displayName": "Ahmed",
        "effectiveBalance": -150,
        "pendingCredit": 0,
        "currentCycleStatus": "Not Paid"
      }
    ],
    "recentActivity": [
      {
        "type": "Payment",
        "description": "Ahmed paid 150 SAR",
        "timestamp": "2025-10-15T10:00:00.000Z"
      }
    ]
  }
}
```

---

## Error Codes

| Code | Description |
|------|-------------|
| `AUTH_REQUIRED` | Missing Authorization header |
| `AUTH_INVALID` | Invalid token |
| `VALIDATION_ERROR` | Invalid request data |
| `NOT_FOUND` | Resource not found |
| `DUPLICATE_NAME` | Display name already exists |
| `CYCLE_CLOSED` | Cannot modify closed cycle data |
| `INVALID_DATE` | Date outside valid range |
| `INVALID_AMOUNT` | Amount must be positive |
| `LOCK_TIMEOUT` | Could not acquire lock |
| `INTERNAL_ERROR` | Unexpected server error |
