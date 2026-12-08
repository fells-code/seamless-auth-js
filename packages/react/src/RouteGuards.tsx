/*
 * Copyright © 2026 Fells Code, LLC
 * Licensed under the Apache License, Version 2.0
 * See LICENSE file in the project root for full license information
 */

import React, { type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@/AuthProvider';
import { authRoutePaths } from '@/authRoutePaths';

export interface RequireAuthProps {
  /** Where to send someone who is signed out. Defaults to the `login` screen. */
  redirectTo?: string;
  /**
   * Roles the user needs, matched the way the auth API matches them (scoped
   * roles such as `org:admin` included). Any one of a list is enough.
   */
  roles?: string | string[];
  /**
   * Where to send a signed-in user without the role. Left out, `forbidden` is
   * rendered instead. It never falls back to the signed-in home, which may need
   * the same role.
   */
  forbiddenRedirectTo?: string;
  /**
   * Where to send a recovery session, which can do nothing but enroll a new
   * factor. Defaults to the `register-passkey` screen.
   */
  enrollmentRedirectTo?: string;
  /** Rendered while the session is still being read. Nothing by default. */
  fallback?: ReactNode;
  /** Rendered for a user without the role when there is no `forbiddenRedirectTo`. */
  forbidden?: ReactNode;
  /** The protected content. Left out, it renders the matched child route. */
  children?: ReactNode;
}

/**
 * Renders its children for a signed-in user, as a layout route element or a
 * wrapper. It waits for the session to be read, so reloading a protected page
 * does not bounce a signed-in user, and decides again on every change to the
 * session, so a sign-out elsewhere takes the page down. A recovery session is
 * sent to factor enrollment. A server render without an `initialSession`
 * cannot see the session and renders `fallback`.
 */
export function RequireAuth({
  redirectTo = authRoutePaths.login,
  roles,
  forbiddenRedirectTo,
  enrollmentRedirectTo = authRoutePaths.registerPasskey,
  fallback = null,
  forbidden = null,
  children,
}: RequireAuthProps) {
  const { loading, isAuthenticated, recoverySession, hasScopedRole } = useAuth();
  const { pathname } = useLocation();
  const content = children ?? <Outlet />;

  if (loading) {
    return <>{fallback}</>;
  }

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  if (recoverySession) {
    // Guarding the enrollment route itself must not loop.
    return pathname === enrollmentRedirectTo ? (
      <>{content}</>
    ) : (
      <Navigate to={enrollmentRedirectTo} replace />
    );
  }

  if (roles !== undefined && !hasScopedRole(roles)) {
    return forbiddenRedirectTo === undefined ? (
      <>{forbidden}</>
    ) : (
      <Navigate to={forbiddenRedirectTo} replace />
    );
  }

  return <>{content}</>;
}

export interface RequireGuestProps {
  /** Where to send a signed-in user. Defaults to `/`, where the screens go after sign-in. */
  redirectTo?: string;
  /** Rendered while the session is still being read. Nothing by default. */
  fallback?: ReactNode;
  /** The sign-in content. Left out, it renders the matched child route. */
  children?: ReactNode;
}

/**
 * Renders its children for someone who is signed out, and sends a signed-in
 * user on. For the screens that start a sign-in.
 */
export function RequireGuest({
  redirectTo = '/',
  fallback = null,
  children,
}: RequireGuestProps) {
  const { loading, isAuthenticated } = useAuth();

  if (loading) {
    return <>{fallback}</>;
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  return <>{children ?? <Outlet />}</>;
}
