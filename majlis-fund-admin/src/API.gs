/**
 * Majlis Session Fund Admin System
 * API Endpoint Implementations
 *
 * This file contains all API endpoint handler functions.
 */

// ============================================
// SETTINGS API
// ============================================

function getSettingsAPI() {
  const settings = getSettings();
  return successResponse({
    defaultDueAmount: settings.defaultDueAmount || 150,
    openingCashBalance: settings.openingCashBalance || 3000,
    openingBalanceDate: settings.openingBalanceDate || '2025-08-27',
    systemStartDate: settings.systemStartDate || '2025-08-27',
    currentCycleId: settings.currentCycleId || '',
    lastCatchUpRun: settings.lastCatchUpRun || ''
  });
}

function updateSettingsAPI(body) {
  const allowed = ['defaultDueAmount'];
  const updates = {};

  allowed.forEach(function(key) {
    if (body[key] !== undefined) {
      updates[key] = body[key];
    }
  });

  if (Object.keys(updates).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No valid settings to update');
  }

  updateSettings(updates);
  return successResponse({ message: 'Settings updated', updated: Object.keys(updates) });
}

// ============================================
// CYCLES API
// ============================================

function getCyclesAPI(params) {
  const cycles = getAllCycles();
  const currentCycle = getCurrentOpenCycle();

  let filtered = cycles;
  if (params.status) {
    filtered = cycles.filter(function(c) { return c.status === params.status; });
  }

  return successResponse({
    cycles: filtered.map(function(c) {
      return {
        cycleId: c.cycleId,
        cycleName: c.cycleName,
        startDate: c.startDate,
        endDate: c.endDate,
        status: c.status,
        dueOverride: c.dueOverride || null,
        closedAt: c.closedAt || null
      };
    }),
    currentCycleId: currentCycle ? currentCycle.cycleId : null
  });
}

function getCurrentCycleAPI() {
  const cycle = getCurrentOpenCycle();
  if (!cycle) {
    return errorResponse('NOT_FOUND', 'No open cycle found');
  }

  const today = getTodaySaudi();
  const endDate = parseDate(cycle.endDate);
  const todayDate = parseDate(today);
  const daysRemaining = Math.ceil((endDate - todayDate) / (1000 * 60 * 60 * 24));

  return successResponse({
    cycleId: cycle.cycleId,
    cycleName: cycle.cycleName,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    status: cycle.status,
    dueOverride: cycle.dueOverride || null,
    daysRemaining: Math.max(0, daysRemaining)
  });
}

function closeCycleAPI(body) {
  const cycleId = body.cycleId;
  if (!cycleId) {
    return errorResponse('VALIDATION_ERROR', 'Missing cycleId');
  }

  if (!isManualCloseAllowed(cycleId)) {
    return errorResponse('VALIDATION_ERROR', 'Manual close not allowed yet. Wait until day 27 of next month.');
  }

  const cycle = getCycleById(cycleId);

  // Log before state
  const beforeJson = JSON.stringify(cycle);

  // Close the cycle
  closeCycleInternal(cycleId);

  // Create new cycle
  const newCycle = createNextCycle(cycle);

  // Generate dues
  const duesGenerated = generateDuesForCycle(newCycle.cycleId);

  // Activate pending credits
  activatePendingCredits(newCycle.cycleId);

  // Write audit log
  writeAuditLog({
    action: 'CycleClose',
    entityType: 'Cycles',
    entityId: cycleId,
    beforeJson: beforeJson,
    afterJson: JSON.stringify(getCycleById(cycleId)),
    notes: 'Manual cycle close'
  });

  return successResponse({
    closedCycleId: cycleId,
    newCycleId: newCycle.cycleId,
    newCycleName: newCycle.cycleName,
    duesGenerated: duesGenerated
  });
}

function setDueOverrideAPI(body) {
  const cycleId = body.cycleId;
  const dueOverride = body.dueOverride;

  if (!cycleId) {
    return errorResponse('VALIDATION_ERROR', 'Missing cycleId');
  }

  const cycle = getCycleById(cycleId);
  if (!cycle) {
    return errorResponse('NOT_FOUND', 'Cycle not found');
  }

  // Check if cycle has started
  const today = getTodaySaudi();
  if (today >= cycle.startDate) {
    return errorResponse('VALIDATION_ERROR', 'Cannot set override after cycle has started');
  }

  updateRow(SHEETS.CYCLES, 'cycleId', cycleId, {
    dueOverride: dueOverride,
    updatedAt: getISOTimestamp()
  });

  return successResponse({
    cycleId: cycleId,
    dueOverride: dueOverride
  });
}

// ============================================
// MEMBERS API
// ============================================

function getMembersAPI(params) {
  let members = getAllMembers();

  if (params.status) {
    members = members.filter(function(m) { return m.status === params.status; });
  }

  const cycles = getAllCycles();

  const result = members.map(function(m) {
    const joinCycle = cycles.find(function(c) { return c.cycleId === m.joinCycleId; });
    const endCycle = m.endCycleId ? cycles.find(function(c) { return c.cycleId === m.endCycleId; }) : null;
    const balanceInfo = getMemberBalanceInfo(m.memberId);

    return {
      memberId: m.memberId,
      displayName: m.displayName,
      status: m.status,
      joinCycleId: m.joinCycleId,
      joinCycleName: joinCycle ? joinCycle.cycleName : null,
      endCycleId: m.endCycleId || null,
      endCycleName: endCycle ? endCycle.cycleName : null,
      phone: m.phone || '',
      notes: m.notes || '',
      effectiveBalance: balanceInfo ? balanceInfo.effectiveBalance : 0,
      pendingCredit: balanceInfo ? balanceInfo.pendingCredit : 0
    };
  });

  return successResponse({ members: result });
}

function getMemberAPI(memberId) {
  if (!memberId) {
    return errorResponse('VALIDATION_ERROR', 'Missing memberId');
  }

  const member = getMemberById(memberId);
  if (!member) {
    return errorResponse('NOT_FOUND', 'Member not found');
  }

  const balanceInfo = getMemberBalanceInfo(memberId);
  const cycles = getAllCycles();
  const joinCycle = cycles.find(function(c) { return c.cycleId === member.joinCycleId; });
  const endCycle = member.endCycleId ? cycles.find(function(c) { return c.cycleId === member.endCycleId; }) : null;

  return successResponse({
    memberId: member.memberId,
    displayName: member.displayName,
    status: member.status,
    joinCycleId: member.joinCycleId,
    joinCycleName: joinCycle ? joinCycle.cycleName : null,
    endCycleId: member.endCycleId || null,
    endCycleName: endCycle ? endCycle.cycleName : null,
    phone: member.phone || '',
    notes: member.notes || '',
    effectiveBalance: balanceInfo.effectiveBalance,
    pendingCredit: balanceInfo.pendingCredit,
    currentCycleDue: balanceInfo.currentCycleDue
  });
}

