# @seamless-auth/angular

## 0.7.0

### Minor Changes

- cfd9e06: Align the route guards of every binding on one documented behavior (see "Guard behavior" in the `@seamless-auth/client` README).
  - **Svelte (behavior change):** `requireAuth` no longer sends a user without one of `roles` to `signedInPath` when `forbiddenRedirectTo` is left out, which looped when that path needed the same role. It now fails the load with a 403, which renders the application's error page. Pass `forbiddenRedirectTo` to keep redirecting.
  - **Vue and Angular (behavior change):** `requireAuth` now decides again in the browser while its route is on screen whenever the session changes (a sign-out, an expired session, a switched organization, changed roles or recovery state), as the Svelte guards already did. A page it would no longer admit is moved on: to the login screen, to factor enrollment, to `forbiddenRedirectTo`, or to `signedInPath` for a missing role when there is no `forbiddenRedirectTo`.
  - **React:** `@seamless-auth/react/routes` now exports `RequireAuth` and `RequireGuest`, route guards that follow the same rules. They render a `fallback` while the session is read, redirect with `Navigate`, render a `forbidden` element for a missing role without `forbiddenRedirectTo`, and decide again on every change to the session.

### Patch Changes

- 6ab5020: The bundled OAuth callback screen no longer sends an authorization code it has already exchanged. When the screen mounts again with a code it has spent, it shows "This sign-in link has already been used." instead of posting the code a second time, as the Svelte and React screens already do.
- Updated dependencies [99be9db]
  - @seamless-auth/client@0.11.1

## 0.6.0

### Minor Changes

