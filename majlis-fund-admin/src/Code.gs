/**
 * Majlis Session Fund Admin System
 * Main Entry Point - Router, Auth, Locks
 *
 * This file handles:
 * - Web App routing (doGet, doPost)
 * - Authentication via shared secret
 * - Lock management for concurrent writes
 * - Error handling and response formatting
 */

// ============================================
// CONFIGURATION
// ============================================

/**
 * Get the spreadsheet ID from script properties
 * Set this in File > Project Settings > Script Properties
 */
function getSpreadsheetId() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('SPREADSHEET_ID') || '';
}

/**
 * Get the admin token from script properties
 */
function getAdminToken() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('ADMIN_TOKEN') || '';
}

/**
 * Get the spreadsheet instance
 */
function getSpreadsheet() {
  const id = getSpreadsheetId();
  if (!id) {
    throw new Error('SPREADSHEET_ID not configured in Script Properties');
  }
  return SpreadsheetApp.openById(id);
}

// ============================================
// TIMEZONE UTILITIES
// ============================================

const TIMEZONE = 'Asia/Riyadh';

/**
 * Get current date/time in Saudi Arabia timezone
 */
function getNowSaudi() {
  return new Date(Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss"));
}

/**
 * Get today's date string in YYYY-MM-DD format (Saudi timezone)
 */
function getTodaySaudi() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

/**
 * Get current day of month in Saudi timezone
 */
function getDayOfMonthSaudi() {
  return parseInt(Utilities.formatDate(new Date(), TIMEZONE, 'd'), 10);
}

/**
 * Parse a date string to Date object (assumes Saudi timezone context)
 */
function parseDate(dateStr) {
  if (!dateStr) return null;
  const parts = dateStr.split('-');
  return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
}

/**
 * Format date to YYYY-MM-DD
 */
function formatDate(date) {
  if (!date) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get ISO timestamp string
 */
function getISOTimestamp() {
  return new Date().toISOString();
}

// ============================================
// UUID GENERATION
// ============================================

/**
 * Generate a UUID v4
 */
function generateUUID() {
  return Utilities.getUuid();
}

// ============================================
// RESPONSE HELPERS
// ============================================

/**
 * Create a success response
 */
function successResponse(data) {
  return {
    success: true,
    data: data,
    error: null,
    timestamp: getISOTimestamp()
  };
}

/**
 * Create an error response
 */
function errorResponse(code, message) {
  return {
    success: false,
    data: null,
    error: {
      code: code,
      message: message
    },
    timestamp: getISOTimestamp()
  };
}

/**
 * Return JSON response for API calls
 */
function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================
// AUTHENTICATION
// ============================================

/**
 * Validate the authorization header
 */
function validateAuth(request) {
  // For GET requests, check parameter; for POST, check header simulation via parameter
  const authHeader = request.parameter.auth || request.parameter.Authorization;
  const expectedToken = getAdminToken();

  if (!expectedToken) {
    // If no token configured, allow access (initial setup)
    return true;
  }

  if (!authHeader) {
    return false;
  }

  // Support both "Bearer token" and plain "token" format
  const token = authHeader.replace(/^Bearer\s+/i, '');
  return token === expectedToken;
}

// ============================================
// LOCK MANAGEMENT
// ============================================

const LOCK_TIMEOUT_MS = 30000; // 30 seconds

/**
 * Execute a function with a lock
 */
function withLock(fn) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(LOCK_TIMEOUT_MS);
    return fn();
  } catch (e) {
    if (e.message.includes('lock')) {
      throw new Error('LOCK_TIMEOUT: Could not acquire lock. Please try again.');
    }
    throw e;
  } finally {
    lock.releaseLock();
  }
}

// ============================================
// WEB APP ENTRY POINTS
// ============================================

/**
 * Handle GET requests
 * - No action parameter: serve UI
 * - With action parameter: API call
 */
function doGet(e) {
  try {
    const action = e.parameter.action;

    // If no action, serve the UI
    if (!action) {
      return serveUI();
    }

    // API call - validate auth
    if (!validateAuth(e)) {
      return jsonResponse(errorResponse('AUTH_INVALID', 'Invalid or missing authorization'));
    }

    // Run catch-up before any API call
    runCatchUpIfNeeded();

    // Route to appropriate handler
    return jsonResponse(routeGetRequest(action, e.parameter));

  } catch (error) {
    Logger.log('doGet error: ' + error.message);
    return jsonResponse(errorResponse('INTERNAL_ERROR', error.message));
  }
}

/**
 * Handle POST requests (all are API calls)
 */
function doPost(e) {
  try {
    // Validate auth
    if (!validateAuth(e)) {
      return jsonResponse(errorResponse('AUTH_INVALID', 'Invalid or missing authorization'));
    }

    // Parse request body
    let body = {};
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseError) {
      return jsonResponse(errorResponse('VALIDATION_ERROR', 'Invalid JSON in request body'));
    }

    const action = body.action || e.parameter.action;
    if (!action) {
      return jsonResponse(errorResponse('VALIDATION_ERROR', 'Missing action parameter'));
    }

    // Run catch-up before any API call
    runCatchUpIfNeeded();

    // Route to appropriate handler (with lock for write operations)
    return jsonResponse(routePostRequest(action, body, e.parameter));

  } catch (error) {
    Logger.log('doPost error: ' + error.message);
    return jsonResponse(errorResponse('INTERNAL_ERROR', error.message));
  }
}

/**
 * Serve the main UI
 */
function serveUI() {
  const template = HtmlService.createTemplateFromFile('Index');
  const html = template.evaluate()
    .setTitle('Majlis Session Fund Admin')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  return html;
}

