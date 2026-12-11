# Tabilo · local table menu pilot
One demo branch and table. Next.js App Router serves the guest menu. Express resolves the QR and reads PostgreSQL through Prisma. The npm workspaces share the menu contract and formatting.

## Run on the HP
Use Node 22.22.2 and npm 10.9.7. From this directory run `npm ci` (use `npm install` if preparing the initial lockfile). Copy `.env.example` to `.env`. Point DATABASE_URL at a dedicated local PostgreSQL database owned by the development user. Run `npm run setup` to generate the Prisma client, synchronize the demo schema and upsert the draft menu. Repeat setup to refresh the same fixture. Use only a development database for db push.

Run `npm run dev`, then open the full URL in `.local/demo-url` on this HP. The equivalent QR image is `.local/demo-table.png`. Localhost addresses point to the device opening the link. The default development servers bind to loopback. The token stays in the fragment until exchanged via POST for a two-hour HttpOnly cookie. Keep both fixture files private. Set WEB_ORIGIN to the exact browser origin.

Search by English, printed Gujarati or category. The draft CSV is the parsed Library audit, with row indices and review flags preserved. Missing translations stay blank. Size-dependent items say “Ask staff”. Fry/Gravy names follow the audit and have no selectable options. The fixture is for review only.

Run `npm run lint`, `npm run typecheck`, and `npm test`.

## Open the existing HP demo
From /home/empiric/Documents/Work/Tabilo, run the following to open the private table link in your default browser while the servers are running.

```sh
xdg-open "$(cat .local/demo-url)"
```

The frontend uses 127.0.0.1:4310 and the API uses 127.0.0.1:4100. To restart on this HP, run the following from the repository root. Keep the existing .env for this initialized database.

```sh
/usr/lib/postgresql/14/bin/pg_ctl -D .local/postgres status || /usr/lib/postgresql/14/bin/pg_ctl -D .local/postgres -l .local/postgres.log -o "-h 127.0.0.1 -p 55432 -k $PWD/.local" start
npm run dev
```

With both servers running, run `node --env-file=.env tests/browser-smoke.mjs` for the local mobile Chrome check.

## Guest orders
The existing private QR opens the ordering menu. Add a fixed-price dish, open **View cart**, change quantities or remove a dish, and choose **Place order**. A receipt shows the reference and accepted INR total. A price change refreshes the cart and requires another explicit submission. The demo assumes fixed-price dishes are available until their database availability flag is turned off. Quote-only items cannot be ordered.

For an existing local pilot database, stop the app, keep its .env and data directory, and run `npx prisma db push` from the root. This milestone adds the GuestOrder table and an availability column with a default on MenuItem. Restart with `npm run dev`. The upgrade needs no reseed or database reset.

The API computes the order from the active guest session and its tenant's locked menu rows. Each pending order stores the dish name, unit price in paise, quantity, currency, total and table. The browser keeps the pending request in this tab across a refresh. The database enforces one result per guest session and retry key.

With local Chrome, PostgreSQL and both servers running, use `node --env-file=.env tests/orders-smoke.mjs` for the checkout and API integration tests. They create and clean up an isolated synthetic restaurant.

## Kitchen queue
Open http://127.0.0.1:4310/staff on the HP. Paste the key from the owner-readable, Git-ignored .local/staff-key file into the sign-in field. For a fresh demo database, run the existing setup, then `node --env-file=.env --import tsx prisma/staff-demo.ts`. To upgrade the earlier guest pilot, run `npx prisma db push`, provision staff and restart both servers. Staff sessions expire after eight hours. Set StaffMember.active to false in the local database to revoke the membership.

Acknowledge pending tickets and move them through preparing, ready and completed. Rejecting a pending ticket or cancelling before ready requires a reason. Terminal tickets leave the active queue. Version checks and transaction history record each successful status change. Socket.IO sends branch-scoped change notices over its HTTP polling transport through the existing local Next.js proxy. The queue reads an authenticated PostgreSQL snapshot on connect, reconnect, change, and every ten seconds.

## Guest menu photography
The local tiles use clearly marked, illustrative Commons photographs. Attribution, licenses and changes are listed on /menu/photos and in apps/web/public/images/menu/samples/credits.json. The banner uses the biryani sample. Missing images use a plate illustration. These images do not document the pilot restaurant's recipes or presentation.

