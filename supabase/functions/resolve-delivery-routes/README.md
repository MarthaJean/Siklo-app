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
