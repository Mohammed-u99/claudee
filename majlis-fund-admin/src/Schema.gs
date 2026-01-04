/**
 * Majlis Session Fund Admin System
 * Schema Initialization and Migrations
 *
 * This file handles:
 * - Sheet creation with proper columns
 * - Schema versioning
 * - Migrations for schema updates
 * - Default data seeding
 */

// ============================================
// SCHEMA VERSION
// ============================================

const CURRENT_SCHEMA_VERSION = 1;

// ============================================
// SHEET NAMES
// ============================================

const SHEETS = {
  SETTINGS: 'Settings',
  CYCLES: 'Cycles',
  MEMBERS: 'Members',
  DUES: 'Dues',
  PAYMENTS: 'Payments',
  EXPENSES: 'Expenses',
  RECURRING_EXPENSES: 'Recurring_Expenses',
  ADJUSTMENTS: 'Adjustments',
  SETTLEMENTS: 'Settlements',
  BANKS: 'Banks',
  CATEGORIES: 'Categories',
  AUDIT_LOG: 'Audit_Log'
};

// ============================================
// COLUMN DEFINITIONS
// ============================================

const SCHEMA = {
  Settings: [
    'schemaVersion', 'adminToken', 'defaultDueAmount', 'openingCashBalance',
    'openingBalanceDate', 'systemStartDate', 'currentCycleId', 'lastCatchUpRun'
  ],

  Cycles: [
    'schemaVersion', 'cycleId', 'cycleName', 'startDate', 'endDate',
    'status', 'dueOverride', 'closedAt', 'createdAt', 'updatedAt'
  ],

  Members: [
    'schemaVersion', 'memberId', 'displayName', 'status', 'joinCycleId',
    'endCycleId', 'phone', 'notes', 'createdAt', 'updatedAt', 'isDeleted'
  ],

  Dues: [
    'schemaVersion', 'dueId', 'cycleId', 'memberId', 'amount',
    'paidAmount', 'creditApplied', 'status', 'createdAt', 'updatedAt'
  ],

  Payments: [
    'schemaVersion', 'paymentId', 'cycleId', 'memberId', 'amount',
    'operationDate', 'method', 'bankId', 'reference', 'notes',
    'createdAt', 'updatedAt', 'isDeleted', 'deletedAt', 'deletedReason'
  ],

  Expenses: [
    'schemaVersion', 'expenseId', 'cycleId', 'categoryId', 'type',
    'memberId', 'amount', 'operationDate', 'description', 'method',
    'bankId', 'distributeMonths', 'recurringExpenseId', 'notes',
    'createdAt', 'updatedAt', 'isDeleted', 'deletedAt', 'deletedReason'
  ],

  Recurring_Expenses: [
    'schemaVersion', 'recurringId', 'categoryId', 'description',
    'expectedAmount', 'frequency', 'dayOfMonth', 'isActive',
    'lastPaidCycleId', 'notes', 'createdAt', 'updatedAt', 'isDeleted'
  ],

  Adjustments: [
    'schemaVersion', 'adjustmentId', 'cycleId', 'memberId', 'type',
    'amount', 'operationDate', 'reason', 'referenceCycleId',
    'referenceType', 'referenceId', 'createdAt', 'createdBy', 'isDeleted'
  ],

  Settlements: [
    'schemaVersion', 'settlementId', 'cycleId', 'memberId', 'amount',
    'operationDate', 'isPartial', 'remainingCredit', 'notes',
    'createdAt', 'updatedAt', 'isDeleted'
  ],

  Banks: [
    'schemaVersion', 'bankId', 'name', 'isActive', 'sortOrder',
    'createdAt', 'updatedAt'
  ],

  Categories: [
    'schemaVersion', 'categoryId', 'name', 'isActive', 'sortOrder',
    'createdAt', 'updatedAt'
  ],

  Audit_Log: [
    'schemaVersion', 'logId', 'timestamp', 'action', 'entityType',
    'entityId', 'beforeJson', 'afterJson', 'changedFields',
    'adminUser', 'ipAddress', 'notes'
  ]
};

// ============================================
// INITIALIZATION
// ============================================

/**
 * Check if system is initialized
 */
function isSystemInitialized() {
  try {
    const ss = getSpreadsheet();
    const settingsSheet = ss.getSheetByName(SHEETS.SETTINGS);
    if (!settingsSheet) return false;

    const data = settingsSheet.getDataRange().getValues();
    return data.length > 1; // Has header + at least one row
  } catch (e) {
    return false;
  }
}

/**
 * Initialize the entire system
 */
