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

## Per-listing route previews

The function accepts an optional `listingId` to choose that listing's public
pickup location for map previews. Requests without it keep the Seller-level
behavior. The client verifies `origin_label` and uses a clearly labeled
straight-line fallback instead of showing a route from the wrong place.

This version is deployed to project `lzcrnrjwiitsnoerouov`. Committing a change
here does not deploy it; after owner authorization, deploy from the repository
root with:

```powershell
supabase functions deploy resolve-delivery-routes --project-ref lzcrnrjwiitsnoerouov
```
