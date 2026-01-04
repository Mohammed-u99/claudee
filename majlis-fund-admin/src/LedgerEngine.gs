/**
 * Majlis Session Fund Admin System
 * Ledger Engine - Cycles, Dues, Credits, FIFO
 *
 * This file handles:
 * - Cycle management (create, close, timeline)
 * - Dues generation
 * - Credit management (effective vs pending)
 * - FIFO credit application
 * - Balance calculations
 */

// ============================================
// ENGLISH MONTH NAMES (Fixed, no locale dependency)
// ============================================

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Get cycle name from end date (day 26 of the cycle month)
 * Cycle name is "Month YYYY" of the month where day 26 falls
 */
function getCycleNameFromEndDate(endDate) {
  const date = parseDate(endDate);
  const month = date.getMonth();
  const year = date.getFullYear();
  return MONTH_NAMES[month] + ' ' + year;
}

/**
 * Calculate cycle dates from cycle name
 * Returns { startDate, endDate }
 */
function getCycleDatesFromName(cycleName) {
  const parts = cycleName.split(' ');
  const monthName = parts[0];
  const year = parseInt(parts[1], 10);
  const month = MONTH_NAMES.indexOf(monthName);

  if (month === -1 || isNaN(year)) {
    throw new Error('Invalid cycle name: ' + cycleName);
  }

  // Start date is day 27 of previous month
  // End date is day 26 of this month
  let startMonth = month - 1;
  let startYear = year;
  if (startMonth < 0) {
    startMonth = 11;
    startYear = year - 1;
  }

  const startDate = formatDate(new Date(startYear, startMonth, 27));
  const endDate = formatDate(new Date(year, month, 26));

  return { startDate, endDate };
}

// ============================================
// CYCLE MANAGEMENT
// ============================================

/**
 * Get all cycles sorted by date
 */
function getAllCycles() {
  const cycles = getSheetData(SHEETS.CYCLES);
  return cycles.sort(function(a, b) {
    return a.startDate.localeCompare(b.startDate);
  });
}

/**
 * Get the current open cycle
 */
function getCurrentOpenCycle() {
  const cycles = getAllCycles();
  return cycles.find(function(c) { return c.status === 'Open'; });
}

/**
 * Get cycle by ID
 */
function getCycleById(cycleId) {
  const cycles = getAllCycles();
  return cycles.find(function(c) { return c.cycleId === cycleId; });
}

/**
 * Get cycle by name
 */
function getCycleByName(cycleName) {
  const cycles = getAllCycles();
  return cycles.find(function(c) { return c.cycleName === cycleName; });
}

/**
 * Get the cycle that contains a given date
 */
function getCycleForDate(dateStr) {
  const cycles = getAllCycles();
  const date = parseDate(dateStr);

  return cycles.find(function(c) {
    const start = parseDate(c.startDate);
    const end = parseDate(c.endDate);
    return date >= start && date <= end;
  });
}

/**
 * Generate continuous cycle timeline from September 2025 to current
 */
function generateCycleTimeline() {
  const today = getTodaySaudi();
  const todayDate = parseDate(today);

  // Start from September 2025
  let year = 2025;
  let month = 8; // September (0-indexed)

  const timeline = [];

  while (true) {
    const cycleName = MONTH_NAMES[month] + ' ' + year;
    const dates = getCycleDatesFromName(cycleName);

    // Check if this cycle's start date is in the future
    const startDate = parseDate(dates.startDate);
    if (startDate > todayDate) {
      break;
    }

    timeline.push({
      cycleName: cycleName,
      startDate: dates.startDate,
      endDate: dates.endDate
    });

    // Move to next month
    month++;
    if (month > 11) {
      month = 0;
      year++;
    }

    // Safety limit
    if (year > 2100) break;
  }

  return timeline;
}

/**
 * Ensure all cycles exist from September 2025 to current
 */
function ensureCyclesExist() {
  const timeline = generateCycleTimeline();
  const existingCycles = getAllCycles();
  const now = getISOTimestamp();

  timeline.forEach(function(cycleDef) {
    const exists = existingCycles.some(function(c) {
      return c.cycleName === cycleDef.cycleName;
    });

    if (!exists) {
      // Determine status based on current date
      const today = parseDate(getTodaySaudi());
      const endDate = parseDate(cycleDef.endDate);
      const status = today > endDate ? 'Closed' : 'Open';

      const cycleId = generateUUID();
      appendRow(SHEETS.CYCLES, {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        cycleId: cycleId,
        cycleName: cycleDef.cycleName,
        startDate: cycleDef.startDate,
        endDate: cycleDef.endDate,
        status: status,
        dueOverride: '',
        closedAt: status === 'Closed' ? now : '',
        createdAt: now,
        updatedAt: now
      });

      // If the cycle is open or just created, generate dues
      if (status === 'Open') {
        generateDuesForCycle(cycleId);
        updateSettings({ currentCycleId: cycleId });
      }

      Logger.log('Created missing cycle: ' + cycleDef.cycleName);
    }
  });
}

