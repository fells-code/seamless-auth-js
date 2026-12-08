/*
 * Copyright © 2026 Fells Code, LLC
 * Licensed under the Apache License, Version 2.0
 * See LICENSE file in the project root for full license information
 */

import { isPlatformBrowser } from '@angular/common';
import { ApplicationRef, DestroyRef, inject, NgZone, PLATFORM_ID } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
  type CanActivateFn,
  type CanMatchFn,
  type Route,
  type RouterStateSnapshot,
  type UrlSegment,
  type UrlTree,
} from '@angular/router';
import type { AuthSessionState } from '@seamless-auth/client';

import { SeamlessAuth } from './seamless-auth.service';

export interface RequireAuthOptions {
  /** Where to send someone who is signed out. Defaults to the configured `loginPath`. */
  redirectTo?: string;
  /**
   * Roles the user needs, matched the way the auth API matches them (scoped
   * roles such as `org:admin` included). Any one of a list is enough.
   */
  roles?: string | string[];
  /**
   * Where to send a signed-in user without the role. Left out, navigation is
   * refused. It never falls back to `signedInPath`, which may need the same role.
   */
  forbiddenRedirectTo?: string;
  /**
   * Where to send a recovery session, which can do nothing but enroll a new
   * factor. Defaults to the configured `enrollmentPath`.
   */
  enrollmentRedirectTo?: string;
}

/** A guard usable as `canActivate`, `canActivateChild` or `canMatch`. */
export type SeamlessAuthGuard = CanActivateFn & CanMatchFn;

/**
 * The path a guard is deciding on: the whole URL for `canActivate`, and the
 * segments being matched for `canMatch`.
 */
