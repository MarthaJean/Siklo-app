# Google authentication status

The owner reports that the Google Cloud Web client, Supabase Google provider credentials, Google callback, and `http://localhost:1212/auth/complete` redirect are configured for project `lzcrnrjwiitsnoerouov`. The owner's Supabase dashboard screenshot shows Google enabled. A live OAuth return has not been verified. Do not put OAuth secrets in frontend variables, source, screenshots, or Git.

The frontend OAuth callback, roleless account completion page, and migration are present. The approved migration has been applied to the configured backend. `VITE_GOOGLE_AUTH_READY` enables the buttons for this backend, but does not itself configure Google or verify a live OAuth return.

## Deployment status

The available `Siklo Staging` project was not a current-schema test target, so the owner authorized a transaction-only production validation. Buyer/Seller email signup, Administrator metadata stripping, roleless Google signup, Buyer/Seller completion, immutable returning roles, duplicate usernames, and rejection of incomplete or anonymous completion all passed. Explicit rollback left no completion RPC or synthetic users/identities. The completion view calls `refreshSession()` and verifies the refreshed role through `getCurrentUser()`; a live session refresh still requires browser OAuth.

The owner approved and the single migration `supabase/migrations/20261129100000_google_account_completion.sql` was applied to production project `lzcrnrjwiitsnoerouov` through the Supabase SQL Editor. Read-only verification confirms roles 1=`admin`, 2=`seller`, 3=`user`, the signup trigger remains attached, the completion RPC is `SECURITY DEFINER`, `anon` cannot execute it, and `authenticated` can. No existing account rows or role mappings were changed.

The SQL Editor deployment did not update `supabase_migrations.schema_migrations`: its latest recorded version remains `20261128120000`. Reconcile migration history before any future CLI push; do not run a blanket migration push.

`VITE_GOOGLE_AUTH_READY=true` is set in the local, ignored `.env.local` and in the sanitized template for the existing configured backend. Google buttons are enabled on both sign-in and sign-up pages, and `http://localhost:1212` is responding. No live OAuth return has been demonstrated. The owner should manually test account selection, new Buyer and Seller completion, returning Google login, existing email/password login, and sign-out. Keep existing email and recovery authentication enabled.
