# Majlis Session Fund Admin System

A complete, admin-only financial management system for Majlis session funds, built on Google Apps Script with a single Web App deployment serving both UI and API.

## Features

- **Cycle Management**: Automatic 27→26 day cycles with self-healing catch-up
- **Member Management**: Track active/left members with unique names enforcement
- **Payment Tracking**: Cash and bank transfers with FIFO credit application
- **Expense Management**: General expenses and member purchases with distributed view
- **Credit System**: Effective credits (immediate) and pending credits (activates next cycle)
- **Adjustments**: Correct closed cycle errors without modifying original records
- **Settlements**: Partial/full settlements for members leaving with credit
- **Reports & Export**: Excel and PDF exports with cycle range selection
- **Audit Trail**: Complete history of all changes

## Setup Instructions

### Step 1: Create the Google Spreadsheet

1. Go to [Google Sheets](https://sheets.google.com)
2. Create a new blank spreadsheet
3. Name it "Majlis Session Fund"
4. Copy the **Spreadsheet ID** from the URL:
   ```
   https://docs.google.com/spreadsheets/d/[SPREADSHEET_ID]/edit
   ```

### Step 2: Create the Apps Script Project

1. In your spreadsheet, go to **Extensions > Apps Script**
2. This opens the Apps Script editor
3. Delete any existing code in `Code.gs`

### Step 3: Add the Source Files

Copy each file from the `src/` folder into your Apps Script project:

#### Server-side files (.gs):
1. **Code.gs** - Copy contents of `src/Code.gs`
2. **Schema.gs** - Create new file, paste `src/Schema.gs`
3. **LedgerEngine.gs** - Create new file, paste `src/LedgerEngine.gs`
4. **API.gs** - Create new file, paste `src/API.gs`

#### Client-side files (.html):
1. **Index.html** - Create new HTML file, paste `src/Index.html`
2. **Styles.html** - Create new HTML file, paste `src/Styles.html`
3. **AppScript.html** - Create new HTML file, paste `src/AppScript.html`
4. **ApiClient.html** - Create new HTML file, paste `src/ApiClient.html`
5. **Utils.html** - Create new HTML file, paste `src/Utils.html`
6. **Components.html** - Create new HTML file, paste `src/Components.html`
7. **Pages.html** - Create new HTML file, paste `src/Pages.html`
8. **App.html** - Create new HTML file, paste `src/App.html`

### Step 4: Configure Script Properties

1. In Apps Script, go to **Project Settings** (gear icon)
2. Scroll to **Script Properties**
3. Add the following properties:

| Property | Value |
|----------|-------|
| `SPREADSHEET_ID` | Your spreadsheet ID from Step 1 |
| `ADMIN_TOKEN` | A secure random string (e.g., generate with `openssl rand -hex 32`) |

### Step 5: Set Project Timezone

1. In **Project Settings**, find **Time zone**
2. Set it to: `(GMT+03:00) Arabia Standard Time - Riyadh`

This is **critical** for correct cycle boundaries.

### Step 6: Deploy as Web App

1. Click **Deploy > New deployment**
2. Click the gear icon and select **Web app**
3. Configure:
   - **Description**: "Majlis Fund Admin v1"
   - **Execute as**: "Me" (your account)
   - **Who has access**: "Only myself" (for admin-only access)
4. Click **Deploy**
5. **Authorize** the app when prompted
6. Copy the **Web app URL**

### Step 7: Initialize the System

1. Open the Web app URL in your browser
2. The system will automatically initialize:
   - Create all required sheets
   - Seed default banks and categories
   - Create the first cycle (September 2025)
   - Set opening balance (3000 SAR)

### Step 8: Start Using the System

The UI is now ready to use:

- **Dashboard**: Overview of fund status and quick actions
- **Members**: Add, edit, and manage members
- **Payments**: Record member payments
- **Expenses**: Track expenses and member purchases
- **Recurring**: Manage recurring expenses (rent, utilities)
- **Adjustments**: Correct errors in closed cycles
- **Settlements**: Settle credits for leaving members
- **Reports**: Generate and export reports

## API Usage

The same Web App URL serves both UI and API:

### Authentication
```
GET/POST {webapp_url}?action={action}&auth={ADMIN_TOKEN}
```

### Example API Calls

**Get Dashboard:**
```bash
curl "{WEBAPP_URL}?action=getDashboard&auth={TOKEN}"
```

**Create Payment:**
```bash
curl -X POST "{WEBAPP_URL}" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "createPayment",
    "auth": "{TOKEN}",
    "memberId": "uuid-123",
    "amount": 150,
    "operationDate": "2025-09-15",
    "method": "Cash"
  }'
```

See `docs/API_CONTRACT.md` for complete API documentation.

## Sheet Structure

The system creates these sheets automatically:

| Sheet | Purpose |
|-------|---------|
| Settings | System configuration |
| Cycles | Financial cycles (27→26) |
| Members | Member records |
| Dues | Dues per member per cycle |
| Payments | Payment transactions |
| Expenses | Expense transactions |
| Recurring_Expenses | Recurring expense templates |
| Adjustments | Correction entries |
| Settlements | Settlement transactions |
| Banks | Bank reference data |
| Categories | Expense categories |
| Audit_Log | Change history |

See `docs/SCHEMA.md` for complete schema documentation.

## Hard Rules

See `docs/HARD_RULES.md` for the complete list of business rules including:

- Timezone: Asia/Riyadh for all operations
- Cycles: 27→26 with "Month YYYY" naming
- No back-allocation of payments
- Closed cycles are immutable
- Credit timing rules (effective vs pending)
- FIFO application of credits

## Troubleshooting

### "Spreadsheet ID not configured"
Add `SPREADSHEET_ID` in Script Properties (Step 4)

### "No open cycle found"
Run the initializer: In Apps Script, run `initializeSystem()` function

### Cycle didn't auto-close
The system has self-healing. Refresh the page after day 27 to trigger catch-up.

### "Display name already exists"
Member names must be globally unique (including left members)

### "Cannot edit in closed cycle"
Use Adjustments to correct closed cycle data

## Security Notes

- Set "Who has access" to "Only myself" for admin-only access
- Keep your `ADMIN_TOKEN` secret
- The system uses LockService to prevent race conditions
- All changes are logged in Audit_Log

## Development

To modify the system:

1. Make changes in Apps Script editor
2. Save files
3. **Deploy > Manage deployments > Edit > Version: New version**
4. Click **Deploy**

Always create a new version for changes to take effect.

## License

MIT License - Feel free to modify for your Majlis needs.