function createMemberAPI(body) {
  const displayName = (body.displayName || '').trim();

  if (!displayName) {
    return errorResponse('VALIDATION_ERROR', 'Display name is required');
  }

  if (displayNameExists(displayName, null)) {
    return errorResponse('DUPLICATE_NAME', 'Display name already exists');
  }

  const currentCycle = getCurrentOpenCycle();
  if (!currentCycle) {
    return errorResponse('VALIDATION_ERROR', 'No open cycle available');
  }

  const joinCycleId = body.joinCycleId || currentCycle.cycleId;
  const cycle = getCycleById(joinCycleId);
  if (!cycle) {
    return errorResponse('NOT_FOUND', 'Join cycle not found');
  }

  const now = getISOTimestamp();
  const memberId = generateUUID();

  appendRow(SHEETS.MEMBERS, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    memberId: memberId,
    displayName: displayName,
    status: 'Active',
    joinCycleId: joinCycleId,
    endCycleId: '',
    phone: body.phone || '',
    notes: body.notes || '',
    createdAt: now,
    updatedAt: now,
    isDeleted: false
  });

  // Generate due for current cycle if joining current cycle
  if (joinCycleId === currentCycle.cycleId) {
    const settings = getSettings();
    const dueAmount = currentCycle.dueOverride || settings.defaultDueAmount || 150;

    appendRow(SHEETS.DUES, {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      dueId: generateUUID(),
      cycleId: currentCycle.cycleId,
      memberId: memberId,
      amount: dueAmount,
      paidAmount: 0,
      creditApplied: 0,
      status: 'Not Paid',
      createdAt: now,
      updatedAt: now
    });
  }

  // Write audit log
  writeAuditLog({
    action: 'Create',
    entityType: 'Members',
    entityId: memberId,
    afterJson: JSON.stringify({ memberId, displayName, joinCycleId }),
    notes: 'New member created'
  });

  return successResponse({
    memberId: memberId,
    displayName: displayName
  });
}

function updateMemberAPI(body) {
  const memberId = body.memberId;
  if (!memberId) {
    return errorResponse('VALIDATION_ERROR', 'Missing memberId');
  }

  const member = getMemberById(memberId);
  if (!member) {
    return errorResponse('NOT_FOUND', 'Member not found');
  }

  const updates = {};
  const beforeJson = JSON.stringify(member);

  if (body.displayName !== undefined) {
    const newName = body.displayName.trim();
    if (displayNameExists(newName, memberId)) {
      return errorResponse('DUPLICATE_NAME', 'Display name already exists');
    }
    updates.displayName = newName;
  }

  if (body.phone !== undefined) {
    updates.phone = body.phone;
  }

  if (body.notes !== undefined) {
    updates.notes = body.notes;
  }

  if (Object.keys(updates).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No fields to update');
  }

  updates.updatedAt = getISOTimestamp();
  updateRow(SHEETS.MEMBERS, 'memberId', memberId, updates);

  // Write audit log
  writeAuditLog({
    action: 'Update',
    entityType: 'Members',
    entityId: memberId,
    beforeJson: beforeJson,
    afterJson: JSON.stringify(getMemberById(memberId)),
    changedFields: Object.keys(updates).join(',')
  });

  return successResponse({ memberId: memberId, updated: Object.keys(updates) });
}

function memberLeaveAPI(body) {
  const memberId = body.memberId;
  if (!memberId) {
    return errorResponse('VALIDATION_ERROR', 'Missing memberId');
  }

  const member = getMemberById(memberId);
  if (!member) {
    return errorResponse('NOT_FOUND', 'Member not found');
  }

  if (member.status !== 'Active') {
    return errorResponse('VALIDATION_ERROR', 'Member is not active');
  }

  const currentCycle = getCurrentOpenCycle();
  const endCycleId = body.endCycleId || currentCycle.cycleId;

  const beforeJson = JSON.stringify(member);
  const balance = calculateMemberBalance(memberId);
  const newStatus = balance < 0 ? 'Pending Settlement' : 'Left';

  updateRow(SHEETS.MEMBERS, 'memberId', memberId, {
    status: newStatus,
    endCycleId: endCycleId,
    updatedAt: getISOTimestamp()
  });

  // Write audit log
  writeAuditLog({
    action: 'Update',
    entityType: 'Members',
    entityId: memberId,
    beforeJson: beforeJson,
    afterJson: JSON.stringify(getMemberById(memberId)),
    changedFields: 'status,endCycleId',
    notes: 'Member left'
  });

  return successResponse({
    memberId: memberId,
    newStatus: newStatus,
    creditOwed: balance < 0 ? Math.abs(balance) : 0
  });
}

// ============================================
// DUES API
// ============================================

function getDuesAPI(params) {
  let dues = getAllDues();
  const cycles = getAllCycles();
  const members = getAllMembers();

  if (params.cycleId) {
    dues = dues.filter(function(d) { return d.cycleId === params.cycleId; });
  }

  if (params.memberId) {
    dues = dues.filter(function(d) { return d.memberId === params.memberId; });
  }

  if (params.startCycle && params.endCycle) {
    const startCycle = getCycleByName(params.startCycle);
    const endCycle = getCycleByName(params.endCycle);
    if (startCycle && endCycle) {
      dues = dues.filter(function(d) {
        const cycle = cycles.find(function(c) { return c.cycleId === d.cycleId; });
        return cycle && cycle.startDate >= startCycle.startDate && cycle.startDate <= endCycle.startDate;
      });
    }
  }

  let totalDues = 0;
  let totalPaid = 0;
  let totalCreditApplied = 0;

  const result = dues.map(function(d) {
    const cycle = cycles.find(function(c) { return c.cycleId === d.cycleId; });
    const member = members.find(function(m) { return m.memberId === d.memberId; });

    const amount = parseFloat(d.amount || 0);
    const paidAmount = parseFloat(d.paidAmount || 0);
    const creditApplied = parseFloat(d.creditApplied || 0);

    totalDues += amount;
    totalPaid += paidAmount;
    totalCreditApplied += creditApplied;

    return {
      dueId: d.dueId,
      cycleId: d.cycleId,
      cycleName: cycle ? cycle.cycleName : null,
      memberId: d.memberId,
      memberName: member ? member.displayName : null,
      amount: amount,
      paidAmount: paidAmount,
      creditApplied: creditApplied,
      netDue: roundToTwo(amount - paidAmount - creditApplied),
      status: d.status
    };
  });

  return successResponse({
    dues: result,
    summary: {
      totalDues: roundToTwo(totalDues),
      totalPaid: roundToTwo(totalPaid),
      totalCreditApplied: roundToTwo(totalCreditApplied),
      totalOutstanding: roundToTwo(totalDues - totalPaid - totalCreditApplied)
    }
  });
}

// ============================================
// PAYMENTS API
// ============================================

