# SIKLO deployment handover

For whoever manages the SIKLO Vercel project and GitHub repository.
State as of 11 December 2026.

| Item | Value |
| --- | --- |
| Website | https://siklo-black.vercel.app |
| Vercel project | `siklo`, in scope `mlems-projects-bac24e73` |
| Repository | `github.com/MarthaJean/Siklo-app`, production branch `main` |
| Supabase project | `lzcrnrjwiitsnoerouov` |
| Release branch (local, not pushed) | `release/hosted-ai-2026-12-11`, built on `f7a57cf` |

## 1. Bring the live site back (do this first)

The website currently shows a blank page. The deployed build was made without the
Supabase settings, so the app stops with "Missing Supabase configuration".

In Vercel, open the project, then **Settings → Environment Variables**, and add
these for **Production** and **Preview**:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://lzcrnrjwiitsnoerouov.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The anon (publishable) key: Supabase dashboard → Project Settings → API keys. Not the service-role or secret key. |
| `VITE_GOOGLE_AUTH_READY` | `true` (shows the Google sign-in button) |

Then **Deployments → latest production deployment → ⋯ → Redeploy**. Variables
only take effect in a new build. Open the website and check that the home page
appears. This step needs no code change.

## 2. Add the AI settings

Add these for **Production** and **Preview**:

| Name | Value |
| --- | --- |
| `GROQ_API_KEY` | A **new** key from console.groq.com/keys. Mark it Sensitive. Revoke the old key: it was shared in a chat. |
| `GROQ_MODEL` | `qwen/qwen3.8-27b` |

Never create `VITE_GROQ_API_KEY`: anything starting with `VITE_` is sent to every
visitor's browser. The routing key (`OPENROUTESERVICE_API_KEY`) stays in
Supabase and is not needed in Vercel.

## 3. Publish the release

The developer account `chsrtian` cannot currently push to the repository. The
repository owner can fix that under **Settings → Collaborators → Add people →
`chsrtian`**, and `chsrtian` accepts the invitation. Then, from the project
folder on the developer's computer:

```powershell
git push https://chsrtian@github.com/MarthaJean/Siklo-app.git release/hosted-ai-2026-12-11
```

Use this full address, not `git push origin`: the saved `origin` address signs in
as a different account.

Open a pull request into `main`. Vercel builds a preview for it. Run the checks
below on the preview, then merge. Merging deploys to the live site.

## 4. Check the deployment

1. The home page appears, and a Buyer and a Seller can sign in.
2. Seller → Add Listing: AI suggestions work from a description and from a photo.
3. Buyer → a product: **Translate** works and **Show original** restores the text.
4. Refreshing the browser on **My Orders** or **My Listings** does not show a 404.
5. The AI endpoint refuses visitors who are not signed in. This should print `401`:

   ```powershell
   curl.exe -s -o NUL -w "%{http_code}" -X POST https://siklo-black.vercel.app/api/ai/translate -H "Content-Type: application/json" -d "{}"
   ```

6. Supabase → Authentication → URL Configuration: the redirect list includes
   `https://siklo-black.vercel.app/auth/complete` and
   `https://siklo-black.vercel.app/auth/recovery`. This setting has not been
   verified; test Google sign-in and "Forgot password" on the live site.

Preview deployments have their own address, so Google sign-in and password
recovery may not return to a preview unless that address is allowed in Supabase.
Email and password sign-in works either way.

## Rolling back

In Vercel → **Deployments**, choose an earlier working deployment and use
**Instant Rollback** (or **Promote to Production**). The deployment that was live
on 11 December (`f7a57cf`) is the blank one, so rolling back to it only helps
after it has been rebuilt with the settings in step 1.

Do not roll back the database.

## Already done in Supabase: do not repeat

- Migration `20261209100000_detailed_listing_pickup_locations.sql`
- Migration `20261209110000_verified_product_ratings.sql`
- Edge Function `resolve-delivery-routes` (version 9)

## How the hosted AI works

- `api/ai/listing-suggestions.ts` and `api/ai/translate.ts` are Vercel Functions.
  They call the same code in `server/` that local development uses.
- Every request needs a signed-in user. Listing suggestions are limited to
  Sellers, checked on the server against Supabase.
- Requests over 4.5 MB are refused; the app shrinks photos before sending.
- Each user is limited to 10 listing suggestions per 10 minutes and 30
  translations per 5 minutes. These counters are per server instance, so they
  slow abuse down but are not a hard quota. Groq's own plan limits also apply.

## Running it locally (developers only)

```powershell
npm.cmd ci
npm.cmd run dev -- --port 1212 --strictPort
```

Copy `.env.example` to `.env.local` and fill in the values. Never commit
`.env.local`.