/**
 * Create the next cycle after a given cycle
 */
function createNextCycle(currentCycle) {
  // Parse current cycle name
  const parts = currentCycle.cycleName.split(' ');
  const monthName = parts[0];
  const year = parseInt(parts[1], 10);
  let month = MONTH_NAMES.indexOf(monthName);

  // Move to next month
  month++;
  let nextYear = year;
  if (month > 11) {
    month = 0;
    nextYear++;
  }

  const newCycleName = MONTH_NAMES[month] + ' ' + nextYear;
  const dates = getCycleDatesFromName(newCycleName);
  const now = getISOTimestamp();
  const cycleId = generateUUID();

  appendRow(SHEETS.CYCLES, {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    cycleId: cycleId,
    cycleName: newCycleName,
    startDate: dates.startDate,
    endDate: dates.endDate,
    status: 'Open',
    dueOverride: '',
    closedAt: '',
    createdAt: now,
    updatedAt: now
  });

  // Update settings
  updateSettings({ currentCycleId: cycleId });

  Logger.log('Created new cycle: ' + newCycleName);

  return {
    cycleId: cycleId,
    cycleName: newCycleName,
    startDate: dates.startDate,
    endDate: dates.endDate,
    status: 'Open'
  };
}

/**
 * Close a cycle (internal function)
 */
function closeCycleInternal(cycleId) {
  const now = getISOTimestamp();

  updateRow(SHEETS.CYCLES, 'cycleId', cycleId, {
    status: 'Closed',
    closedAt: now,
    updatedAt: now
  });

  Logger.log('Closed cycle: ' + cycleId);
}

/**
 * Check if manual close is allowed
 */
function isManualCloseAllowed(cycleId) {
  const cycle = getCycleById(cycleId);
  if (!cycle) return false;
  if (cycle.status === 'Closed') return false;

  // Check if today is >= day 27 and past the cycle end date
  const today = parseDate(getTodaySaudi());
  const endDate = parseDate(cycle.endDate);

  return today > endDate;
}

// ============================================
// DUES MANAGEMENT
// ============================================

/**
 * Get all dues
 */
function getAllDues() {
  return getSheetData(SHEETS.DUES);
}

/**
 * Get dues for a specific cycle
 */
function getDuesForCycle(cycleId) {
  const allDues = getAllDues();
  return allDues.filter(function(d) { return d.cycleId === cycleId; });
}

/**
 * Get dues for a specific member
 */
function getDuesForMember(memberId) {
  const allDues = getAllDues();
  return allDues.filter(function(d) { return d.memberId === memberId; });
}

/**
 * Get due for specific member and cycle
 */
function getDueForMemberCycle(memberId, cycleId) {
  const allDues = getAllDues();
  return allDues.find(function(d) {
    return d.memberId === memberId && d.cycleId === cycleId;
  });
}

/**
 * Generate dues for all active members in a cycle
 */
function generateDuesForCycle(cycleId) {
  const cycle = getCycleById(cycleId);
  if (!cycle) {
    throw new Error('Cycle not found: ' + cycleId);
  }

  const settings = getSettings();
  const dueAmount = cycle.dueOverride || settings.defaultDueAmount || 150;
  const members = getActiveMembers();
  const existingDues = getDuesForCycle(cycleId);
  const now = getISOTimestamp();

  let count = 0;

  members.forEach(function(member) {
    // Check if member should have dues for this cycle
    if (!isMemberActiveForCycle(member, cycle)) {
      return;
    }

    // Check if due already exists
    const exists = existingDues.some(function(d) {
      return d.memberId === member.memberId;
    });

    if (!exists) {
      appendRow(SHEETS.DUES, {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        dueId: generateUUID(),
        cycleId: cycleId,
        memberId: member.memberId,
        amount: dueAmount,
        paidAmount: 0,
        creditApplied: 0,
        status: 'Not Paid',
        createdAt: now,
        updatedAt: now
      });
      count++;
    }
  });

  Logger.log('Generated ' + count + ' dues for cycle: ' + cycle.cycleName);
  return count;
}