function getPaymentsAPI(params) {
  let payments = getAllPayments().filter(function(p) { return !p.isDeleted; });
  const cycles = getAllCycles();
  const members = getAllMembers();
  const banks = getSheetData(SHEETS.BANKS);

  if (params.cycleId) {
    payments = payments.filter(function(p) { return p.cycleId === params.cycleId; });
  }

  if (params.memberId) {
    payments = payments.filter(function(p) { return p.memberId === params.memberId; });
  }

  let total = 0;

  const result = payments.map(function(p) {
    const cycle = cycles.find(function(c) { return c.cycleId === p.cycleId; });
    const member = members.find(function(m) { return m.memberId === p.memberId; });
    const bank = banks.find(function(b) { return b.bankId === p.bankId; });
    const amount = parseFloat(p.amount || 0);
    total += amount;

    return {
      paymentId: p.paymentId,
      cycleId: p.cycleId,
      cycleName: cycle ? cycle.cycleName : null,
      memberId: p.memberId,
      memberName: member ? member.displayName : null,
      amount: amount,
      operationDate: p.operationDate,
      method: p.method,
      bankId: p.bankId || null,
      bankName: bank ? bank.name : null,
      reference: p.reference || '',
      notes: p.notes || '',
      createdAt: p.createdAt
    };
  });

  return successResponse({
    payments: result,
    total: roundToTwo(total)
  });
}

function createPaymentAPI(body) {
  const memberId = body.memberId;
  const amount = parseFloat(body.amount);
  const operationDate = body.operationDate || getTodaySaudi();
  const method = body.method || 'Cash';

  if (!memberId) {
    return errorResponse('VALIDATION_ERROR', 'Missing memberId');
  }

  if (!amount || amount <= 0) {
    return errorResponse('INVALID_AMOUNT', 'Amount must be positive');
  }

  const member = getMemberById(memberId);
  if (!member) {
    return errorResponse('NOT_FOUND', 'Member not found');
  }

  // Validate date
  const dateCheck = validateDateNotBeforeStart(operationDate);
  if (!dateCheck.valid) {
    return errorResponse('INVALID_DATE', dateCheck.error);
  }

  const cycleCheck = validateDateInOpenCycle(operationDate);
  if (!cycleCheck.valid) {
    return errorResponse('INVALID_DATE', cycleCheck.error);
  }

  const now = getISOTimestamp();
  const paymentId = generateUUID();

  appendRow(SHEETS.PAYMENTS, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    paymentId: paymentId,
    cycleId: cycleCheck.cycleId,
    memberId: memberId,
    amount: roundToTwo(amount),
    operationDate: operationDate,
    method: method,
    bankId: body.bankId || '',
    reference: body.reference || '',
    notes: body.notes || '',
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
    deletedAt: '',
    deletedReason: ''
  });

  // Apply FIFO
  const fifoResult = applyPaymentFIFO(memberId, amount);

  // Write audit log
  writeAuditLog({
    action: 'Create',
    entityType: 'Payments',
    entityId: paymentId,
    afterJson: JSON.stringify({ paymentId, memberId, amount, operationDate }),
    notes: 'Payment recorded'
  });

  return successResponse({
    paymentId: paymentId,
    cycleId: cycleCheck.cycleId,
    creditGenerated: fifoResult.creditGenerated,
    duesUpdated: fifoResult.duesUpdated
  });
}

function updatePaymentAPI(body) {
  const paymentId = body.paymentId;
  if (!paymentId) {
    return errorResponse('VALIDATION_ERROR', 'Missing paymentId');
  }

  const payments = getAllPayments();
  const payment = payments.find(function(p) { return p.paymentId === paymentId && !p.isDeleted; });

  if (!payment) {
    return errorResponse('NOT_FOUND', 'Payment not found');
  }

  // Check cycle is open
  const cycle = getCycleById(payment.cycleId);
  if (!cycle || cycle.status !== 'Open') {
    return errorResponse('CYCLE_CLOSED', 'Cannot edit payment in closed cycle');
  }

  const beforeJson = JSON.stringify(payment);
  const updates = {};

  if (body.amount !== undefined) {
    updates.amount = roundToTwo(parseFloat(body.amount));
  }

  if (body.operationDate !== undefined) {
    const cycleCheck = validateDateInOpenCycle(body.operationDate);
    if (!cycleCheck.valid) {
      return errorResponse('INVALID_DATE', cycleCheck.error);
    }
    updates.operationDate = body.operationDate;
    updates.cycleId = cycleCheck.cycleId;
  }

  if (body.method !== undefined) {
    updates.method = body.method;
  }

  if (body.bankId !== undefined) {
    updates.bankId = body.bankId;
  }

  if (body.reference !== undefined) {
    updates.reference = body.reference;
  }

  if (body.notes !== undefined) {
    updates.notes = body.notes;
  }

  if (Object.keys(updates).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No fields to update');
  }

  updates.updatedAt = getISOTimestamp();
  updateRow(SHEETS.PAYMENTS, 'paymentId', paymentId, updates);

  // Recalculate FIFO if amount changed
  if (updates.amount !== undefined) {
    // This is simplified - in production you'd need to recalculate all dues
    applyCreditFIFO(payment.memberId);
  }

  // Write audit log
  writeAuditLog({
    action: 'Update',
    entityType: 'Payments',
    entityId: paymentId,
    beforeJson: beforeJson,
    afterJson: JSON.stringify(updates),
    changedFields: Object.keys(updates).join(',')
  });

  return successResponse({ paymentId: paymentId, updated: Object.keys(updates) });
}

function deletePaymentAPI(body) {
  const paymentId = body.paymentId;
  const reason = body.reason;

  if (!paymentId) {
    return errorResponse('VALIDATION_ERROR', 'Missing paymentId');
  }

  if (!reason) {
    return errorResponse('VALIDATION_ERROR', 'Deletion reason is required');
  }

  const payments = getAllPayments();
  const payment = payments.find(function(p) { return p.paymentId === paymentId && !p.isDeleted; });

  if (!payment) {
    return errorResponse('NOT_FOUND', 'Payment not found');
  }

  // Check cycle is open
  const cycle = getCycleById(payment.cycleId);
  if (!cycle || cycle.status !== 'Open') {
    return errorResponse('CYCLE_CLOSED', 'Cannot delete payment in closed cycle');
  }

  const beforeJson = JSON.stringify(payment);
  const now = getISOTimestamp();

  updateRow(SHEETS.PAYMENTS, 'paymentId', paymentId, {
    isDeleted: true,
    deletedAt: now,
    deletedReason: reason,
    updatedAt: now
  });

  // Write audit log
  writeAuditLog({
    action: 'Delete',
    entityType: 'Payments',
    entityId: paymentId,
    beforeJson: beforeJson,
    notes: reason
  });

  return successResponse({ paymentId: paymentId, deleted: true });
}

// ============================================
// EXPENSES API
// ============================================