function targetPath(target: RouterStateSnapshot | UrlSegment[] | undefined): string {
  if (Array.isArray(target)) {
    return `/${target.map(segment => segment.path).join('/')}`;
  }

  return (target?.url ?? '').split(/[?#]/)[0];
}

type Decision = boolean | UrlTree;

function decide(
  auth: SeamlessAuth,
  router: Router,
  options: RequireAuthOptions,
  path: string,
  state: AuthSessionState
): Decision {
  // A server render that was not handed the session cannot tell, and treats
  // the visitor as signed out: rendering the page could put its data in the
  // response. The browser decides again once the application boots there.
  if (state.loading || !state.isAuthenticated) {
    return router.parseUrl(options.redirectTo ?? auth.loginPath);
  }

  if (state.recoverySession) {
    const enrollment = router.parseUrl(
      options.enrollmentRedirectTo ?? auth.enrollmentPath
    );
    const enrollmentPath = router.serializeUrl(enrollment).split(/[?#]/)[0];

    // Guarding the enrollment route itself must not loop.
    return path === enrollmentPath ? true : enrollment;
  }

  if (options.roles !== undefined && !auth.hasScopedRole(options.roles)) {
    return options.forbiddenRedirectTo
      ? router.parseUrl(options.forbiddenRedirectTo)
      : false;
  }

  return true;
}

/** The guards that admitted each route config, kept so they can decide again. */
interface Watched {
  admissions: Map<Route, Map<SeamlessAuthGuard, RequireAuthOptions>>;
  navigating: boolean;
}

const watchedRouters = new WeakMap<Router, Watched>();

function activeConfigs(router: Router): Set<Route> {
  const configs = new Set<Route>();
  const pending = [router.routerState.snapshot.root];

  for (let next = pending.pop(); next; next = pending.pop()) {
    if (next.routeConfig) configs.add(next.routeConfig);
    pending.push(...next.children);
  }

  return configs;
}

/**
 * Decides again for the page on screen when who is signed in, or as which
 * organization, changes: a sign-out in another tab, an expired session, a
 * switched organization. The router runs a guard only on navigation, so
 * without this a page stays up after its session is gone.
 */
function recheck(auth: SeamlessAuth, router: Router, zone: NgZone, watched: Watched) {
  const state = auth.state();

  // A navigation under way runs the guards of where it is going, and one the
  // application starts after a sign-out must not be overridden.
  if (state.loading || watched.navigating) return;

  const path = router.url.split(/[?#]/)[0];

  for (const config of activeConfigs(router)) {
    for (const options of watched.admissions.get(config)?.values() ?? []) {
      const decision = decide(auth, router, options, path, state);
      if (decision === true) continue;

      // The page cannot stay. Refusing is not enough once it is on screen, so a
      // missing role goes to signedInPath; if that refuses too, the router stays.
      const target = decision === false ? router.parseUrl(auth.signedInPath) : decision;
      zone.run(() => void router.navigateByUrl(target, { replaceUrl: true }));
      return;
    }
  }
}

/** What a guard injects up front, since `inject` is gone once it has awaited. */
interface GuardContext {
  auth: SeamlessAuth;
  router: Router;
  zone: NgZone;
  browser: boolean;
  destroyRef: DestroyRef;
}

function remember(
  { auth, router, zone, browser, destroyRef }: GuardContext,
  guard: SeamlessAuthGuard,
  options: RequireAuthOptions,
  config: Route | null
) {
  if (!config || !browser) return;

  let watched = watchedRouters.get(router);
  if (!watched) {
    const created: Watched = { admissions: new Map(), navigating: true };
    watched = created;
    watchedRouters.set(router, created);

    const navigation = router.events.subscribe(event => {
      if (event instanceof NavigationStart) created.navigating = true;
      if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError ||
        event instanceof NavigationSkipped
      ) {
        created.navigating = false;
      }
    });

    let last: unknown[] | null = null;
    const session = auth.state$.subscribe(state => {
      // Loading is part of it: a change seen mid-load is decided once it ends.
      const key = [
        state.loading,
        state.isAuthenticated,
        state.user,
        state.activeOrganization,
        state.recoverySession,
      ];
      const changed = last !== null && key.some((value, i) => value !== last?.[i]);
      last = key;
      if (changed) recheck(auth, router, zone, created);
    });

    destroyRef.onDestroy(() => {
      navigation.unsubscribe();
      session.unsubscribe();
    });
  }

  let guards = watched.admissions.get(config);
  if (!guards) {
    guards = new Map();
    watched.admissions.set(config, guards);
  }
  guards.set(guard, options);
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
  const guard: SeamlessAuthGuard = async (
    route: unknown,
    target?: RouterStateSnapshot | UrlSegment[]
  ): Promise<boolean | UrlTree> => {
    const context: GuardContext = {
      auth: inject(SeamlessAuth),
      router: inject(Router),
      zone: inject(NgZone),
      browser: isPlatformBrowser(inject(PLATFORM_ID)),
      destroyRef: inject(ApplicationRef).injector.get(DestroyRef),
    };
    const state = await context.auth.whenSettled();
    const decision = decide(
      context.auth,
      context.router,
      options,
      targetPath(target),
      state
    );

    if (decision === true) {
      // canActivate and canActivateChild get a snapshot, canMatch the config.
      const config =
        route instanceof ActivatedRouteSnapshot ? route.routeConfig : (route as Route);
      remember(context, guard, options, config ?? null);
    }

    return decision;
  };

  return guard;
}

/**
 * Admits someone who is signed out, and sends a signed-in user to the
 * configured `signedInPath`. For the sign-in screens.
 */
export function requireGuest(options: { redirectTo?: string } = {}): SeamlessAuthGuard {
  return async (): Promise<boolean | UrlTree> => {
    const auth = inject(SeamlessAuth);
    const router = inject(Router);
    const state = await auth.whenSettled();

    if (state.loading) {
      return true;
    }

    return state.isAuthenticated
      ? router.parseUrl(options.redirectTo ?? auth.signedInPath)
      : true;
  };
}

/** `requireAuth()` with its defaults. */
export const authGuard: SeamlessAuthGuard = requireAuth();

/** `requireGuest()` with its defaults. */
export const guestGuard: SeamlessAuthGuard = requireGuest();