/**
 * Check if a member is active for a given cycle
 */
function isMemberActiveForCycle(member, cycle) {
  // Member must have joined by or before this cycle
  const joinCycle = getCycleById(member.joinCycleId);
  if (!joinCycle) return false;

  if (joinCycle.startDate > cycle.startDate) {
    return false; // Joined after this cycle started
  }

  // If member has left, check if this cycle is after their end cycle
  if (member.endCycleId && member.endCycleId !== '') {
    const endCycle = getCycleById(member.endCycleId);
    if (endCycle && endCycle.endDate < cycle.startDate) {
      return false; // Left before this cycle
    }
  }

  return true;
}

/**
 * Update due status based on payments and credits
 */
function updateDueStatus(dueId) {
  const allDues = getAllDues();
  const due = allDues.find(function(d) { return d.dueId === dueId; });
  if (!due) return;

  const totalPaid = roundToTwo(parseFloat(due.paidAmount || 0) + parseFloat(due.creditApplied || 0));
  const amount = parseFloat(due.amount || 0);

  let status = 'Not Paid';
  if (totalPaid >= amount) {
    if (parseFloat(due.creditApplied || 0) > 0 && parseFloat(due.paidAmount || 0) === 0) {
      status = 'Paid by Credit';
    } else if (parseFloat(due.creditApplied || 0) > 0) {
      status = 'Paid by Credit';
    } else {
      status = 'Paid';
    }
  } else if (totalPaid > 0) {
    status = 'Partial';
  }

  updateRow(SHEETS.DUES, 'dueId', dueId, {
    status: status,
    updatedAt: getISOTimestamp()
  });
}

// ============================================
// MEMBER MANAGEMENT
// ============================================

/**
 * Get all members
 */
function getAllMembers() {
  const members = getSheetData(SHEETS.MEMBERS);
  return members.filter(function(m) { return !m.isDeleted; });
}

/**
 * Get active members
 */
function getActiveMembers() {
  return getAllMembers().filter(function(m) {
    return m.status === 'Active';
  });
}

/**
 * Get member by ID
 */
function getMemberById(memberId) {
  const members = getAllMembers();
  return members.find(function(m) { return m.memberId === memberId; });
}

/**
 * Check if display name exists
 */
function displayNameExists(displayName, excludeMemberId) {
  const members = getSheetData(SHEETS.MEMBERS); // Include deleted for uniqueness check
  return members.some(function(m) {
    return m.displayName.toLowerCase() === displayName.toLowerCase() &&
           m.memberId !== excludeMemberId;
  });
}

// ============================================
// CREDIT MANAGEMENT
// ============================================

/**
 * Calculate effective credit for a member
 * Effective = overpayments + activated pending credits - credits consumed by dues
 */
function calculateEffectiveCredit(memberId) {
  const member = getMemberById(memberId);
  if (!member) return 0;

  const currentCycle = getCurrentOpenCycle();
  if (!currentCycle) return 0;

  // Get all payments for this member
  const payments = getPaymentsForMember(memberId);
  const activePayments = payments.filter(function(p) { return !p.isDeleted; });

  // Get all dues for this member
  const dues = getDuesForMember(memberId);

  // Calculate total paid
  let totalPaid = 0;
  activePayments.forEach(function(p) {
    totalPaid += parseFloat(p.amount || 0);
  });

  // Add activated credits from member purchases (expenses in previous cycles)
  const memberPurchaseCredits = calculateMemberPurchaseCredits(memberId, currentCycle);
  totalPaid += memberPurchaseCredits;

  // Add member adjustments
  const adjustments = getMemberAdjustments(memberId);
  adjustments.forEach(function(a) {
    if (!a.isDeleted) {
      totalPaid += parseFloat(a.amount || 0);
    }
  });

  // Calculate total dues
  let totalDues = 0;
  dues.forEach(function(d) {
    totalDues += parseFloat(d.amount || 0);
  });

  // Credit = paid - dues (positive means credit, negative means owes)
  return roundToTwo(totalPaid - totalDues);
}

/**
 * Calculate pending credit for a member (from member purchases in current cycle)
 */