function initializeSystem() {
  const ss = getSpreadsheet();

  // Create all sheets with headers
  Object.keys(SCHEMA).forEach(function(sheetName) {
    createSheetIfNotExists(ss, sheetName, SCHEMA[sheetName]);
  });

  // Seed default data
  seedDefaultData(ss);

  // Create initial cycle (September 2025)
  createInitialCycle(ss);

  Logger.log('System initialized successfully');
  return true;
}

/**
 * API endpoint to initialize system
 */
function initializeSystemAPI() {
  if (isSystemInitialized()) {
    return errorResponse('VALIDATION_ERROR', 'System is already initialized');
  }

  initializeSystem();
  return successResponse({ message: 'System initialized successfully' });
}

/**
 * Create a sheet if it doesn't exist
 */
function createSheetIfNotExists(ss, sheetName, columns) {
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    Logger.log('Created sheet: ' + sheetName);
  }

  // Check if headers exist
  const existingHeaders = sheet.getRange(1, 1, 1, sheet.getMaxColumns()).getValues()[0];
  const hasHeaders = existingHeaders.some(function(h) { return h !== ''; });

  if (!hasHeaders) {
    // Set headers
    sheet.getRange(1, 1, 1, columns.length).setValues([columns]);

    // Format header row
    const headerRange = sheet.getRange(1, 1, 1, columns.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#4a86e8');
    headerRange.setFontColor('#ffffff');

    // Freeze header row
    sheet.setFrozenRows(1);

    Logger.log('Set headers for sheet: ' + sheetName);
  }

  return sheet;
}

// ============================================
// DEFAULT DATA SEEDING
// ============================================

/**
 * Seed default data (banks, categories, settings)
 */
function seedDefaultData(ss) {
  seedSettings(ss);
  seedBanks(ss);
  seedCategories(ss);
}

/**
 * Seed settings
 */
function seedSettings(ss) {
  const sheet = ss.getSheetByName(SHEETS.SETTINGS);
  const data = sheet.getDataRange().getValues();

  if (data.length > 1) return; // Already has data

  const now = getISOTimestamp();
  const row = [
    CURRENT_SCHEMA_VERSION,  // schemaVersion
    '',                      // adminToken (set via Script Properties)
    150,                     // defaultDueAmount
    3000,                    // openingCashBalance
    '2025-08-27',           // openingBalanceDate
    '2025-08-27',           // systemStartDate
    '',                      // currentCycleId (set when first cycle created)
    ''                       // lastCatchUpRun
  ];

  sheet.appendRow(row);
  Logger.log('Seeded settings');
}

/**
 * Seed default banks
 */
function seedBanks(ss) {
  const sheet = ss.getSheetByName(SHEETS.BANKS);
  const data = sheet.getDataRange().getValues();

  if (data.length > 1) return; // Already has data

  const now = getISOTimestamp();
  const banks = ['AlAhli', 'Riyad', 'STC', 'D360', 'Barq', 'Tickmo'];

  banks.forEach(function(name, index) {
    const row = [
      CURRENT_SCHEMA_VERSION,
      generateUUID(),
      name,
      true,
      index + 1,
      now,
      now
    ];
    sheet.appendRow(row);
  });

  Logger.log('Seeded banks');
}

/**
 * Seed default expense categories
 */
function seedCategories(ss) {
  const sheet = ss.getSheetByName(SHEETS.CATEGORIES);
  const data = sheet.getDataRange().getValues();

  if (data.length > 1) return; // Already has data

  const now = getISOTimestamp();
  const categories = ['Rent', 'Electricity', 'Water', 'Cleaning'];

  categories.forEach(function(name, index) {
    const row = [
      CURRENT_SCHEMA_VERSION,
      generateUUID(),
      name,
      true,
      index + 1,
      now,
      now
    ];
    sheet.appendRow(row);
  });

  Logger.log('Seeded categories');
}

/**
 * Create the initial cycle (September 2025)
 */
function createInitialCycle(ss) {
  const cyclesSheet = ss.getSheetByName(SHEETS.CYCLES);
  const data = cyclesSheet.getDataRange().getValues();

  if (data.length > 1) return; // Already has cycles

  const now = getISOTimestamp();
  const cycleId = generateUUID();

  // September 2025: Aug 27, 2025 - Sep 26, 2025
  const row = [
    CURRENT_SCHEMA_VERSION,
    cycleId,
    'September 2025',
    '2025-08-27',
    '2025-09-26',
    'Open',
    null,  // dueOverride
    null,  // closedAt
    now,
    now
  ];

  cyclesSheet.appendRow(row);

  // Update settings with current cycle ID
  const settingsSheet = ss.getSheetByName(SHEETS.SETTINGS);
  const settingsHeaders = settingsSheet.getRange(1, 1, 1, settingsSheet.getLastColumn()).getValues()[0];
  const currentCycleIdCol = settingsHeaders.indexOf('currentCycleId') + 1;

  if (currentCycleIdCol > 0) {
    settingsSheet.getRange(2, currentCycleIdCol).setValue(cycleId);
  }

  Logger.log('Created initial cycle: September 2025');
}