function getExpensesAPI(params) {
  let expenses = getAllExpenses().filter(function(e) { return !e.isDeleted; });
  const cycles = getAllCycles();
  const categories = getSheetData(SHEETS.CATEGORIES);
  const members = getAllMembers();
  const banks = getSheetData(SHEETS.BANKS);

  if (params.cycleId) {
    expenses = expenses.filter(function(e) { return e.cycleId === params.cycleId; });
  }

  if (params.type) {
    expenses = expenses.filter(function(e) { return e.type === params.type; });
  }

  if (params.categoryId) {
    expenses = expenses.filter(function(e) { return e.categoryId === params.categoryId; });
  }

  let total = 0;
  const distributedMap = {};

  const result = expenses.map(function(e) {
    const cycle = cycles.find(function(c) { return c.cycleId === e.cycleId; });
    const category = categories.find(function(c) { return c.categoryId === e.categoryId; });
    const member = e.memberId ? members.find(function(m) { return m.memberId === e.memberId; }) : null;
    const bank = e.bankId ? banks.find(function(b) { return b.bankId === e.bankId; }) : null;
    const amount = parseFloat(e.amount || 0);
    total += amount;

    // Calculate distributed view
    if (e.distributeMonths && e.distributeMonths > 1) {
      const distributed = calculateDistributedExpense(e);
      distributed.forEach(function(d) {
        if (!distributedMap[d.cycleName]) {
          distributedMap[d.cycleName] = 0;
        }
        distributedMap[d.cycleName] += d.amount;
      });
    } else {
      const cycleName = cycle ? cycle.cycleName : 'Unknown';
      if (!distributedMap[cycleName]) {
        distributedMap[cycleName] = 0;
      }
      distributedMap[cycleName] += amount;
    }

    return {
      expenseId: e.expenseId,
      cycleId: e.cycleId,
      cycleName: cycle ? cycle.cycleName : null,
      categoryId: e.categoryId,
      categoryName: category ? category.name : null,
      type: e.type,
      memberId: e.memberId || null,
      memberName: member ? member.displayName : null,
      amount: amount,
      operationDate: e.operationDate,
      description: e.description || '',
      method: e.method,
      bankId: e.bankId || null,
      bankName: bank ? bank.name : null,
      distributeMonths: e.distributeMonths || 1,
      notes: e.notes || '',
      createdAt: e.createdAt
    };
  });

  // Convert distributed map to array
  const distributedView = Object.keys(distributedMap).map(function(cycleName) {
    return {
      cycleName: cycleName,
      distributedAmount: roundToTwo(distributedMap[cycleName])
    };
  });

  return successResponse({
    expenses: result,
    total: roundToTwo(total),
    distributedView: distributedView
  });
}

function createExpenseAPI(body) {
  const categoryId = body.categoryId;
  const type = body.type || 'General';
  const amount = parseFloat(body.amount);
  const operationDate = body.operationDate || getTodaySaudi();
  const method = body.method || 'Cash';

  if (!categoryId) {
    return errorResponse('VALIDATION_ERROR', 'Missing categoryId');
  }

  if (!amount || amount <= 0) {
    return errorResponse('INVALID_AMOUNT', 'Amount must be positive');
  }

  // Validate date
  const dateCheck = validateDateNotBeforeStart(operationDate);
  if (!dateCheck.valid) {
    return errorResponse('INVALID_DATE', dateCheck.error);
  }

  const cycleCheck = validateDateInOpenCycle(operationDate);
  if (!cycleCheck.valid) {
    return errorResponse('INVALID_DATE', cycleCheck.error);
  }

  // Validate member for Member Purchase
  let memberId = '';
  if (type === 'Member Purchase') {
    if (!body.memberId) {
      return errorResponse('VALIDATION_ERROR', 'Member Purchase requires memberId');
    }
    const member = getMemberById(body.memberId);
    if (!member) {
      return errorResponse('NOT_FOUND', 'Member not found');
    }
    memberId = body.memberId;
  }

  const now = getISOTimestamp();
  const expenseId = generateUUID();

  appendRow(SHEETS.EXPENSES, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    expenseId: expenseId,
    cycleId: cycleCheck.cycleId,
    categoryId: categoryId,
    type: type,
    memberId: memberId,
    amount: roundToTwo(amount),
    operationDate: operationDate,
    description: body.description || '',
    method: method,
    bankId: body.bankId || '',
    distributeMonths: body.distributeMonths || 1,
    recurringExpenseId: body.recurringExpenseId || '',
    notes: body.notes || '',
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
    deletedAt: '',
    deletedReason: ''
  });

  // Write audit log
  writeAuditLog({
    action: 'Create',
    entityType: 'Expenses',
    entityId: expenseId,
    afterJson: JSON.stringify({ expenseId, type, amount, operationDate }),
    notes: type === 'Member Purchase' ? 'Member purchase creates pending credit' : 'Expense recorded'
  });

  return successResponse({
    expenseId: expenseId,
    cycleId: cycleCheck.cycleId,
    pendingCreditCreated: type === 'Member Purchase' ? amount : 0
  });
}

function updateExpenseAPI(body) {
  const expenseId = body.expenseId;
  if (!expenseId) {
    return errorResponse('VALIDATION_ERROR', 'Missing expenseId');
  }

  const expenses = getAllExpenses();
  const expense = expenses.find(function(e) { return e.expenseId === expenseId && !e.isDeleted; });

  if (!expense) {
    return errorResponse('NOT_FOUND', 'Expense not found');
  }

  // Check cycle is open
  const cycle = getCycleById(expense.cycleId);
  if (!cycle || cycle.status !== 'Open') {
    return errorResponse('CYCLE_CLOSED', 'Cannot edit expense in closed cycle');
  }

  const beforeJson = JSON.stringify(expense);
  const updates = {};

  if (body.amount !== undefined) {
    updates.amount = roundToTwo(parseFloat(body.amount));
  }

  if (body.operationDate !== undefined) {
    const cycleCheck = validateDateInOpenCycle(body.operationDate);
    if (!cycleCheck.valid) {
      return errorResponse('INVALID_DATE', cycleCheck.error);
    }
    updates.operationDate = body.operationDate;
    updates.cycleId = cycleCheck.cycleId;
  }

  if (body.description !== undefined) {
    updates.description = body.description;
  }

  if (body.categoryId !== undefined) {
    updates.categoryId = body.categoryId;
  }

  if (body.method !== undefined) {
    updates.method = body.method;
  }

  if (body.bankId !== undefined) {
    updates.bankId = body.bankId;
  }

  if (body.distributeMonths !== undefined) {
    updates.distributeMonths = body.distributeMonths;
  }

  if (body.notes !== undefined) {
    updates.notes = body.notes;
  }

  if (Object.keys(updates).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No fields to update');
  }

  updates.updatedAt = getISOTimestamp();
  updateRow(SHEETS.EXPENSES, 'expenseId', expenseId, updates);

  // Write audit log
  writeAuditLog({
    action: 'Update',
    entityType: 'Expenses',
    entityId: expenseId,
    beforeJson: beforeJson,
    afterJson: JSON.stringify(updates),
    changedFields: Object.keys(updates).join(',')
  });

  return successResponse({ expenseId: expenseId, updated: Object.keys(updates) });
}