function calculatePendingCredit(memberId) {
  const currentCycle = getCurrentOpenCycle();
  if (!currentCycle) return 0;

  const expenses = getSheetData(SHEETS.EXPENSES);
  let pending = 0;

  expenses.forEach(function(e) {
    if (e.type === 'Member Purchase' &&
        e.memberId === memberId &&
        e.cycleId === currentCycle.cycleId &&
        !e.isDeleted) {
      pending += parseFloat(e.amount || 0);
    }
  });

  return roundToTwo(pending);
}

/**
 * Calculate activated member purchase credits (from previous cycles)
 */
function calculateMemberPurchaseCredits(memberId, currentCycle) {
  const expenses = getSheetData(SHEETS.EXPENSES);
  const cycles = getAllCycles();
  let credit = 0;

  expenses.forEach(function(e) {
    if (e.type === 'Member Purchase' &&
        e.memberId === memberId &&
        !e.isDeleted) {
      // Check if expense is from a closed cycle (activated)
      const expenseCycle = cycles.find(function(c) { return c.cycleId === e.cycleId; });
      if (expenseCycle && expenseCycle.status === 'Closed') {
        credit += parseFloat(e.amount || 0);
      }
    }
  });

  return roundToTwo(credit);
}

/**
 * Activate pending credits when a cycle closes
 * (Credits from Member Purchases in the closed cycle become effective)
 */
function activatePendingCredits(newCycleId) {
  // This happens automatically in balance calculations
  // The calculateMemberPurchaseCredits function checks cycle status
  Logger.log('Pending credits activated for new cycle: ' + newCycleId);
}

// ============================================
// FIFO CREDIT APPLICATION
// ============================================

/**
 * Apply FIFO credit distribution after a payment
 * Returns array of dues that were updated
 */
function applyPaymentFIFO(memberId, paymentAmount) {
  const dues = getDuesForMember(memberId);
  const cycles = getAllCycles();

  // Sort dues by cycle start date (oldest first)
  dues.sort(function(a, b) {
    const cycleA = cycles.find(function(c) { return c.cycleId === a.cycleId; });
    const cycleB = cycles.find(function(c) { return c.cycleId === b.cycleId; });
    return cycleA.startDate.localeCompare(cycleB.startDate);
  });

  let remainingPayment = parseFloat(paymentAmount);
  const updatedDues = [];

  for (let i = 0; i < dues.length && remainingPayment > 0; i++) {
    const due = dues[i];
    const amount = parseFloat(due.amount || 0);
    const alreadyPaid = parseFloat(due.paidAmount || 0);
    const creditApplied = parseFloat(due.creditApplied || 0);
    const remaining = amount - alreadyPaid - creditApplied;

    if (remaining > 0) {
      const toApply = Math.min(remaining, remainingPayment);
      const newPaidAmount = roundToTwo(alreadyPaid + toApply);

      updateRow(SHEETS.DUES, 'dueId', due.dueId, {
        paidAmount: newPaidAmount,
        updatedAt: getISOTimestamp()
      });

      updateDueStatus(due.dueId);

      remainingPayment = roundToTwo(remainingPayment - toApply);
      updatedDues.push({
        dueId: due.dueId,
        previousPaid: alreadyPaid,
        newPaid: newPaidAmount,
        applied: toApply
      });
    }
  }

  // Any remaining payment becomes credit (handled in balance calculation)
  return {
    duesUpdated: updatedDues,
    creditGenerated: remainingPayment
  };
}

/**
 * Apply FIFO credit to unpaid dues
 * Called when credits are activated or adjustments made
 */
function applyCreditFIFO(memberId) {
  let credit = calculateEffectiveCredit(memberId);
  if (credit <= 0) return;

  const dues = getDuesForMember(memberId);
  const cycles = getAllCycles();

  // Sort dues by cycle start date (oldest first)
  dues.sort(function(a, b) {
    const cycleA = cycles.find(function(c) { return c.cycleId === a.cycleId; });
    const cycleB = cycles.find(function(c) { return c.cycleId === b.cycleId; });
    return cycleA.startDate.localeCompare(cycleB.startDate);
  });

  for (let i = 0; i < dues.length && credit > 0; i++) {
    const due = dues[i];
    const amount = parseFloat(due.amount || 0);
    const paidAmount = parseFloat(due.paidAmount || 0);
    const currentCredit = parseFloat(due.creditApplied || 0);
    const remaining = amount - paidAmount - currentCredit;

    if (remaining > 0) {
      const toApply = Math.min(remaining, credit);
      const newCreditApplied = roundToTwo(currentCredit + toApply);

      updateRow(SHEETS.DUES, 'dueId', due.dueId, {
        creditApplied: newCreditApplied,
        updatedAt: getISOTimestamp()
      });

      updateDueStatus(due.dueId);
      credit = roundToTwo(credit - toApply);
    }
  }
}

