# Corrugated ERP V2 — Sri Lakshmi Packaging Company

Starter web ERP for corrugated manufacturing raw-paper inventory and production. It uses HTML/CSS/JavaScript, Supabase PostgreSQL, and can be hosted on GitHub Pages.

## Included
- Reel-level stock with unique reel ID, grade, GSM, BF, manually entered width, original/current weight and status.
- Purchases with supplier, invoice, date, paper grade, GSM, BF, price/kg and multiple reel lines.
- Weighted-average purchase cost by grade.
- Production jobs and job-level WIP tracking.
- Exact full-reel issue and bulk-weight FIFO issue (partial last reel supported).
- Reusable/damaged returns and production wastage entries.
- Stock valuation and CSV stock export.

## Setup
1. Create a project at https://supabase.com.
2. In Supabase, open SQL Editor, paste the complete `schema.sql`, and run it.
3. Open Project Settings → API. Copy the Project URL and anon/publishable key.
4. Edit `config.js` and replace the two `PASTE_...` values. Use only the anon/public key. Never put a service_role/secret key in browser code.
5. In Supabase Authentication → Users, create a user for each authorized staff member (or invite them). The app includes email/password sign-in. The SQL adds authenticated-user policies; only people you create as Supabase users should be able to sign in. Keep anonymous access disabled.
6. Test locally by opening the folder in VS Code with Live Server, or run `python3 -m http.server 8000` and visit http://localhost:8000.

## Publish on GitHub Pages
1. Create/open your GitHub repository.
2. Add/upload `index.html`, `styles.css`, `app.js`, `config.js`, `schema.sql`, and `README.md` to the repository root.
3. Commit to `main`.
4. Go to Settings → Pages → Deploy from a branch; select `main` and `/(root)` and save.
5. Open the published URL after deployment completes.

## Operating sequence
Enter opening reels or purchases, verify physical weights, create a production job, issue paper, record returns and wastage, then check WIP and reports. Exact-reel issue consumes the entire remaining reel. Bulk issue consumes FIFO and can partially consume the final reel. Reusable returns are added back to the source reel; damaged returns are recorded but not counted as usable stock. Wastage is logged against the job and does not deduct raw stock a second time because issued paper has already left raw stock.

## Notes / next release
Weighted average uses purchase receipts only; opening stock is excluded unless entered as a purchase. The current staff policy permits any authenticated user in your Supabase project to access this company data; only create trusted staff accounts. This is a starter ERP, not a statutory accounting package. It does not yet include machine-stage routing, finished-goods stock, dispatch, sales invoices, payroll, barcode labels, audit history or user-management UI. Test with sample records and take backups before live use.