function deleteExpenseAPI(body) {
  const expenseId = body.expenseId;
  const reason = body.reason;

  if (!expenseId) {
    return errorResponse('VALIDATION_ERROR', 'Missing expenseId');
  }

  if (!reason) {
    return errorResponse('VALIDATION_ERROR', 'Deletion reason is required');
  }

  const expenses = getAllExpenses();
  const expense = expenses.find(function(e) { return e.expenseId === expenseId && !e.isDeleted; });

  if (!expense) {
    return errorResponse('NOT_FOUND', 'Expense not found');
  }

  // Check cycle is open
  const cycle = getCycleById(expense.cycleId);
  if (!cycle || cycle.status !== 'Open') {
    return errorResponse('CYCLE_CLOSED', 'Cannot delete expense in closed cycle');
  }

  const beforeJson = JSON.stringify(expense);
  const now = getISOTimestamp();

  updateRow(SHEETS.EXPENSES, 'expenseId', expenseId, {
    isDeleted: true,
    deletedAt: now,
    deletedReason: reason,
    updatedAt: now
  });

  // Write audit log
  writeAuditLog({
    action: 'Delete',
    entityType: 'Expenses',
    entityId: expenseId,
    beforeJson: beforeJson,
    notes: reason
  });

  return successResponse({ expenseId: expenseId, deleted: true });
}

// ============================================
// RECURRING EXPENSES API
// ============================================

function getRecurringExpensesAPI(params) {
  let recurring = getSheetData(SHEETS.RECURRING_EXPENSES).filter(function(r) { return !r.isDeleted; });
  const categories = getSheetData(SHEETS.CATEGORIES);
  const cycles = getAllCycles();
  const currentCycle = getCurrentOpenCycle();

  // Check what's paid this cycle
  const thisExpenses = currentCycle ? getExpensesForCycle(currentCycle.cycleId) : [];

  const result = recurring.map(function(r) {
    const category = categories.find(function(c) { return c.categoryId === r.categoryId; });
    const lastPaidCycle = r.lastPaidCycleId ?
      cycles.find(function(c) { return c.cycleId === r.lastPaidCycleId; }) : null;

    const isPaidThisCycle = thisExpenses.some(function(e) {
      return e.recurringExpenseId === r.recurringId && !e.isDeleted;
    });

    return {
      recurringId: r.recurringId,
      categoryId: r.categoryId,
      categoryName: category ? category.name : null,
      description: r.description || '',
      expectedAmount: parseFloat(r.expectedAmount || 0),
      frequency: r.frequency,
      dayOfMonth: r.dayOfMonth || 1,
      isActive: r.isActive !== false,
      lastPaidCycleId: r.lastPaidCycleId || null,
      lastPaidCycleName: lastPaidCycle ? lastPaidCycle.cycleName : null,
      isPaidThisCycle: isPaidThisCycle
    };
  });

  return successResponse({ recurringExpenses: result });
}

function createRecurringAPI(body) {
  const categoryId = body.categoryId;
  const description = body.description;
  const expectedAmount = parseFloat(body.expectedAmount);
  const frequency = body.frequency || 'Monthly';

  if (!categoryId) {
    return errorResponse('VALIDATION_ERROR', 'Missing categoryId');
  }

  if (!expectedAmount || expectedAmount <= 0) {
    return errorResponse('INVALID_AMOUNT', 'Expected amount must be positive');
  }

  const now = getISOTimestamp();
  const recurringId = generateUUID();

  appendRow(SHEETS.RECURRING_EXPENSES, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    recurringId: recurringId,
    categoryId: categoryId,
    description: description || '',
    expectedAmount: roundToTwo(expectedAmount),
    frequency: frequency,
    dayOfMonth: body.dayOfMonth || 1,
    isActive: true,
    lastPaidCycleId: '',
    notes: body.notes || '',
    createdAt: now,
    updatedAt: now,
    isDeleted: false
  });

  return successResponse({ recurringId: recurringId });
}

function updateRecurringAPI(body) {
  const recurringId = body.recurringId;
  if (!recurringId) {
    return errorResponse('VALIDATION_ERROR', 'Missing recurringId');
  }

  const recurring = getSheetData(SHEETS.RECURRING_EXPENSES);
  const rec = recurring.find(function(r) { return r.recurringId === recurringId && !r.isDeleted; });

  if (!rec) {
    return errorResponse('NOT_FOUND', 'Recurring expense not found');
  }

  const updates = {};

  if (body.categoryId !== undefined) updates.categoryId = body.categoryId;
  if (body.description !== undefined) updates.description = body.description;
  if (body.expectedAmount !== undefined) updates.expectedAmount = roundToTwo(parseFloat(body.expectedAmount));
  if (body.frequency !== undefined) updates.frequency = body.frequency;
  if (body.dayOfMonth !== undefined) updates.dayOfMonth = body.dayOfMonth;
  if (body.isActive !== undefined) updates.isActive = body.isActive;
  if (body.notes !== undefined) updates.notes = body.notes;

  if (Object.keys(updates).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No fields to update');
  }

  updates.updatedAt = getISOTimestamp();
  updateRow(SHEETS.RECURRING_EXPENSES, 'recurringId', recurringId, updates);

  return successResponse({ recurringId: recurringId, updated: Object.keys(updates) });
}

function deleteRecurringAPI(body) {
  const recurringId = body.recurringId;
  if (!recurringId) {
    return errorResponse('VALIDATION_ERROR', 'Missing recurringId');
  }

  const recurring = getSheetData(SHEETS.RECURRING_EXPENSES);
  const rec = recurring.find(function(r) { return r.recurringId === recurringId && !r.isDeleted; });

  if (!rec) {
    return errorResponse('NOT_FOUND', 'Recurring expense not found');
  }

  updateRow(SHEETS.RECURRING_EXPENSES, 'recurringId', recurringId, {
    isDeleted: true,
    updatedAt: getISOTimestamp()
  });

  return successResponse({ recurringId: recurringId, deleted: true });
}

function payRecurringAPI(body) {
  const recurringId = body.recurringId;
  const actualAmount = parseFloat(body.actualAmount);
  const operationDate = body.operationDate || getTodaySaudi();
  const method = body.method || 'Cash';

  if (!recurringId) {
    return errorResponse('VALIDATION_ERROR', 'Missing recurringId');
  }

  const recurring = getSheetData(SHEETS.RECURRING_EXPENSES);
  const rec = recurring.find(function(r) { return r.recurringId === recurringId && !r.isDeleted; });

  if (!rec) {
    return errorResponse('NOT_FOUND', 'Recurring expense not found');
  }

  // Create the expense
  const expenseResult = createExpenseAPI({
    categoryId: rec.categoryId,
    type: 'General',
    amount: actualAmount || rec.expectedAmount,
    operationDate: operationDate,
    description: rec.description,
    method: method,
    bankId: body.bankId || '',
    recurringExpenseId: recurringId,
    notes: 'From recurring expense'
  });

  if (!expenseResult.success) {
    return expenseResult;
  }

  // Update last paid cycle
  const currentCycle = getCurrentOpenCycle();
  updateRow(SHEETS.RECURRING_EXPENSES, 'recurringId', recurringId, {
    lastPaidCycleId: currentCycle.cycleId,
    updatedAt: getISOTimestamp()
  });

  return successResponse({
    recurringId: recurringId,
    expenseId: expenseResult.data.expenseId,
    cycleId: expenseResult.data.cycleId
  });
}