// ============================================
// PAYMENT MANAGEMENT
// ============================================

/**
 * Get all payments
 */
function getAllPayments() {
  return getSheetData(SHEETS.PAYMENTS);
}

/**
 * Get payments for a member
 */
function getPaymentsForMember(memberId) {
  const payments = getAllPayments();
  return payments.filter(function(p) {
    return p.memberId === memberId && !p.isDeleted;
  });
}

/**
 * Get payments for a cycle
 */
function getPaymentsForCycle(cycleId) {
  const payments = getAllPayments();
  return payments.filter(function(p) {
    return p.cycleId === cycleId && !p.isDeleted;
  });
}

// ============================================
// EXPENSE MANAGEMENT
// ============================================

/**
 * Get all expenses
 */
function getAllExpenses() {
  return getSheetData(SHEETS.EXPENSES);
}

/**
 * Get expenses for a cycle
 */
function getExpensesForCycle(cycleId) {
  const expenses = getAllExpenses();
  return expenses.filter(function(e) {
    return e.cycleId === cycleId && !e.isDeleted;
  });
}

/**
 * Calculate distributed expense view
 */
function calculateDistributedExpense(expense) {
  const months = parseInt(expense.distributeMonths || 1, 10);
  if (months <= 1) {
    return [{
      cycleName: getCycleById(expense.cycleId).cycleName,
      amount: parseFloat(expense.amount)
    }];
  }

  const amount = parseFloat(expense.amount);
  const perMonth = Math.floor(amount / months * 100) / 100;
  const remainder = roundToTwo(amount - (perMonth * months));

  const cycle = getCycleById(expense.cycleId);
  const result = [];

  // Parse cycle name to get starting point
  const parts = cycle.cycleName.split(' ');
  let month = MONTH_NAMES.indexOf(parts[0]);
  let year = parseInt(parts[1], 10);

  for (let i = 0; i < months; i++) {
    const cycleName = MONTH_NAMES[month] + ' ' + year;
    let monthAmount = perMonth;

    // Add remainder to first month
    if (i === 0) {
      monthAmount = roundToTwo(monthAmount + remainder);
    }

    result.push({
      cycleName: cycleName,
      amount: monthAmount
    });

    // Next month
    month++;
    if (month > 11) {
      month = 0;
      year++;
    }
  }

  return result;
}

// ============================================
// ADJUSTMENT MANAGEMENT
// ============================================

/**
 * Get adjustments for a member
 */
function getMemberAdjustments(memberId) {
  const adjustments = getSheetData(SHEETS.ADJUSTMENTS);
  return adjustments.filter(function(a) {
    return a.memberId === memberId && !a.isDeleted;
  });
}

// ============================================
// SETTLEMENT MANAGEMENT
// ============================================

/**
 * Get settlements for a member
 */
function getSettlementsForMember(memberId) {
  const settlements = getSheetData(SHEETS.SETTLEMENTS);
  return settlements.filter(function(s) {
    return s.memberId === memberId && !s.isDeleted;
  });
}

/**
 * Calculate remaining credit to settle
 */
function calculateRemainingSettlement(memberId) {
  const credit = calculateEffectiveCredit(memberId);
  if (credit >= 0) return 0; // No credit owed to member

  const settlements = getSettlementsForMember(memberId);
  let totalSettled = 0;

  settlements.forEach(function(s) {
    totalSettled += parseFloat(s.amount || 0);
  });

  return roundToTwo(Math.abs(credit) - totalSettled);
}

// ============================================
// BALANCE CALCULATIONS
// ============================================

/**
 * Calculate member's effective balance
 * Negative = owes money, Positive = has credit
 */