- c6d36c7: Support magic links that carry a code in their fragment (`?token=...#code=...`), ahead of the auth API release that requires it (fells-code/seamless-auth-api#594).
  - `client.confirmMagicLink(token, code?)` sends the code, and `confirmMagicLinkSignIn` takes a `code`.
  - `getMagicLinkConfirmation` reads the new `sameDevice` flag.
  - New flows: `parseMagicLinkUrl(url)` reads `token` from the query and `code` from the fragment, `takeMagicLinkParams()` reads them from the page and strips both from the address bar, and `verifyMagicLinkSignIn({ client, token, code })` verifies the link and confirms at once when it was opened on the device that asked for it.
  - The bundled verify screens in React, Vue, Svelte and Angular strip the link from the address as they start, confirm without asking on the requesting device, and send the code when the reader approves a link opened on another device.
  - React Native re-exports these helpers. Read the incoming link with `Linking`, which keeps the fragment, rather than from route parameters.

  Older APIs keep working: they ignore the code and still sign in a same-device link on the verify call.

- 1b355d5: Send a recovery session to factor enrolment, as the React package already does. A recovery session (after a recovery code or a completed account recovery) can do nothing but enroll a new factor. The bundled login screen now goes straight to `register-passkey` when the session is one, and `requireAuth` redirects it to the new `enrollmentPath` config option (default `/register-passkey`) instead of admitting it, before any role check. The new `enrollmentRedirectTo` guard option overrides that per route, and a guard on the enrolment route itself admits the session rather than looping. Angular's `SeamlessAuth` service gains `redeemRecoveryCode` and `completeAccountRecovery`, which refresh the session afterwards like the other frameworks, so `recoverySession` reflects the new session without calling the client directly.

### Patch Changes

- Updated dependencies [c6d36c7]
  - @seamless-auth/client@0.11.0

## 0.5.1

### Patch Changes

- Updated dependencies [67bba9c]
- Updated dependencies [c82ec0b]
  - @seamless-auth/client@0.10.0

## 0.5.0

### Minor Changes

- de0a386: Add `hasPermission`, `hasAllPermissions`, `hasRole` and `hasOrganizationRole`, which read the permissions and roles the `/users/me` user carries, and a `usePermissions` hook in `@seamless-auth/react`. A permission is held if the instance or the active organization grants it, and `{ organization: true }` counts only the active organization, matching the server's `requirePermission`. Permission and organization role matching is exact, instance roles keep their scoped matching, and an organization role never satisfies an instance role check. Fields an older API leaves out answer false. These are for showing and hiding UI only: the server must still enforce. They reflect the last `/users/me` read, so a change reaches the client when the user is next refreshed.

### Patch Changes

- Updated dependencies [de0a386]
- Updated dependencies [1a9270e]
- Updated dependencies [de0a386]
  - @seamless-auth/client@0.9.0

## 0.4.1

### Patch Changes

- 194af06: The source repository is now `fells-code/seamless-auth-js`. Package `repository`, `bugs` and `homepage` links point at the new name, and releases are published with npm trusted publishing and provenance from that repository.
- b04166c: Publish from the renamed seamless-auth-js repository through npm trusted publishing, so provenance points at the new repository. Refreshes the lockfile for non-breaking dependency advisories. No runtime changes.
- Updated dependencies [194af06]
- Updated dependencies [b04166c]
  - @seamless-auth/client@0.8.1

## 0.4.0

### Minor Changes

- 2f18490: Add authenticator app (TOTP) screens to the Angular binding. Once a sign-in is under way, the login screen offers "Use an authenticator app", which opens the new `authenticator-code` screen (`SaAuthenticatorCode`) and explains a wrong or reused code, a lockout and rate limiting. The new `register-authenticator` screen (`SaRegisterAuthenticator`) shows a QR code, the setup key with a copy button and an `otpauth://` link, verifies the first code, and continues where `register-passkey` does. `register-passkey` offers it to a recovery session, which can no longer skip enrollment, and on a device that cannot register a passkey; enrolling an app lifts the recovery restriction. `SaAuthenticatorAppSettings` is a router-independent settings component that shows whether an app is set up, adds one, and turns it off with a current code. `SaAuthenticatorEnrollment` is exported for custom screens, `SaFallbackOptions` gains an `offerAuthenticator` input and an `authenticator` output, and the `SeamlessAuth` service gains a `recoverySession` signal.

### Patch Changes

- Updated dependencies [e5e6680]
- Updated dependencies [e5e6680]
- Updated dependencies [e5e6680]
- Updated dependencies [44854d0]
- Updated dependencies [e5e6680]
- Updated dependencies [8dbd3d8]
- Updated dependencies [8dbd3d8]
- Updated dependencies [8dbd3d8]
- Updated dependencies [dc52b23]
- Updated dependencies [a5956b0]
  - @seamless-auth/client@0.8.0

## 0.3.1

### Patch Changes

- Updated dependencies [782583c]
- Updated dependencies [e3cf1f9]
  - @seamless-auth/client@0.7.0

## 0.3.0

### Minor Changes

- 59802e2: Add a confirmation step for magic links opened on another device.

  A magic link opened on a device other than the one that asked for it now waits for the reader to approve it (auth API 0.19.0 and later). The bundled verify screens show which kind of device asked and when, and offer "Yes, sign in that device" or "No, this wasn't me". Approving signs in the requesting device and tells the reader to return to it; declining changes nothing.

  `@seamless-auth/client` adds `client.confirmMagicLink(token)`, the `getMagicLinkConfirmation`, `isMagicLinkConfirmationRequired`, `describeMagicLinkDevice`, `magicLinkConfirmationPrompt` and `confirmMagicLinkSignIn` helpers, and the `MagicLinkConfirmation` and `MagicLinkDeviceClass` types. In bearer mode the verify call now sends the sign-in's ephemeral token when one is held. A custom verify screen that treats every failure as an invalid link should check `getMagicLinkConfirmation(error)` first.

  The React Native README describes the new step for apps that handle magic links.

### Patch Changes

- Updated dependencies [59802e2]
  - @seamless-auth/client@0.6.0

## 0.2.0

### Minor Changes

- d1e3310: `authorizedFetch` (and `useAuthorizedFetch`) now sends the session only to `apiHost` and to origins you list in the new `trustedOrigins` option. A request to any other origin rejects with `UntrustedOriginError` and is never sent, so the session cookies, or in React Native the access token, cannot reach a third party through it. Paths, and full URLs on `apiHost`, work as before; a relative URL that does not start with `/` is now refused, and each `trustedOrigins` entry must be a bare `https` origin (`http` only on localhost). If your own API is served from a different origin than the auth adapter, add that origin: `transport: { trustedOrigins: ['https://api.example.com'] }` on the React `AuthProvider`, the `trustedOrigins` prop on the React Native `AuthProvider`, or `trustedOrigins` in `provideSeamlessAuth`, which `seamlessAuthInterceptor` also honours.

### Patch Changes

- bab12a7: `requireAuth` now treats a server render without `initialSession` as signed out and redirects to `loginPath`, instead of admitting, so a protected page's data never renders into a response for a visitor the server could not identify. The browser decides again when the application boots. The OAuth callback and passkey enrolment screens no longer add the base href twice to the destination, and enrolment without a handed-over destination now goes to `signedInPath`. A guard waiting on the session no longer hangs if the application is destroyed first, and the stylesheet export is marked as a side effect so bundlers keep `import '@seamless-auth/angular/seamless-auth.css'`.
- Updated dependencies [d1e3310]
  - @seamless-auth/client@0.5.0

## 0.1.0

### Minor Changes

- 5041bb3: First release of `@seamless-auth/angular`, the Angular binding for Seamless Auth (Angular 20, 21 and 22).
  - `provideSeamlessAuth({ apiHost })` configures the session for a standalone application.
  - `SeamlessAuth` is an injectable service that exposes the session as signals (`user`, `isAuthenticated`, `loading`, and the rest) and observables (`state$`, `user$`, `isAuthenticated$`), plus every auth action.
  - `authGuard`, `guestGuard`, `requireAuth({ roles })` and `requireGuest()` are functional guards for `canActivate`, `canActivateChild` and `canMatch`. Each one waits for the session to be read.
  - `seamlessAuthInterceptor` sends the session cookies with `HttpClient` requests to `apiHost`, and only there.
  - `@seamless-auth/angular/routes` provides standalone sign-in screens (login, email and phone codes, magic link, OAuth callback, passkey login and enrolment) themed with the same `--seamless-*` properties as the React screens.

  The binding uses cookie transport only: tokens stay in the server adapter, and nothing is written where page scripts can read it.

### Patch Changes

- Updated dependencies [5041bb3]
- Updated dependencies [5041bb3]
  - @seamless-auth/client@0.4.0
