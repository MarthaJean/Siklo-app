# Delivery route resolver

This Supabase Edge Function requests actual `driving-car` road routes from OpenRouteService, caches only the resulting kilometer value, and never returns Seller dispatch coordinates.

Required Supabase Edge Function secret:

```text
OPENROUTESERVICE_API_KEY=<key created in the OpenRouteService dashboard>
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to deployed Supabase Edge Functions by the platform; do not put either in `VITE_*` variables or the frontend.

After the approved migration is applied to a non-production project, set the secret and deploy:

```powershell
supabase secrets set OPENROUTESERVICE_API_KEY="<key>" --project-ref <staging-project-ref>
supabase functions deploy resolve-delivery-routes --project-ref <staging-project-ref>
```

The public browser only invokes `resolve-delivery-routes`; the key stays in the function runtime. Missing configuration, unsupported routes, and provider failures leave the quotation in its explicit routing-unavailable state.

## Pending per-listing route enhancement

The source now accepts an optional `listingId` to choose that listing's public
pickup locality for map previews. Existing requests without it retain the
Seller-level behavior. This is optional for the approved local demonstration,
but required for exact per-listing road previews when one Seller has multiple
pickup localities. The client verifies `origin_label` and uses a clearly labeled
straight-line fallback instead of showing a road route from the wrong locality.

Committing this source does not deploy the hosted function. No deployment,
database migration, secret update, or OAuth change is part of this release.
After separate owner authorization, the exact production deployment operation
from the repository root is:

```powershell
supabase functions deploy resolve-delivery-routes --project-ref lzcrnrjwiitsnoerouov
```

Use the existing project and existing server secrets. Do not run `supabase db
push` or migrate the Groq endpoint as part of this operation.