function calculateMemberBalance(memberId) {
  const dues = getDuesForMember(memberId);
  const payments = getPaymentsForMember(memberId);
  const adjustments = getMemberAdjustments(memberId);
  const cycles = getAllCycles();
  const currentCycle = getCurrentOpenCycle();

  // Calculate total dues
  let totalDues = 0;
  dues.forEach(function(d) {
    totalDues += parseFloat(d.amount || 0);
  });

  // Calculate total payments
  let totalPayments = 0;
  payments.forEach(function(p) {
    totalPayments += parseFloat(p.amount || 0);
  });

  // Calculate activated member purchase credits
  let activatedCredits = 0;
  const expenses = getSheetData(SHEETS.EXPENSES);
  expenses.forEach(function(e) {
    if (e.type === 'Member Purchase' &&
        e.memberId === memberId &&
        !e.isDeleted) {
      const expenseCycle = cycles.find(function(c) { return c.cycleId === e.cycleId; });
      if (expenseCycle && expenseCycle.status === 'Closed') {
        activatedCredits += parseFloat(e.amount || 0);
      }
    }
  });

  // Calculate member adjustments
  let totalAdjustments = 0;
  adjustments.forEach(function(a) {
    totalAdjustments += parseFloat(a.amount || 0);
  });

  // Effective balance = (payments + credits + adjustments) - dues
  return roundToTwo(totalPayments + activatedCredits + totalAdjustments - totalDues);
}

/**
 * Get comprehensive member balance info
 */
function getMemberBalanceInfo(memberId) {
  const member = getMemberById(memberId);
  if (!member) return null;

  const effectiveBalance = calculateMemberBalance(memberId);
  const pendingCredit = calculatePendingCredit(memberId);

  // Get current cycle due status
  const currentCycle = getCurrentOpenCycle();
  let currentCycleStatus = null;

  if (currentCycle) {
    const due = getDueForMemberCycle(memberId, currentCycle.cycleId);
    if (due) {
      currentCycleStatus = {
        dueId: due.dueId,
        amount: parseFloat(due.amount || 0),
        paidAmount: parseFloat(due.paidAmount || 0),
        creditApplied: parseFloat(due.creditApplied || 0),
        netDue: roundToTwo(parseFloat(due.amount || 0) - parseFloat(due.paidAmount || 0) - parseFloat(due.creditApplied || 0)),
        status: due.status
      };
    }
  }

  return {
    memberId: memberId,
    displayName: member.displayName,
    status: member.status,
    effectiveBalance: effectiveBalance,
    pendingCredit: pendingCredit,
    currentCycleDue: currentCycleStatus
  };
}

// ============================================
// FUND CASH CALCULATIONS
// ============================================

/**
 * Calculate total fund cash balance
 */
function calculateFundCash() {
  const settings = getSettings();
  const openingBalance = parseFloat(settings.openingCashBalance || 0);

  // Total payments received
  const payments = getAllPayments().filter(function(p) { return !p.isDeleted; });
  let totalPayments = 0;
  payments.forEach(function(p) {
    totalPayments += parseFloat(p.amount || 0);
  });

  // Total expenses (outflow)
  const expenses = getAllExpenses().filter(function(e) { return !e.isDeleted; });
  let totalExpenses = 0;
  expenses.forEach(function(e) {
    totalExpenses += parseFloat(e.amount || 0);
  });

  // Total settlements (outflow)
  const settlements = getSheetData(SHEETS.SETTLEMENTS).filter(function(s) { return !s.isDeleted; });
  let totalSettlements = 0;
  settlements.forEach(function(s) {
    totalSettlements += parseFloat(s.amount || 0);
  });

  // Fund adjustments (not member-linked)
  const adjustments = getSheetData(SHEETS.ADJUSTMENTS).filter(function(a) {
    return a.type === 'Fund' && !a.isDeleted;
  });
  let totalFundAdjustments = 0;
  adjustments.forEach(function(a) {
    totalFundAdjustments += parseFloat(a.amount || 0);
  });

  return roundToTwo(openingBalance + totalPayments - totalExpenses - totalSettlements + totalFundAdjustments);
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

/**
 * Round to 2 decimal places
 */
function roundToTwo(num) {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Validate date is within open cycle
 */
function validateDateInOpenCycle(dateStr) {
  const cycle = getCycleForDate(dateStr);
  if (!cycle) {
    return { valid: false, error: 'Date is outside any known cycle range' };
  }
  if (cycle.status !== 'Open') {
    return { valid: false, error: 'Date falls within closed cycle: ' + cycle.cycleName };
  }
  return { valid: true, cycleId: cycle.cycleId };
}

/**
 * Validate date is not before system start
 */
function validateDateNotBeforeStart(dateStr) {
  const settings = getSettings();
  const systemStart = settings.systemStartDate || '2025-08-27';

  if (dateStr < systemStart) {
    return { valid: false, error: 'Date cannot be before system start: ' + systemStart };
  }
  return { valid: true };
}
