/*
 * Copyright © 2026 Fells Code, LLC
 * Licensed under the Apache License, Version 2.0
 * See LICENSE file in the project root for full license information
 */

import type { AuthSessionState } from '@seamless-auth/client';
import { watch } from 'vue';
import {
  useRouter,
  type NavigationGuardWithThis,
  type RouteLocationNormalized,
  type RouteLocationRaw,
  type RouteRecordNormalized,
  type Router,
} from 'vue-router';

import { type SeamlessAuth, useSeamlessAuth } from '../plugin';

export interface RequireAuthOptions {
  /** Where to send someone who is signed out. Defaults to the configured `loginPath`. */
  redirectTo?: RouteLocationRaw;
  /**
   * Roles the user needs, matched the way the auth API matches them (scoped
   * roles such as `org:admin` included). Any one of a list is enough.
   */
  roles?: string | string[];
  /**
   * Where to send a signed-in user without the role. Left out, navigation is
   * refused. It never falls back to `signedInPath`, which may need the same role.
   */
  forbiddenRedirectTo?: RouteLocationRaw;
  /**
   * Where to send a recovery session, which can do nothing but enroll a new
   * factor. Defaults to the configured `enrollmentPath`.
   */
  enrollmentRedirectTo?: RouteLocationRaw;
}

/** A guard for `beforeEnter`, or to call from `router.beforeEach`. */
export type SeamlessAuthGuard = NavigationGuardWithThis<undefined>;

type Decision = true | false | RouteLocationRaw;

function decide(
  auth: SeamlessAuth,
  router: Router,
  options: RequireAuthOptions,
  to: RouteLocationNormalized,
  state: AuthSessionState
): Decision {
  // A server render that was not handed the session cannot tell, and treats
  // the visitor as signed out: rendering the page could put its data in the
  // response. The browser decides again once the application boots there.
  if (state.loading || !state.isAuthenticated) {
    return options.redirectTo ?? auth.loginPath;
  }

  if (state.recoverySession) {
    const enrollment = router.resolve(
      options.enrollmentRedirectTo ?? auth.enrollmentPath
    );

    // Guarding the enrollment route itself must not loop.
    return enrollment.path === to.path ? true : enrollment;
  }

  if (options.roles !== undefined && !auth.hasScopedRole(options.roles)) {
    return options.forbiddenRedirectTo ?? false;
  }

  return true;
}

/** A guard that admitted the current route, kept so it can decide again. */
interface Admission {
  options: RequireAuthOptions;
  /** The route record it guards with `beforeEnter`, or null from `beforeEach`. */
  record: RouteRecordNormalized | null;
  fullPath: string;
}

interface Watched {
  admissions: Map<SeamlessAuthGuard, Admission>;
  navigating: boolean;
}

const watchedRouters = new WeakMap<Router, Watched>();

/**
 * Decides again for the page on screen when who is signed in, or as which
 * organization, changes: a sign-out in another tab, an expired session, a
 * switched organization. vue-router runs a `beforeEnter` guard only on entry,
 * so without this a page stays up after its session is gone.
 */
async function recheck(auth: SeamlessAuth, router: Router, watched: Watched) {
  const state = auth.state.value;

  // A navigation under way runs the guards of where it is going, and one the
  // application starts after a sign-out must not be overridden.
  if (state.loading || watched.navigating) return;

  const current = router.currentRoute.value;

  for (const admission of watched.admissions.values()) {
    const guarding = admission.record
      ? current.matched.includes(admission.record)
      : admission.fullPath === current.fullPath;
    if (!guarding) continue;

    const decision = decide(auth, router, admission.options, current, state);
    if (decision === true) continue;

    // The page cannot stay. Refusing is not enough once it is on screen, so a
    // missing role goes to signedInPath; if that refuses too, the router stays.
    await router.replace(decision === false ? auth.signedInPath : decision);
    return;
  }
}

function remember(
  auth: SeamlessAuth,
  router: Router,
  guard: SeamlessAuthGuard,
  options: RequireAuthOptions,
  to: RouteLocationNormalized
) {
  if (typeof window === 'undefined') return;

  let watched = watchedRouters.get(router);
  if (!watched) {
    const created: Watched = { admissions: new Map(), navigating: true };
    watched = created;
    watchedRouters.set(router, created);
    router.beforeEach(() => {
      created.navigating = true;
    });
    router.afterEach(() => {
      created.navigating = false;
    });
    router.onError(() => {
      created.navigating = false;
    });
    watch(
      // Loading is part of it: a change seen mid-load is decided once it ends.
      [
        () => auth.state.value.loading,
        () => auth.state.value.isAuthenticated,
        () => auth.state.value.user,
        () => auth.state.value.activeOrganization,
        () => auth.state.value.recoverySession,
      ],
      () => void recheck(auth, router, created)
    );
  }

  const record =
    to.matched.find(candidate =>
      ([] as unknown[]).concat(candidate.beforeEnter ?? []).includes(guard)
    ) ?? null;

  watched.admissions.set(guard, { options, record, fullPath: to.fullPath });
}

/**
 * Admits a signed-in user. Waits for the session to be read first, so a page
 * load on a protected route is not bounced to the login screen while the
 * session is still loading. A recovery session is sent to factor enrollment.
 * A user without one of `roles` is sent to `forbiddenRedirectTo`, or refused
 * when there is none.
 *
 * In the browser the guard decides again whenever the session changes while
 * its route is on screen, and moves the page on if it would no longer admit it.
 */
export function requireAuth(options: RequireAuthOptions = {}): SeamlessAuthGuard {
  const guard: SeamlessAuthGuard = async to => {
    // vue-router runs guards inside the application's context, so inject works.
    const auth = useSeamlessAuth();
    const router = useRouter();
    const state = await auth.whenSettled();
    const decision = decide(auth, router, options, to, state);

    if (decision === true) {
      remember(auth, router, guard, options, to);
    }

    return decision;
  };

  return guard;
}

/**
 * Admits someone who is signed out, and sends a signed-in user to the
 * configured `signedInPath`. For the screens that start a sign-in.
 */
export function requireGuest(
  options: { redirectTo?: RouteLocationRaw } = {}
): SeamlessAuthGuard {
  return async () => {
    const auth = useSeamlessAuth();
    const state = await auth.whenSettled();

    if (state.loading) {
      return true;
    }

    return state.isAuthenticated ? (options.redirectTo ?? auth.signedInPath) : true;
  };
}

/** `requireAuth()` with its defaults. */
export const authGuard: SeamlessAuthGuard = requireAuth();

/** `requireGuest()` with its defaults. */
export const guestGuard: SeamlessAuthGuard = requireGuest();
