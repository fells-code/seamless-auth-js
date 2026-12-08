---
'@seamless-auth/vue': patch
'@seamless-auth/angular': patch
---

The bundled OAuth callback screen no longer sends an authorization code it has already exchanged. When the screen mounts again with a code it has spent, it shows "This sign-in link has already been used." instead of posting the code a second time, as the Svelte and React screens already do.