To supply the restaurant's own approved photo, save a landscape WebP as apps/web/public/images/menu/dishes/<sourceRow>.webp, using the numeric index from data/menu-audit.csv (0–37). Reload the QR menu. Each row has its own slot, including the two Mutton Mamna rows. A broken replacement falls back to the row's sample or plate. Use only photos licensed for this menu. The local preview binds to the HP's loopback interface.

## Typography
Inter Variable handles interface text, prices, and Latin dish names. Noto Sans Gujarati Variable handles Gujarati and is also part of the input fallback stack. Both are self-hosted through pinned Fontsource packages under the SIL Open Font License. Georgia is reserved for display headings.

## Operator console
Open http://127.0.0.1:4310/operator. Tabilo operators sign in separately from kitchen staff. The operator can add restaurants and branches, create or edit guest menu dishes and prices, set availability, create or replace the location QR code, and create, reset, disable or re-enable branch-scoped kitchen accounts. A table pause ends its guest sessions; existing orders are kept. Download the location QR at creation time; the server retains only the hash, not the original link.

On an existing pre-operator development database, apply the additive SQL once with `npx prisma db execute --schema prisma/schema.prisma --file prisma/operator-upgrade.sql`; then `npx prisma generate`. On a fresh database use the usual `npm run setup`. Bootstrap the local operator with `node --env-file=.env --import tsx prisma/operator-demo.ts`. The generated ID and password are in the owner-readable `.local/operator-login`; never commit or share that file. Real staff go to `/staff` and use the ID and password created for them; the old demo key option is available only with loopback configuration. Resets and deactivation end existing staff sessions. Give staff passwords directly, not in a group chat.

The console is a local pilot, not a public SaaS deployment. The demonstration photos apply only to the demo restaurant. Billing, operator team management, production recovery, and an operator change log are not included. Run `node --env-file=.env tests/operator-smoke.mjs` against the local demo to verify onboarding and role boundaries with an isolated synthetic restaurant.


## One QR per restaurant location
In **Operator console → Tables & QR**, select the branch, add the numbers printed on its tables, then create and download one location QR. Guests enter the table number before ordering; unknown or paused table numbers are rejected in that branch. A new scan or a table change creates a distinct table session. Previously printed table-specific links still resolve for the existing demo, but the operator console no longer issues them. Replacing a location QR stops new scans of the old code. Existing checkout sessions are not interrupted by replacement.

For an existing operator-enabled development database, apply `npx prisma db execute --schema prisma/schema.prisma --file prisma/location-qr-upgrade.sql` once, then `npx prisma generate` and restart the apps. Unambiguous old table labels such as “Table 03” are mapped to number 3. Assign a number on the operator screen for any old table that remains unnumbered. A fresh database can use the normal setup. To prepare the HP-only demo without changing the menu, run `node --env-file=.env --import tsx prisma/location-demo.ts`, then open `.local/location-demo-url` and enter table 1. The generated local QR cannot be scanned from a separate phone because the demo uses loopback.

## Hosted demo: Neon + a single Render Web Service

Use a fresh Neon database. Keep the connection strings out of Git and of browser
configuration. The long-running Express API uses the existing Prisma PostgreSQL
client and the pooled connection for application traffic.

1. Apply the checked-in schema once to the fresh target with the **direct**
   Neon connection: set `DATABASE_URL` to the direct URL in your terminal
   environment and run `npx prisma migrate deploy` from the repository root.
   Existing local databases created with `npm run setup` do not need this step;
   do not apply the initial migration to them without baselining.
2. Create an operator on the target: point `DATABASE_URL` at Neon and run
   `TABILO_OPERATOR_LOGIN_FILE=.local/neon-operator-login node --import tsx prisma/operator-demo.ts`.
   Keep this file private. Use the operator panel to set up the demo restaurant,
   menu and staff. Do not import live customer data into a demo.
3. On Render, create one **Node Web Service**. Use the repository root, build
   command `npm ci --include=dev && npm run build`, and start command
   `npm start`. Set `DATABASE_URL` to the **pooled** URL,
   `WEB_ORIGIN` to the exact HTTPS service origin without a trailing slash,
   and `BIND_HOST=0.0.0.0`. Render supplies `PORT`. Leave `API_PORT` unset;
   the API runs on loopback port 4100 behind Next.js.
4. From the Render URL, verify `/operator`, `/staff`, and an order placed
   from a QR generated on that deployment. The Free service may sleep after
   inactivity; use it for demos, not live customer orders.