// ============================================
// ADJUSTMENTS API
// ============================================

function getAdjustmentsAPI(params) {
  let adjustments = getSheetData(SHEETS.ADJUSTMENTS).filter(function(a) { return !a.isDeleted; });
  const cycles = getAllCycles();
  const members = getAllMembers();

  if (params.cycleId) {
    adjustments = adjustments.filter(function(a) { return a.cycleId === params.cycleId; });
  }

  if (params.memberId) {
    adjustments = adjustments.filter(function(a) { return a.memberId === params.memberId; });
  }

  if (params.type) {
    adjustments = adjustments.filter(function(a) { return a.type === params.type; });
  }

  let memberTotal = 0;
  let fundTotal = 0;

  const result = adjustments.map(function(a) {
    const cycle = cycles.find(function(c) { return c.cycleId === a.cycleId; });
    const member = a.memberId ? members.find(function(m) { return m.memberId === a.memberId; }) : null;
    const refCycle = a.referenceCycleId ?
      cycles.find(function(c) { return c.cycleId === a.referenceCycleId; }) : null;
    const amount = parseFloat(a.amount || 0);

    if (a.type === 'Member') {
      memberTotal += amount;
    } else {
      fundTotal += amount;
    }

    return {
      adjustmentId: a.adjustmentId,
      cycleId: a.cycleId,
      cycleName: cycle ? cycle.cycleName : null,
      memberId: a.memberId || null,
      memberName: member ? member.displayName : null,
      type: a.type,
      amount: amount,
      operationDate: a.operationDate,
      reason: a.reason,
      referenceCycleId: a.referenceCycleId || null,
      referenceCycleName: refCycle ? refCycle.cycleName : null,
      referenceType: a.referenceType || null,
      referenceId: a.referenceId || null,
      createdAt: a.createdAt
    };
  });

  return successResponse({
    adjustments: result,
    summary: {
      memberAdjustments: roundToTwo(memberTotal),
      fundAdjustments: roundToTwo(fundTotal),
      total: roundToTwo(memberTotal + fundTotal)
    }
  });
}

function createAdjustmentAPI(body) {
  const type = body.type || 'Member';
  const amount = parseFloat(body.amount);
  const reason = body.reason;
  const operationDate = body.operationDate || getTodaySaudi();

  if (!reason) {
    return errorResponse('VALIDATION_ERROR', 'Reason is required for adjustments');
  }

  if (amount === 0) {
    return errorResponse('INVALID_AMOUNT', 'Amount cannot be zero');
  }

  // Validate date
  const cycleCheck = validateDateInOpenCycle(operationDate);
  if (!cycleCheck.valid) {
    return errorResponse('INVALID_DATE', cycleCheck.error);
  }

  // Validate member for Member type
  if (type === 'Member' && !body.memberId) {
    return errorResponse('VALIDATION_ERROR', 'Member adjustment requires memberId');
  }

  if (body.memberId) {
    const member = getMemberById(body.memberId);
    if (!member) {
      return errorResponse('NOT_FOUND', 'Member not found');
    }
  }

  const now = getISOTimestamp();
  const adjustmentId = generateUUID();

  appendRow(SHEETS.ADJUSTMENTS, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    adjustmentId: adjustmentId,
    cycleId: cycleCheck.cycleId,
    memberId: body.memberId || '',
    type: type,
    amount: roundToTwo(amount),
    operationDate: operationDate,
    reason: reason,
    referenceCycleId: body.referenceCycleId || '',
    referenceType: body.referenceType || '',
    referenceId: body.referenceId || '',
    createdAt: now,
    createdBy: 'admin',
    isDeleted: false
  });

  // Apply FIFO if member adjustment
  if (body.memberId) {
    applyCreditFIFO(body.memberId);
  }

  // Write audit log
  writeAuditLog({
    action: 'Create',
    entityType: 'Adjustments',
    entityId: adjustmentId,
    afterJson: JSON.stringify({ adjustmentId, type, amount, reason }),
    notes: 'Adjustment created'
  });

  return successResponse({
    adjustmentId: adjustmentId,
    cycleId: cycleCheck.cycleId
  });
}

function deleteAdjustmentAPI(body) {
  const adjustmentId = body.adjustmentId;
  const reason = body.reason;

  if (!adjustmentId) {
    return errorResponse('VALIDATION_ERROR', 'Missing adjustmentId');
  }

  const adjustments = getSheetData(SHEETS.ADJUSTMENTS);
  const adjustment = adjustments.find(function(a) {
    return a.adjustmentId === adjustmentId && !a.isDeleted;
  });

  if (!adjustment) {
    return errorResponse('NOT_FOUND', 'Adjustment not found');
  }

  // Check cycle is open
  const cycle = getCycleById(adjustment.cycleId);
  if (!cycle || cycle.status !== 'Open') {
    return errorResponse('CYCLE_CLOSED', 'Cannot delete adjustment in closed cycle');
  }

  const beforeJson = JSON.stringify(adjustment);

  updateRow(SHEETS.ADJUSTMENTS, 'adjustmentId', adjustmentId, {
    isDeleted: true
  });

  // Write audit log
  writeAuditLog({
    action: 'Delete',
    entityType: 'Adjustments',
    entityId: adjustmentId,
    beforeJson: beforeJson,
    notes: reason || 'Adjustment deleted'
  });

  return successResponse({ adjustmentId: adjustmentId, deleted: true });
}

// ============================================
// SETTLEMENTS API
// ============================================

function getSettlementsAPI(params) {
  let settlements = getSheetData(SHEETS.SETTLEMENTS).filter(function(s) { return !s.isDeleted; });
  const cycles = getAllCycles();
  const members = getAllMembers();

  if (params.cycleId) {
    settlements = settlements.filter(function(s) { return s.cycleId === params.cycleId; });
  }

  if (params.memberId) {
    settlements = settlements.filter(function(s) { return s.memberId === params.memberId; });
  }

  let total = 0;

  const result = settlements.map(function(s) {
    const cycle = cycles.find(function(c) { return c.cycleId === s.cycleId; });
    const member = members.find(function(m) { return m.memberId === s.memberId; });
    const amount = parseFloat(s.amount || 0);
    total += amount;

    return {
      settlementId: s.settlementId,
      cycleId: s.cycleId,
      cycleName: cycle ? cycle.cycleName : null,
      memberId: s.memberId,
      memberName: member ? member.displayName : null,
      amount: amount,
      operationDate: s.operationDate,
      isPartial: s.isPartial === true || s.isPartial === 'true',
      remainingCredit: parseFloat(s.remainingCredit || 0),
      notes: s.notes || ''
    };
  });

  return successResponse({
    settlements: result,
    totalSettled: roundToTwo(total)
  });
}

