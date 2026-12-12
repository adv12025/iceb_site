# reset-password Edge Function

Deploy once, then the admin **Create reset code** button and the public `/reset`
page work without the service key ever reaching the browser.

## Dashboard (no CLI)

1. Supabase Dashboard → **Edge Functions** → **Create a new function**.
2. Name it exactly `reset-password`.
3. Paste `index.ts` from this folder.
4. Deploy.
5. Open the function's settings and **turn off “Verify JWT”** for this function.
   The code performs its own active-CR check for the `create` action; the
   `reset` action must be reachable by a logged-out student.
6. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically.

## CLI

```powershell
supabase functions deploy reset-password --project-ref <your-project-ref> --no-verify-jwt
```

## Requirements

- Migration `0014_password_reset_codes.sql` must be applied first.
- The calling account for `create` must be an active CR (`profiles.role = 'cr'`
  and `is_active = true`), which the function checks against the JWT.
- Codes are 8 characters, hashed with SHA-256, valid for 15 minutes, single use,
  and disabled after 5 wrong attempts.
- If the function is unavailable, the CR can still fall back to the local
  `backend/scripts/create-students.mjs --reset <roll>` command.
