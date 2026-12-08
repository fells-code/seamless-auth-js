---
'@seamless-auth/client': patch
'@seamless-auth/react': patch
'@seamless-auth/react-native': patch
---

Depend on `@seamless-auth/types` `^0.41.0`, which moves the OIDC edge contract to version 4. The SDK reads none of the OIDC edge schemas, so nothing else changes.