/**
 * Include HTML partials
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ============================================
// REQUEST ROUTING
// ============================================

/**
 * Route GET API requests
 */
function routeGetRequest(action, params) {
  switch (action) {
    // Settings
    case 'getSettings':
      return getSettingsAPI();

    // Cycles
    case 'getCycles':
      return getCyclesAPI(params);
    case 'getCurrentCycle':
      return getCurrentCycleAPI();

    // Members
    case 'getMembers':
      return getMembersAPI(params);
    case 'getMember':
      return getMemberAPI(params.memberId);

    // Dues
    case 'getDues':
      return getDuesAPI(params);

    // Payments
    case 'getPayments':
      return getPaymentsAPI(params);

    // Expenses
    case 'getExpenses':
      return getExpensesAPI(params);

    // Recurring Expenses
    case 'getRecurringExpenses':
      return getRecurringExpensesAPI(params);

    // Adjustments
    case 'getAdjustments':
      return getAdjustmentsAPI(params);

    // Settlements
    case 'getSettlements':
      return getSettlementsAPI(params);

    // Banks
    case 'getBanks':
      return getBanksAPI();

    // Categories
    case 'getCategories':
      return getCategoriesAPI();

    // Audit
    case 'getAuditLog':
      return getAuditLogAPI(params);

    // Dashboard
    case 'getDashboard':
      return getDashboardAPI();

    // Snapshot
    case 'getSnapshot':
      return getSnapshotAPI(params);

    // System
    case 'healthCheck':
      return successResponse({ status: 'ok', timestamp: getISOTimestamp() });

    default:
      return errorResponse('VALIDATION_ERROR', 'Unknown action: ' + action);
  }
}

/**
 * Route POST API requests (write operations)
 */
function routePostRequest(action, body, params) {
  // All write operations use locks
  return withLock(function() {
    switch (action) {
      // Settings
      case 'updateSettings':
        return updateSettingsAPI(body);

      // Cycles
      case 'closeCycle':
        return closeCycleAPI(body);
      case 'setDueOverride':
        return setDueOverrideAPI(body);

      // Members
      case 'createMember':
        return createMemberAPI(body);
      case 'updateMember':
        return updateMemberAPI(body);
      case 'memberLeave':
        return memberLeaveAPI(body);

      // Payments
      case 'createPayment':
        return createPaymentAPI(body);
      case 'updatePayment':
        return updatePaymentAPI(body);
      case 'deletePayment':
        return deletePaymentAPI(body);

      // Expenses
      case 'createExpense':
        return createExpenseAPI(body);
      case 'updateExpense':
        return updateExpenseAPI(body);
      case 'deleteExpense':
        return deleteExpenseAPI(body);

      // Recurring Expenses
      case 'createRecurring':
        return createRecurringAPI(body);
      case 'updateRecurring':
        return updateRecurringAPI(body);
      case 'deleteRecurring':
        return deleteRecurringAPI(body);
      case 'payRecurring':
        return payRecurringAPI(body);

      // Adjustments
      case 'createAdjustment':
        return createAdjustmentAPI(body);
      case 'deleteAdjustment':
        return deleteAdjustmentAPI(body);

      // Settlements
      case 'createSettlement':
        return createSettlementAPI(body);
      case 'deleteSettlement':
        return deleteSettlementAPI(body);

      // System
      case 'initializeSystem':
        return initializeSystemAPI();
      case 'runCatchUp':
        return runCatchUpAPI();

      default:
        return errorResponse('VALIDATION_ERROR', 'Unknown action: ' + action);
    }
  });
}

// ============================================
// CATCH-UP LOGIC (Self-healing)
// ============================================

/**
 * Run catch-up if needed (called before every API request)
 */
function runCatchUpIfNeeded() {
  try {
    // Check if system is initialized
    if (!isSystemInitialized()) {
      return;
    }

    // Get current cycle status
    const today = getTodaySaudi();
    const dayOfMonth = getDayOfMonthSaudi();

    // If it's day 27 or later, check if we need to close previous cycle
    if (dayOfMonth >= 27) {
      const currentCycle = getCurrentOpenCycle();
      if (currentCycle) {
        // Check if current cycle should have ended
        const cycleEndDate = parseDate(currentCycle.endDate);
        const todayDate = parseDate(today);

        if (todayDate > cycleEndDate) {
          // Need to close current cycle and open new one
          performCycleCatchUp();
        }
      }
    }

    // Also ensure cycles exist up to current date
    ensureCyclesExist();

  } catch (error) {
    Logger.log('Catch-up error: ' + error.message);
    // Don't throw - catch-up failures shouldn't block API calls
  }
}

/**
 * Perform the cycle catch-up operation
 */
function performCycleCatchUp() {
  const currentCycle = getCurrentOpenCycle();
  if (!currentCycle) return;

  // Close current cycle
  closeCycleInternal(currentCycle.cycleId);

  // Create and open new cycle
  const newCycle = createNextCycle(currentCycle);

  // Generate dues for new cycle
  generateDuesForCycle(newCycle.cycleId);

  // Activate pending credits
  activatePendingCredits(newCycle.cycleId);

  // Log the catch-up
  writeAuditLog({
    action: 'CatchUp',
    entityType: 'Cycles',
    entityId: newCycle.cycleId,
    beforeJson: JSON.stringify(currentCycle),
    afterJson: JSON.stringify(newCycle),
    notes: 'Automated cycle catch-up'
  });
}

/**
 * API endpoint to manually trigger catch-up
 */
function runCatchUpAPI() {
  runCatchUpIfNeeded();
  return successResponse({ message: 'Catch-up completed' });
}