function createSettlementAPI(body) {
  const memberId = body.memberId;
  const amount = parseFloat(body.amount);
  const operationDate = body.operationDate || getTodaySaudi();

  if (!memberId) {
    return errorResponse('VALIDATION_ERROR', 'Missing memberId');
  }

  if (!amount || amount <= 0) {
    return errorResponse('INVALID_AMOUNT', 'Amount must be positive');
  }

  const member = getMemberById(memberId);
  if (!member) {
    return errorResponse('NOT_FOUND', 'Member not found');
  }

  if (member.status !== 'Pending Settlement') {
    return errorResponse('VALIDATION_ERROR', 'Member is not pending settlement');
  }

  // Check remaining credit
  const remaining = calculateRemainingSettlement(memberId);
  if (remaining <= 0) {
    return errorResponse('VALIDATION_ERROR', 'No credit remaining to settle');
  }

  // Validate date
  const cycleCheck = validateDateInOpenCycle(operationDate);
  if (!cycleCheck.valid) {
    return errorResponse('INVALID_DATE', cycleCheck.error);
  }

  const now = getISOTimestamp();
  const settlementId = generateUUID();
  const isPartial = amount < remaining;
  const remainingAfter = roundToTwo(remaining - amount);

  appendRow(SHEETS.SETTLEMENTS, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settlementId: settlementId,
    cycleId: cycleCheck.cycleId,
    memberId: memberId,
    amount: roundToTwo(amount),
    operationDate: operationDate,
    isPartial: isPartial,
    remainingCredit: remainingAfter,
    notes: body.notes || '',
    createdAt: now,
    updatedAt: now,
    isDeleted: false
  });

  // Update member status if fully settled
  if (remainingAfter <= 0) {
    updateRow(SHEETS.MEMBERS, 'memberId', memberId, {
      status: 'Left',
      updatedAt: now
    });
  }

  // Write audit log
  writeAuditLog({
    action: 'Create',
    entityType: 'Settlements',
    entityId: settlementId,
    afterJson: JSON.stringify({ settlementId, memberId, amount, isPartial }),
    notes: isPartial ? 'Partial settlement' : 'Full settlement'
  });

  return successResponse({
    settlementId: settlementId,
    isPartial: isPartial,
    remainingCredit: remainingAfter,
    memberStatus: remainingAfter <= 0 ? 'Left' : 'Pending Settlement'
  });
}

function deleteSettlementAPI(body) {
  const settlementId = body.settlementId;
  const reason = body.reason;

  if (!settlementId) {
    return errorResponse('VALIDATION_ERROR', 'Missing settlementId');
  }

  const settlements = getSheetData(SHEETS.SETTLEMENTS);
  const settlement = settlements.find(function(s) {
    return s.settlementId === settlementId && !s.isDeleted;
  });

  if (!settlement) {
    return errorResponse('NOT_FOUND', 'Settlement not found');
  }

  // Check cycle is open
  const cycle = getCycleById(settlement.cycleId);
  if (!cycle || cycle.status !== 'Open') {
    return errorResponse('CYCLE_CLOSED', 'Cannot delete settlement in closed cycle');
  }

  const beforeJson = JSON.stringify(settlement);
  const now = getISOTimestamp();

  updateRow(SHEETS.SETTLEMENTS, 'settlementId', settlementId, {
    isDeleted: true,
    updatedAt: now
  });

  // Restore member to Pending Settlement if needed
  const member = getMemberById(settlement.memberId);
  if (member && member.status === 'Left') {
    const remaining = calculateRemainingSettlement(settlement.memberId);
    if (remaining > 0) {
      updateRow(SHEETS.MEMBERS, 'memberId', settlement.memberId, {
        status: 'Pending Settlement',
        updatedAt: now
      });
    }
  }

  // Write audit log
  writeAuditLog({
    action: 'Delete',
    entityType: 'Settlements',
    entityId: settlementId,
    beforeJson: beforeJson,
    notes: reason || 'Settlement deleted'
  });

  return successResponse({ settlementId: settlementId, deleted: true });
}

// ============================================
// BANKS API
// ============================================

function getBanksAPI() {
  const banks = getSheetData(SHEETS.BANKS).filter(function(b) { return b.isActive !== false; });
  banks.sort(function(a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });

  return successResponse({
    banks: banks.map(function(b) {
      return {
        bankId: b.bankId,
        name: b.name,
        isActive: b.isActive !== false
      };
    })
  });
}

// ============================================
// CATEGORIES API
// ============================================

function getCategoriesAPI() {
  const categories = getSheetData(SHEETS.CATEGORIES).filter(function(c) { return c.isActive !== false; });
  categories.sort(function(a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });

  return successResponse({
    categories: categories.map(function(c) {
      return {
        categoryId: c.categoryId,
        name: c.name,
        isActive: c.isActive !== false
      };
    })
  });
}

// ============================================
// AUDIT LOG API
// ============================================

function getAuditLogAPI(params) {
  let logs = getSheetData(SHEETS.AUDIT_LOG);

  if (params.entityType) {
    logs = logs.filter(function(l) { return l.entityType === params.entityType; });
  }

  if (params.entityId) {
    logs = logs.filter(function(l) { return l.entityId === params.entityId; });
  }

  if (params.action) {
    logs = logs.filter(function(l) { return l.action === params.action; });
  }

  // Sort by timestamp descending
  logs.sort(function(a, b) { return b.timestamp.localeCompare(a.timestamp); });

  // Apply limit
  const limit = parseInt(params.limit || 100, 10);
  logs = logs.slice(0, limit);

  return successResponse({
    logs: logs.map(function(l) {
      return {
        logId: l.logId,
        timestamp: l.timestamp,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        beforeJson: l.beforeJson || null,
        afterJson: l.afterJson || null,
        changedFields: l.changedFields || '',
        adminUser: l.adminUser || 'admin',
        notes: l.notes || ''
      };
    })
  });
}

/**
 * Write an audit log entry
 */
function writeAuditLog(data) {
  const now = getISOTimestamp();

  appendRow(SHEETS.AUDIT_LOG, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    logId: generateUUID(),
    timestamp: now,
    action: data.action || 'Unknown',
    entityType: data.entityType || '',
    entityId: data.entityId || '',
    beforeJson: data.beforeJson || '',
    afterJson: data.afterJson || '',
    changedFields: data.changedFields || '',
    adminUser: data.adminUser || 'admin',
    ipAddress: data.ipAddress || '',
    notes: data.notes || ''
  });
}

