---
'@seamless-auth/svelte': minor
'@seamless-auth/vue': minor
'@seamless-auth/angular': minor
'@seamless-auth/react': minor
---

Align the route guards of every binding on one documented behavior (see "Guard behavior" in the `@seamless-auth/client` README).

- **Svelte (behavior change):** `requireAuth` no longer sends a user without one of `roles` to `signedInPath` when `forbiddenRedirectTo` is left out, which looped when that path needed the same role. It now fails the load with a 403, which renders the application's error page. Pass `forbiddenRedirectTo` to keep redirecting.
- **Vue and Angular (behavior change):** `requireAuth` now decides again in the browser while its route is on screen whenever the session changes (a sign-out, an expired session, a switched organization, changed roles or recovery state), as the Svelte guards already did. A page it would no longer admit is moved on: to the login screen, to factor enrollment, to `forbiddenRedirectTo`, or to `signedInPath` for a missing role when there is no `forbiddenRedirectTo`.
- **React:** `@seamless-auth/react/routes` now exports `RequireAuth` and `RequireGuest`, route guards that follow the same rules. They render a `fallback` while the session is read, redirect with `Navigate`, render a `forbidden` element for a missing role without `forbiddenRedirectTo`, and decide again on every change to the session.
