# Sales Hub

Sales Hub is an Out Cube workspace inside NEWTEL eBook. Its project card and due-task count come from the Sales Hub API. The workspace uses the existing eBook access token, checks that the eBook profile and session are active, and stores its own roles and company assignments in the portal D1 database.

## Deployment

1. Review and apply `migrations/0025_sales_hub.sql` and `migrations/0026_sales_call_queue.sql` in order to the existing eBook portal D1 database. Apply this specific migration through the existing release workflow so unrelated unpublished migrations remain out of the release.
2. Bootstrap the first Sales Hub administrator with the following SQL, replacing the account email. Use an active eBook account with an active profile. Run this only from the trusted D1 administration environment.
3. Deploy the portal Worker from a release checkout containing the Sales Hub server modules and shared `assets/js/sales-fields.js`. Deploy `ebook.html`, `sales-hub.html`, and the Sales Hub CSS and JS using the existing eBook static hosting workflow. The frontend calls the same Worker host as eBook. If staging uses a different API host, update the backend URL in both entry points.
4. Sign in using the existing eBook password flow. In **People & access**, add existing eBook accounts by email, choose their Sales Hub roles, and assign employees and clients to companies. The existing eBook user administration workflow provisions sign-in accounts. For a client, create a dedicated eBook Agent account in the main eBook admin console, then select Client and one active company in Sales Hub. The client signs in at eBook and opens Sales Hub directly. For a Sales Hub-only user, an active eBook agent profile plus a Sales Hub grant is sufficient to open the portal. Use a dedicated account if the user also has another eBook workspace landing page.

```sql
INSERT INTO sh_members (user_id, name, role, active)
SELECT a.id, t.full_name, 'admin', 1
FROM auth_accounts a JOIN trainer_users t ON t.auth_user_id=a.id
WHERE a.email='replace-with-existing-ebook-account@example.com'
  AND a.active=1 AND t.active=1
  AND NOT EXISTS (SELECT 1 FROM sh_members);
```

Check that exactly one row was inserted. All subsequent grants and corrections are available through the Sales Hub interface and require an audit reason. Use Sales Hub deactivation or assignment removal for offboarding so tickets retain their employee references. A Sales Hub role grants no additional portal privileges.

## Data and reporting rules

- The original creator ID, original name, and creation timestamp are immutable. Admin corrections change credited employee or current owner and write a before-and-after audit entry. Records use soft deletion. Sales employees may delete records they created and still own. Company and member removal deactivates access and keeps historical data.
- Contact-based deduplication uses email first, then a normalized phone number, then the prospect name. Company admins can select prospect-name matching or turn deduplication off. Resolve existing collisions before changing the rule.
- Reports and dashboard ranges use Amman calendar dates. Daily, weekly, and monthly targets apply to their corresponding reporting period. Date ranges are inclusive. Pipeline and win/loss use the last saved stage at the range end. Open pipeline and revenue are displayed only when the selected companies share a currency.
- Call outcomes are recorded as one event per call. A decision-maker conversation increments conversation, answer, and attempt counts. Later funnel conversion rates compare overlapping linked-ticket cohorts. Zero denominators display N/A. Closing revenue is derived from closed-won ticket values.
- Admin exports are audited and accept datasets, periods, company, employee, and ticket status filters. For large exports, narrow the selection to 10,000 records or fewer. XLSX and CSV preserve Unicode. The current PDF renderer uses an ASCII font and substitutes unsupported characters.
- Notifications appear as a due-task count on the eBook project card. Task deadlines use Amman local time.

## Verification

Run `node --test test/sales-hub.test.js test/ebook-bootstrap.test.js test/ebook-mobile.test.js` with Node 22 or newer. After deployment, verify the workspace with one account per role and two assigned companies. Check a ticket create and transfer, a cross-company denial, a dashboard range, and an admin export. Inspect the audit entry for both the transfer and export.

## Call queues

Set each company’s allowed locations in the company editor, one per line. Add or edit an employee with **Data entry only** and assign their companies. That employee can enter and correct pending numbers without calling them or opening Sales Hub reports. Each import supports up to 500 lines of phone numbers with optional business names, assigned to one location and business category. For mixed locations and categories, download the Excel template and set them on each row. Choose the company in Quick call before uploading; the workbook is imported only into that company. Comparable company lists stay separate even when they contain the same phone number.

**Quick call** shows each assigned company’s count of numbers waiting. Starting a queued call reserves it, creates the ticket and starts the activity in one operation. The **Call and deal performance** report shows who took each number and whether its ticket was won. Its date range filters when the number was taken.