// ============================================
// SHEET DATA ACCESS HELPERS
// ============================================

/**
 * Get sheet by name
 */
function getSheet(sheetName) {
  return getSpreadsheet().getSheetByName(sheetName);
}

/**
 * Get all data from a sheet as array of objects
 */
function getSheetData(sheetName) {
  const sheet = getSheet(sheetName);
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return []; // Only header or empty

  const headers = data[0];
  const rows = [];

  for (let i = 1; i < data.length; i++) {
    const row = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = data[i][j];
    }
    rows.push(row);
  }

  return rows;
}

/**
 * Get column index by header name (1-based)
 */
function getColumnIndex(sheet, columnName) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  return headers.indexOf(columnName) + 1;
}

/**
 * Find row index by column value (1-based, excluding header)
 */
function findRowByValue(sheet, columnName, value) {
  const colIndex = getColumnIndex(sheet, columnName);
  if (colIndex === 0) return -1;

  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][colIndex - 1] === value) {
      return i + 1; // 1-based row number
    }
  }
  return -1;
}

/**
 * Append a row to a sheet
 */
function appendRow(sheetName, rowData) {
  const sheet = getSheet(sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  const row = headers.map(function(header) {
    return rowData[header] !== undefined ? rowData[header] : '';
  });

  sheet.appendRow(row);
}

/**
 * Update a row in a sheet
 */
function updateRow(sheetName, idColumn, idValue, updates) {
  const sheet = getSheet(sheetName);
  const rowNum = findRowByValue(sheet, idColumn, idValue);

  if (rowNum === -1) {
    throw new Error('Row not found: ' + idColumn + '=' + idValue);
  }

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  Object.keys(updates).forEach(function(key) {
    const colIndex = headers.indexOf(key) + 1;
    if (colIndex > 0) {
      sheet.getRange(rowNum, colIndex).setValue(updates[key]);
    }
  });
}

/**
 * Delete a row from a sheet (hard delete - use with caution)
 */
function deleteRow(sheetName, idColumn, idValue) {
  const sheet = getSheet(sheetName);
  const rowNum = findRowByValue(sheet, idColumn, idValue);

  if (rowNum === -1) {
    throw new Error('Row not found: ' + idColumn + '=' + idValue);
  }

  sheet.deleteRow(rowNum);
}

// ============================================
// MIGRATIONS
// ============================================

/**
 * Run any pending migrations
 */
function runMigrations() {
  const settings = getSettings();
  const currentVersion = settings.schemaVersion || 0;

  if (currentVersion >= CURRENT_SCHEMA_VERSION) {
    return; // No migrations needed
  }

  Logger.log('Running migrations from version ' + currentVersion + ' to ' + CURRENT_SCHEMA_VERSION);

  // Run migrations sequentially
  for (let v = currentVersion + 1; v <= CURRENT_SCHEMA_VERSION; v++) {
    runMigration(v);
  }

  // Update schema version in settings
  updateRow(SHEETS.SETTINGS, 'schemaVersion', currentVersion, {
    schemaVersion: CURRENT_SCHEMA_VERSION
  });

  Logger.log('Migrations complete');
}

/**
 * Run a specific migration
 */
function runMigration(version) {
  Logger.log('Running migration to version ' + version);

  switch (version) {
    case 1:
      // Initial version - no migration needed
      break;

    // Add future migrations here:
    // case 2:
    //   migrationV2();
    //   break;

    default:
      Logger.log('No migration defined for version ' + version);
  }
}

/**
 * Example migration function template
 */
function migrationV2() {
  // Example: Add a new column to Payments sheet
  // const sheet = getSheet(SHEETS.PAYMENTS);
  // const lastCol = sheet.getLastColumn();
  // sheet.getRange(1, lastCol + 1).setValue('newColumn');
  // sheet.getRange(2, lastCol + 1, sheet.getLastRow() - 1).setValue('default');
}

// ============================================
// SETTINGS ACCESS
// ============================================

/**
 * Get settings object
 */
function getSettings() {
  const data = getSheetData(SHEETS.SETTINGS);
  return data.length > 0 ? data[0] : {};
}

/**
 * Update settings
 */
function updateSettings(updates) {
  const sheet = getSheet(SHEETS.SETTINGS);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  Object.keys(updates).forEach(function(key) {
    const colIndex = headers.indexOf(key) + 1;
    if (colIndex > 0) {
      sheet.getRange(2, colIndex).setValue(updates[key]);
    }
  });
}
