# Update your existing SIKLO installation

You do not need to clone SIKLO again or reinstall the whole system. Keep your
existing Supabase project and account settings.

## 1. Stop SIKLO and open your existing folder

Press **Ctrl+C** in the terminal currently running SIKLO. In VS Code choose
**File > Open Folder** and select your existing SIKLO project (the folder
containing `package.json`). Choose **Terminal > New Terminal**, then select
**PowerShell**.

## 2. Check and download the update

Run:

```powershell
git status --short
git branch --show-current
git remote get-url origin
```

The repository must be `MarthaJean/Siklo-app` on GitHub. If it points elsewhere,
stop and ask the owner. Do not change it blindly.

If `git status --short` lists files, first save a private backup of your entire
project outside this folder (including `.env.local`; you can omit `node_modules`
and `dist`). Ask the owner to help preserve and merge those changes. **Do not
delete files, reset, force-pull, or commit credentials to make the update work.**
Continue with the commands below once the working tree is clean. If you have
local commits on another branch, keep that branch; switching branches does not
delete it.

```powershell
git fetch origin
git switch main
$sikloBeforeUpdate = git rev-parse HEAD
git pull --ff-only origin main
git diff --name-only $sikloBeforeUpdate HEAD -- package.json package-lock.json
```

Run each command in order and stop if one reports an error. If `main` does not
exist locally, use `git switch --track origin/main` instead of `git switch main`.
If Git reports conflicts, diverged history, or files that would be overwritten,
leave them intact and send the error text to the owner. `--ff-only` intentionally
stops rather than overwriting your work.

The final command checks whether the downloaded update changes dependencies.
This AI/location release has **no dependency changes from the preceding
production release**. If the command prints nothing and your app previously
started normally, skip installation. If it lists either file (for example, you
also downloaded older updates), or dependencies are missing, run:

```powershell
npm.cmd ci
```

This installs the locked packages; it does not reinstall SIKLO or change your
account data. Do not delete `package-lock.json`.

## 3. Add the privately supplied Groq key

In VS Code's Explorer, find `.env.local` directly beside `package.json`, not
inside `src`. If it is missing, create it with **New File > .env.local**, or run:

```powershell
if (-not (Test-Path -LiteralPath .env.local)) { Copy-Item .env.example .env.local }
```

If you created the file, obtain the existing project's Supabase public URL/key
from the owner and fill in those placeholders. The project is
`lzcrnrjwiitsnoerouov`; do not create or switch projects.

**Preserve all existing Supabase and other environment variables.** Add or
update these two entries, avoiding duplicate entries:

```ini
GROQ_API_KEY=PASTE_PROVIDED_API_KEY_HERE
GROQ_MODEL=qwen/qwen3.8-27b
```

Replace `PASTE_PROVIDED_API_KEY_HERE` with the actual key the owner sends you
privately. Keep the model exactly as shown. Press **Ctrl+S** to save.

Never upload or commit `.env.local` to GitHub, include it in screenshots, or use
`VITE_GROQ_API_KEY`. The Groq key is loaded only by SIKLO's local server.

## 4. Start SIKLO

```powershell
npm.cmd run dev -- --port 1212 --strictPort
```

Wait for the ready message and open **http://localhost:1212**. Keep the terminal
open. After every environment-file edit, press **Ctrl+C** and run this command
again. The AI endpoint requires this development server; uploading the built
static files to a website does not automatically run it.

## 5. Try the update

- Sign in as **Seller**, open **Add Listing**, and generate suggestions from a
  biowaste photo, a short description, or both. Apply the suggestions, review
  and edit them, then fill in your own price and stock before publishing.
- Sign in as **Buyer**. Confirm your saved location and nearby recommendations.
  Try **Nearest first**, **Farthest first**, and a distance filter. Open a
  product-specific map. Changing your saved location refreshes proximity.
- Some road routes may show an explicitly labeled straight-line fallback,
  particularly for a Seller with products in different pickup cities. The owner
  handles the optional hosted routing update; no client database commands are
  required.

## Quick fixes

| Problem | What to do |
| --- | --- |
| Git update refuses or reports conflicts | Stop; keep your files and private backup. Send the error to the owner. Never use reset, force-push, or delete your changes. |
| A package or Vite is missing | In the folder containing `package.json`, run `npm.cmd ci`, then start again. |
| `.env.local` is missing | Create it as in step 3, preserve/restore the existing Supabase settings, add the Groq entries, and restart. |
| Incorrect key or AI credentials unavailable | Check that you replaced the placeholder with the privately supplied key and saved the file. Restart; ask the owner for a valid key if it still fails. Do not send the key in error screenshots. |
| Groq rate limit | Wait a few minutes and retry once, or continue entering the listing manually. If it persists, contact the owner. |
| AI service unavailable | Confirm internet access, Seller sign-in, the key/model entries, and that the development server is running. Restart after changes. Sign out/in if the session expired; continue manually if the provider is unavailable. |
| Port 1212 is occupied | Find your other SIKLO terminal and press Ctrl+C there. Retry the startup command. Do not terminate an unfamiliar process; ask the owner if you cannot identify it. |
| Browser cannot connect | Keep the running terminal open, wait for its ready message, and use exactly `http://localhost:1212`. |