// ============================================
// DASHBOARD API
// ============================================

function getDashboardAPI() {
  const currentCycle = getCurrentOpenCycle();
  if (!currentCycle) {
    return errorResponse('NOT_FOUND', 'No open cycle');
  }

  const today = getTodaySaudi();
  const endDate = parseDate(currentCycle.endDate);
  const todayDate = parseDate(today);
  const daysRemaining = Math.ceil((endDate - todayDate) / (1000 * 60 * 60 * 24));

  // Fund status
  const fundCash = calculateFundCash();
  const settings = getSettings();

  // Member counts
  const allMembers = getAllMembers();
  const activeCount = allMembers.filter(function(m) { return m.status === 'Active'; }).length;
  const leftCount = allMembers.filter(function(m) { return m.status === 'Left'; }).length;
  const pendingCount = allMembers.filter(function(m) { return m.status === 'Pending Settlement'; }).length;

  // Current cycle dues summary
  const cycleDues = getDuesForCycle(currentCycle.cycleId);
  let totalDue = 0;
  let totalPaid = 0;
  let totalCredit = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  cycleDues.forEach(function(d) {
    totalDue += parseFloat(d.amount || 0);
    totalPaid += parseFloat(d.paidAmount || 0);
    totalCredit += parseFloat(d.creditApplied || 0);

    if (d.status === 'Paid' || d.status === 'Paid by Credit') {
      paidCount++;
    } else if (d.status === 'Partial') {
      partialCount++;
    } else {
      unpaidCount++;
    }
  });

  // Member balances for dashboard
  const memberBalances = allMembers
    .filter(function(m) { return m.status === 'Active'; })
    .map(function(m) {
      const info = getMemberBalanceInfo(m.memberId);
      return {
        memberId: m.memberId,
        displayName: m.displayName,
        effectiveBalance: info ? info.effectiveBalance : 0,
        pendingCredit: info ? info.pendingCredit : 0,
        currentCycleStatus: info && info.currentCycleDue ? info.currentCycleDue.status : 'N/A'
      };
    });

  // Pending settlements
  const pendingSettlementAmount = allMembers
    .filter(function(m) { return m.status === 'Pending Settlement'; })
    .reduce(function(sum, m) {
      return sum + calculateRemainingSettlement(m.memberId);
    }, 0);

  return successResponse({
    currentCycle: {
      cycleId: currentCycle.cycleId,
      cycleName: currentCycle.cycleName,
      startDate: currentCycle.startDate,
      endDate: currentCycle.endDate,
      status: currentCycle.status,
      daysRemaining: Math.max(0, daysRemaining)
    },
    fundStatus: {
      currentCash: roundToTwo(fundCash),
      openingBalance: parseFloat(settings.openingCashBalance || 0),
      isNegative: fundCash < 0,
      pendingSettlements: roundToTwo(pendingSettlementAmount)
    },
    memberStatus: {
      totalActive: activeCount,
      totalLeft: leftCount,
      pendingSettlement: pendingCount
    },
    currentCycleDues: {
      totalDue: roundToTwo(totalDue),
      totalPaid: roundToTwo(totalPaid),
      totalCreditApplied: roundToTwo(totalCredit),
      totalOutstanding: roundToTwo(totalDue - totalPaid - totalCredit),
      paidCount: paidCount,
      partialCount: partialCount,
      unpaidCount: unpaidCount
    },
    memberBalances: memberBalances
  });
}

// ============================================
// SNAPSHOT API
// ============================================

function getSnapshotAPI(params) {
  const startCycleName = params.startCycle || params.start;
  const endCycleName = params.endCycle || params.end;

  if (!startCycleName || !endCycleName) {
    return errorResponse('VALIDATION_ERROR', 'Start and end cycle names required');
  }

  const startCycle = getCycleByName(startCycleName);
  const endCycle = getCycleByName(endCycleName);

  if (!startCycle || !endCycle) {
    return errorResponse('NOT_FOUND', 'Cycle not found');
  }

  const allCycles = getAllCycles();
  const rangeCycles = allCycles.filter(function(c) {
    return c.startDate >= startCycle.startDate && c.startDate <= endCycle.startDate;
  });

  const cycleIds = rangeCycles.map(function(c) { return c.cycleId; });

  // Get all data for range
  const allDues = getAllDues().filter(function(d) { return cycleIds.indexOf(d.cycleId) >= 0; });
  const allPayments = getAllPayments().filter(function(p) {
    return cycleIds.indexOf(p.cycleId) >= 0 && !p.isDeleted;
  });
  const allExpenses = getAllExpenses().filter(function(e) {
    return cycleIds.indexOf(e.cycleId) >= 0 && !e.isDeleted;
  });
  const allAdjustments = getSheetData(SHEETS.ADJUSTMENTS).filter(function(a) {
    return cycleIds.indexOf(a.cycleId) >= 0 && !a.isDeleted;
  });
  const allSettlements = getSheetData(SHEETS.SETTLEMENTS).filter(function(s) {
    return cycleIds.indexOf(s.cycleId) >= 0 && !s.isDeleted;
  });

  // Calculate totals
  const totalDues = allDues.reduce(function(sum, d) { return sum + parseFloat(d.amount || 0); }, 0);
  const totalPayments = allPayments.reduce(function(sum, p) { return sum + parseFloat(p.amount || 0); }, 0);
  const totalCreditsApplied = allDues.reduce(function(sum, d) { return sum + parseFloat(d.creditApplied || 0); }, 0);
  const totalExpenses = allExpenses.reduce(function(sum, e) { return sum + parseFloat(e.amount || 0); }, 0);
  const totalAdjustments = allAdjustments.reduce(function(sum, a) { return sum + parseFloat(a.amount || 0); }, 0);
  const totalSettlements = allSettlements.reduce(function(sum, s) { return sum + parseFloat(s.amount || 0); }, 0);

  const settings = getSettings();
  const openingBalance = parseFloat(settings.openingCashBalance || 0);
  const netCash = totalPayments - totalExpenses - totalSettlements + totalAdjustments;

  return successResponse({
    generatedAt: getISOTimestamp(),
    range: {
      startCycle: startCycleName,
      endCycle: endCycleName
    },
    summary: {
      totalDues: roundToTwo(totalDues),
      totalPayments: roundToTwo(totalPayments),
      totalCreditsApplied: roundToTwo(totalCreditsApplied),
      totalExpenses: roundToTwo(totalExpenses),
      totalAdjustments: roundToTwo(totalAdjustments),
      totalSettlements: roundToTwo(totalSettlements),
      netCash: roundToTwo(netCash),
      openingBalance: openingBalance,
      closingBalance: roundToTwo(openingBalance + netCash)
    },
    cycles: rangeCycles,
    members: getAllMembers(),
    dues: allDues,
    payments: allPayments,
    expenses: allExpenses,
    adjustments: allAdjustments,
    settlements: allSettlements
  });
}
