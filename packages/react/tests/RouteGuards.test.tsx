/*
 * Copyright © 2026 Fells Code, LLC
 * Licensed under the Apache License, Version 2.0
 * See LICENSE file in the project root for full license information
 */

import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { AuthProvider, useAuth, type AuthContextType } from '../src/AuthProvider';
import { RequireAuth, RequireGuest } from '../src/routes';
import {
  createAdapter,
  flush,
  signedIn,
  signedOut,
  user,
  type AdapterReply,
} from '../../../test-support/fakeAdapter';

const recovering = { body: { ...(signedIn.body as object), recovery: true } };
const memberOnly = {
  body: { ...(signedIn.body as object), user: { ...user, roles: ['user'] } },
};

let auth: AuthContextType;

function Probe() {
  auth = useAuth();
  return <span data-testid="path">{useLocation().pathname}</span>;
}

const Page = ({ name }: { name: string }) => <p>{name}</p>;

async function visit(url: string, reply: AdapterReply) {
  let session = reply;
  const adapter = createAdapter({ 'GET /users/me': () => session });

  render(
    <AuthProvider apiHost="https://app.example.com" transport={{ fetch: adapter.fetch }}>
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Routes>
          <Route
            path="/login"
            element={<RequireGuest>{<Page name="login" />}</RequireGuest>}
          />
          <Route path="/denied" element={<Page name="denied" />} />
          <Route path="/register-passkey" element={<RequireAuth />}>
            <Route index element={<Page name="enroll" />} />
          </Route>
          <Route element={<RequireAuth fallback={<Page name="loading" />} />}>
            <Route path="/" element={<Page name="home" />} />
          </Route>
          <Route
            path="/org"
            element={
              <RequireAuth roles="org:admin" forbidden={<Page name="forbidden" />}>
                <Page name="org" />
              </RequireAuth>
            }
          />
          <Route
            path="/owners"
            element={
              <RequireAuth roles="org:owner">
                <Page name="owners" />
              </RequireAuth>
            }
          />
          <Route
            path="/billing"
            element={
              <RequireAuth roles="org:owner" forbiddenRedirectTo="/denied">
                <Page name="billing" />
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );

  await settle();

  return {
    async become(next: AdapterReply) {
      session = next;
      await act(async () => {
        await auth.refreshSession();
      });
      await settle();
    },
  };
}

async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await flush();
    });
  }
}

const path = () => screen.getByTestId('path').textContent;

describe('RequireAuth', () => {
  it('renders the fallback until the session is read, then the page', async () => {
    let finish!: (reply: AdapterReply) => void;
    const adapter = createAdapter({
      'GET /users/me': () => undefined,
    });
    const pending = new Promise<AdapterReply>(resolve => (finish = resolve));
    const fetch = (async (...args: Parameters<typeof adapter.fetch>) => {
      const reply = await pending;
      adapter.routes['GET /users/me'] = reply;
      return adapter.fetch(...args);
    }) as typeof adapter.fetch;

    render(
      <AuthProvider apiHost="https://app.example.com" transport={{ fetch }}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<RequireAuth fallback={<Page name="loading" />} />}>
              <Route path="/" element={<Page name="home" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    expect(screen.getByText('loading')).toBeTruthy();
    finish(signedIn);
    await settle();
    expect(screen.getByText('home')).toBeTruthy();
  });

  it('sends a signed-out visitor to the login screen', async () => {
    await visit('/', signedOut);
    expect(path()).toBe('/login');
    expect(screen.getByText('login')).toBeTruthy();
  });

  it('admits a signed-in user', async () => {
    await visit('/', signedIn);
    expect(screen.getByText('home')).toBeTruthy();
  });

  it('keeps a signed-in user off a guest route', async () => {
    await visit('/login', signedIn);
    expect(path()).toBe('/');
  });

  it('admits a user with the role, scoped roles included', async () => {
    await visit('/org', signedIn);
    expect(screen.getByText('org')).toBeTruthy();
  });

  it('renders nothing for a missing role, never the signed-in home', async () => {
    await visit('/owners', signedIn);
    expect(path()).toBe('/owners');
    expect(screen.queryByText('owners')).toBeNull();
  });

  it('sends a missing role to forbiddenRedirectTo when given', async () => {
    await visit('/billing', signedIn);
    expect(path()).toBe('/denied');
  });

  it('sends a recovery session to factor enrollment without looping', async () => {
    await visit('/org', recovering);
    expect(path()).toBe('/register-passkey');
    expect(screen.getByText('enroll')).toBeTruthy();
  });
});

describe('RequireAuth when the session changes', () => {
  it('takes the page down when the session ends', async () => {
    const page = await visit('/', signedIn);
    await page.become(signedOut);
    expect(path()).toBe('/login');
  });

  it('hides a page whose role went away', async () => {
    const page = await visit('/org', signedIn);
    await page.become(memberOnly);
    expect(path()).toBe('/org');
    expect(screen.queryByText('org')).toBeNull();
    expect(screen.getByText('forbidden')).toBeTruthy();
  });

  it('sends a recovery session to factor enrollment', async () => {
    const page = await visit('/', signedIn);
    await page.become(recovering);
    expect(path()).toBe('/register-passkey');
  });
});
