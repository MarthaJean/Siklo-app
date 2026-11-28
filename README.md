<div align="center">
  <img src="docs/assets/siklo-wordmark.png" alt="SIKLO wordmark" width="220" />
  <img src="docs/assets/siklo-seller-mascot.svg" alt="Friendly SIKLO carabao mascot" width="105" />
  <br />
  <img src="docs/assets/readme-banner.svg" alt="SIKLO — Turn waste into worth. A marketplace for agricultural materials." width="100%" />

  <h1>SIKLO</h1>
  <p><strong>A marketplace giving reusable agricultural materials a second life.</strong></p>

  [![Vue 3](https://img.shields.io/badge/Vue-3-42b883?logo=vuedotjs&logoColor=white)](https://vuejs.org/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
  [![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Postgres-3fcf8e?logo=supabase&logoColor=white)](https://supabase.com/)
</div>

## Table of contents

- [About SIKLO](#about-siklo)
- [Features](#features)
- [Screenshots](#screenshots)
- [Technology](#technology)
- [Architecture](#architecture)
- [Install SIKLO on Windows](#install-siklo-on-windows)
- [Authentication and backend notes](#authentication-and-backend-notes)
- [Developer checks](#developer-checks)
- [Known limitations](#known-limitations)
- [Project structure](#project-structure)
- [Credits and license](#credits-and-license)

## About SIKLO

Farmers and agricultural businesses often have useful byproducts left after
harvest or processing. SIKLO is a marketplace that helps Sellers list those
materials and helps Buyers discover, discuss, and order them for another use.
The product focuses on practical local discovery, listing management, and
order coordination rather than treating agricultural byproducts as waste.

SIKLO includes separate Buyer, Seller, and Administrator workspaces. It depends
on an internet connection and an authorized hosted Supabase backend; it is not
an offline application.

## Features

### Buyer

- Browse and search the List of Goods, with filters and product details.
- Explore eligible public pickup localities on a map.
- Manage a cart and review checkout options.
- Request delivery estimates and route previews when the configured routing
  service is available.
- Place and track orders, and review order history.
- Use simulated payment and fulfillment flows for demonstration; these do not
  move real money.
- Message Sellers, receive notifications, and manage account settings.

### Seller

- View a Seller workspace and manage listings, photos, and inventory.
- Review orders, transactions, and fulfillment details.
- View Seller Analytics derived from stored order information.
- Configure delivery settings, message Buyers, and receive notifications.
- Manage profile and account settings.

### Administrator

- View the Administrator dashboard and searchable user directory.
- Manage marketplace announcements and account settings.
- Public registration cannot grant Administrator privileges; Administrator
  accounts require trusted provisioning.
- Account suspension/reactivation is disabled until its server-side enforcement
  has been independently verified.

### Authentication

- Register and sign in with email and password.
- Verify email and recover an account through Supabase Auth.
- Start Google sign-in or sign-up; new Google users select Buyer or Seller
  during account completion.
- Route authenticated users according to their trusted account role.
- Keep Administrator provisioning outside public registration.

The Google provider and account-completion migration are configured for the
existing backend, and the frontend readiness flag enables the button. **A real
Google OAuth return and completed Buyer/Seller login have not yet been
demonstrated.** Do not treat this implementation as live-verified until the
owner completes that browser test. The Google Client Secret belongs only in
Supabase provider settings, never in the frontend.

## Screenshots

These are genuine, privacy-reviewed captures of the public landing and
registration pages. No authenticated account data is shown. Authenticated
workspace screenshots are omitted because no controlled demonstration
accounts were available for capture.

<p align="center">
  <img src="docs/assets/readme-landing.png" alt="SIKLO public landing page in its forest-green and warm-cream theme" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/readme-registration.png" alt="SIKLO registration page with Buyer and Seller choices and Google sign-up" width="100%" />
</p>

## Technology

- **Frontend:** Vue 3, TypeScript, Vuetify, Vite, Vue Router, and Pinia.
- **Authentication and data:** Supabase Auth, PostgreSQL, PostgREST, and
  row-level security (RLS).
- **Files:** Supabase Storage for listing photos.
- **Maps:** Leaflet with OpenStreetMap tiles.
- **Server-side integrations:** Supabase Edge Functions and OpenRouteService
  for road-route estimates.
- **Testing:** Node's built-in test runner for local workflow and role-isolation
  tests.

## Architecture

```mermaid
flowchart LR
  Buyer[Buyer] --> Browser
  Seller[Seller] --> Browser
  Admin[Administrator] --> Browser
  Browser[Vue 3 + TypeScript<br/>Vuetify + Pinia + Vue Router]
  Browser -->|Email / Google OAuth redirect| Auth[Supabase Auth]
  Google[Google] <--> Auth
  Browser -->|user-scoped API requests| REST[Supabase PostgREST + RLS]
  REST --> DB[(PostgreSQL)]
  Browser -->|listing photos| Storage[Supabase Storage]
  Browser -->|route / geocoding requests| Functions[Supabase Edge Functions]
  Functions --> ORS[OpenRouteService]
  Browser --> Leaflet[Leaflet maps]
  Leaflet --> OSM[OpenStreetMap tiles]
```

Role-aware navigation is handled in the Vue application. Authorization and
data isolation must still be enforced by Supabase policies and trusted server
logic. The browser uses only `VITE_SUPABASE_URL` and a public publishable/anon
key. Never put a Supabase service-role key, database password, Google Client
Secret, or routing API key in a `VITE_` variable: Vite can expose every
`VITE_` value in browser assets.

## Install SIKLO on Windows

These steps install a local copy that connects to the already configured
SIKLO backend. They do not create a new Supabase or Google Cloud project and
do not apply database migrations.

### 1. Install the required software

1. Install **Node.js 24 LTS** from [nodejs.org](https://nodejs.org/en/download/).
   Use the normal Windows installer and keep its default options. The
   repository does not declare a Node `engines` range; the current verified
   environment is Node.js 24.2.0 with npm 11.3.0.
2. Install **Git for Windows** from
   [git-scm.com](https://git-scm.com/download/win). Keep the standard installer
   choices.
3. Install **Visual Studio Code** from
   [code.visualstudio.com](https://code.visualstudio.com/Download).
4. Open PowerShell from the Windows Start menu. Check that each program is
   available:

   ```powershell
   node --version
   npm --version
   git --version
   ```

   Each command should print a version, such as `v24.x.x` for Node.js and a
   version number for npm and Git. If a command is not recognized, close and
   reopen PowerShell after installation. See [Troubleshooting](#troubleshooting)
   if it is still missing.

### 2. Download the application

1. In PowerShell, create and enter a folder for projects:

   ```powershell
   New-Item -ItemType Directory -Force "$HOME\Projects" | Out-Null
   Set-Location "$HOME\Projects"
   ```

2. Download SIKLO and enter its folder:

   ```powershell
   git clone https://github.com/MarthaJean/Siklo-app.git
   Set-Location .\Siklo-app
   ```

   Git creates the project at `C:\Users\<your-Windows-name>\Projects\Siklo-app`.
   If GitHub says you do not have permission, ask the owner to authorize your
   GitHub account. Do not put a password or access token in the clone URL.

### 3. Open the project in VS Code

1. In VS Code, choose **File → Open Folder**.
2. Select the `Siklo-app` folder created in the previous step, then choose
   **Select Folder**.
3. If VS Code asks whether you trust the folder, confirm only if you obtained
   the repository from the authorized SIKLO GitHub location.

Optional shortcut: if the VS Code installer added the `code` command, run
`code .` from the project folder. The shortcut is not required.

### 4. Install application packages

In the VS Code terminal, select **Terminal → New Terminal** and run:

```powershell
npm ci
```

This installs the exact package versions recorded in `package-lock.json`.
Wait until it finishes and the normal PowerShell prompt returns before
continuing. A successful install ends without an `npm ERR!` message. If it
fails, check your internet connection and see
[Troubleshooting](#troubleshooting).

### 5. Add the local environment settings

Create your private local settings file:

```powershell
Copy-Item .env.example .env.local
```

In VS Code's Explorer, open `.env.local` in the top-level `Siklo-app` folder.
Replace the two placeholders with the client-safe values supplied by the
SIKLO owner for the existing authorized Supabase project:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
VITE_ADMIN_ACCOUNT_ACTIONS_ENABLED=false
VITE_GOOGLE_AUTH_READY=true
```

The URL and publishable/legacy anon key are frontend configuration. Supabase
designed the anon key for browser use only when database grants and RLS are
correctly configured. Obtain the values from the owner through an authorized
private channel; do not guess them or paste them into GitHub.

**Never enter** a service-role/secret key, database password, SMTP password,
Google Client Secret, OpenRouteService key, or Administrator password here.
All `VITE_` values can become visible in browser files. Google credentials are
managed in the existing Supabase provider settings. The optional
`VITE_SUPABASE_IMAGE_URL` may be left blank unless the owner supplies a
different public Storage base URL.

The template's `VITE_GOOGLE_AUTH_READY=true` is for the existing configured
backend. This flag only enables the button; it does not configure Google
OAuth. For another backend, keep it `false` until that provider, its redirect
allowlist, and the account-completion migration are configured and validated.

### 6. Start SIKLO

From the project folder, run:

```powershell
npm.cmd run dev -- --port 1212
```

Wait for Vite to report that the local server is ready, then open
[http://localhost:1212](http://localhost:1212) in a browser. Keep the terminal
open while using SIKLO. Closing that terminal or shutting down the computer
stops the local server.

### 7. Create or access an account

1. Choose **Get started** on the landing page, then open **Sign up**.
2. Register with email and password, choose **Buyer** or **Seller**, and
   follow the email-verification message if Supabase requests it.
3. Alternatively, choose **Continue with Google**. A first-time Google user
   completes the account profile and selects Buyer or Seller.
4. Sign in to enter the workspace for the account's assigned role.
5. Administrator access is not available through public sign-up; it must be
   provisioned through the trusted owner process.

Google OAuth is configured for the existing backend, but its full live browser
flow has not yet been verified. If account selection or callback fails, stop
and report the error to the owner rather than changing provider credentials.

### 8. Start SIKLO again later

You do not need to clone the repository or reinstall packages each day:

1. Open VS Code and choose **File → Open Recent** to reopen `Siklo-app`.
2. Choose **Terminal → New Terminal**.
3. Confirm the terminal is in the project folder, then run:

   ```powershell
   npm.cmd run dev -- --port 1212
   ```

4. Visit [http://localhost:1212](http://localhost:1212).

### 9. Download future updates

Before updating, open the project terminal and check for local changes:

```powershell
git status --short
```

If you see changes you made, save them safely before updating; do not discard
them just to make the update proceed. When the working tree is ready, retrieve
the latest `main` and reinstall exactly the locked dependencies:

```powershell
git pull --ff-only origin main
npm ci
```

The `--ff-only` option prevents Git from silently creating a merge when local
and remote history has diverged. If Git refuses the update, stop and ask the
owner to help resolve it. Your ignored `.env.local` is not overwritten by
normal Git updates; keep a secure backup of its client-safe settings.

### 10. Troubleshooting

| What you see | Safe fix |
| --- | --- |
| `node` or `npm` is not recognized | Reopen PowerShell after installing Node.js. Check `node --version` and `npm --version`. If Windows still cannot find them, rerun the official Node.js installer and keep its PATH option enabled. |
| `git` is not recognized | Reopen PowerShell after installing Git for Windows. If needed, rerun its official installer with the standard command-line integration option. |
| PowerShell blocks `npm.ps1` | Do not weaken the computer's execution policy. Run the Windows command shim instead: `npm.cmd ci` or `npm.cmd run dev -- --port 1212`. |
| The command says the project or package file is missing | In the VS Code terminal run `Get-Location`. Use `Set-Location "$HOME\Projects\Siklo-app"` to enter the cloned folder. |
| `.env.local` is missing | From the project root run `Copy-Item .env.example .env.local`, then fill in the authorized project URL and publishable/anon key. Restart Vite after editing. |
| Supabase reports an invalid URL or key | Check for typos, extra quote marks, or spaces in `.env.local`. Use the URL and publishable/anon key supplied by the owner; never substitute a service-role key. Restart Vite. |
| Port 1212 is already in use | First look for another SIKLO terminal and stop that server with **Ctrl+C**. Do not terminate an unfamiliar process. If you cannot identify it, ask the owner before changing ports. |
| `localhost:1212` does not open | Confirm the Vite terminal is still running and says the server is ready. Check the URL spelling and try refreshing the browser. The app needs internet access to reach Supabase and map services. |
| Google button is unavailable | Check that `VITE_GOOGLE_AUTH_READY=true` is in `.env.local`, then stop and restart Vite. The owner must also confirm the existing Supabase Google provider and redirect settings; do not add a Google Client Secret to the frontend. |
| Google returns a redirect or callback error | Stop and send the error text to the owner. The existing configuration uses `http://localhost:1212/auth/complete`; do not change production OAuth settings yourself. |
| Email verification does not arrive | Check the email address and spam/junk folder, then wait briefly. Use the app's available resend option or contact the owner if delivery still fails. |
| `npm ci` fails | Check internet access and that the terminal is in `Siklo-app`. Retry `npm ci` after the connection is stable. If the error repeats, keep the full error text and contact the owner; do not delete the lockfile. |

## Authentication and backend notes

- SIKLO connects to the existing hosted Supabase project using frontend URL
  and publishable/anon configuration provided separately by the owner.
- The Google provider and `20261129100000_google_account_completion.sql` have
  been configured/applied for that project. The migration is included here.
- That SQL was applied manually in the Supabase SQL Editor and is not recorded
  in `supabase_migrations.schema_migrations` (the latest recorded version
  remains `20261128120000`). **Do not run `supabase db push`, replay historical
  migrations, or modify the migration ledger against production.**
- A new Supabase project is not provisioned by this frontend checkout. Fresh
  database, Storage, Auth, RLS, and Edge Function setup has not been validated;
  do not apply the migrations to production or assume the files alone create
  the hosted configuration.
- Delivery routes use an Edge Function. Its `OPENROUTESERVICE_API_KEY` belongs
  in Supabase's server-side Function secrets, not `.env.local`.
- The app requires internet access to its hosted backend, authentication, and
  map services. Some features may be unavailable if their hosted service is
  unreachable.

## Developer checks

Run these from the repository root after `npm ci`:

| Command | What it checks |
| --- | --- |
| `npm run type-check` | Vue and TypeScript types |
| `npm run lint:check` | ESLint without modifying files |
| `npm run build` | Type-check and production Vite build |
| `node --test` | Built-in Node tests, including workflow and role-isolation cases |

## Known limitations

- Google OAuth has not yet been demonstrated end-to-end with a real Google
  account; treat it as pending owner verification.
- Payment records and payment choices are simulations, not real payment
  processing.
- Administrator suspension/reactivation remains disabled until its server
  enforcement is validated.
- A fresh Supabase project setup and the production migration-history
  reconciliation require a separately reviewed procedure.
- Optional AI listing-photo analysis is unavailable. The old browser-side
  credential path was removed; do not reintroduce a Groq credential as a
  frontend variable.

## Project structure

```text
src/                  Vue pages, components, stores, services, router, themes
public/assets/        SIKLO branding, demo product photos, and visual assets
public/data/          Public Philippine locality reference data
supabase/migrations/  Database changes and security policies
supabase/functions/   Route resolution and geocoding Edge Functions
qa-checkout-workflow/ Isolated checkout, inventory, order, and analytics tests
qa-phase8/            Administrator model and role-isolation tests
docs/assets/          README banner, branding, and genuine public screenshots
```

## Credits and license

The agricultural harvest hero image is a U.S. Department of Agriculture
photograph credited to USDA Media / Lance Cheung; its source and public-domain
status are documented in
[`public/assets/demo-product-images/ATTRIBUTION.md`](public/assets/demo-product-images/ATTRIBUTION.md).
Representative product-photo credits and license terms are listed in that
same file. SIKLO branding and the carabao mascot are project assets. See
[`LICENSE`](LICENSE) for the repository license.
