/*
 * Copyright © 2026 Fells Code, LLC
 * Licensed under the Apache License, Version 2.0
 * See LICENSE file in the project root for full license information
 */

import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import {
  createMemoryHistory,
  createRouter,
  RouterView,
  type RouteRecordRaw,
} from 'vue-router';

import { createSeamlessAuth, type SeamlessAuth } from '../src';
import { SEAMLESS_AUTH_KEY } from '../src/plugin';
import { authGuard, guestGuard, requireAuth } from '../src/router';
import {
  createAdapter,
  signedIn,
  signedOut,
  user,
  type AdapterReply,
} from '../../../test-support/fakeAdapter';

const Page = defineComponent({ setup: () => () => h('p', 'page') });

const recovering = { body: { ...(signedIn.body as object), recovery: true } };

async function visitAll(session: typeof signedIn | typeof recovering, urls: string[]) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Page, beforeEnter: authGuard },
      { path: '/login', component: Page, beforeEnter: guestGuard },
      { path: '/denied', component: Page },
      { path: '/org', component: Page, beforeEnter: requireAuth({ roles: 'org:admin' }) },
      {
        path: '/admin',
        component: Page,
        beforeEnter: requireAuth({ roles: 'org:owner' }),
      },
      {
        path: '/billing',
        component: Page,
        beforeEnter: requireAuth({ roles: 'org:owner', forbiddenRedirectTo: '/denied' }),
      },
      { path: '/register-passkey', component: Page, beforeEnter: authGuard },
      { path: '/enroll', component: Page },
      {
        path: '/settings',
        component: Page,
        beforeEnter: requireAuth({ enrollmentRedirectTo: '/enroll' }),
      },
    ],
  });

  const adapter = createAdapter({ 'GET /users/me': session });
  mount(RouterView, {
    global: {
      plugins: [
        router,
        createSeamlessAuth({ apiHost: 'https://app.example.com', fetch: adapter.fetch }),
      ],
    },
  });

  const results: string[] = [];
  for (const url of urls) {
    await router.push(url);
    await flushPromises();
    results.push(router.currentRoute.value.fullPath);
  }
  return results;
}

describe('guards', () => {
  it('sends a signed-out visitor to the login screen after the session is read', async () => {
    expect(await visitAll(signedOut, ['/'])).toEqual(['/login']);
  });

  it('admits a signed-in user and keeps them off the login screen', async () => {
    expect(await visitAll(signedIn, ['/', '/login'])).toEqual(['/', '/']);
  });

  it('checks roles, scoped roles included', async () => {
    expect(await visitAll(signedIn, ['/org', '/billing', '/', '/admin'])).toEqual([
      '/org',
      '/denied',
      '/',
      '/',
    ]);
  });

  it('sends a recovery session to factor enrollment, roles or not', async () => {
    expect(await visitAll(recovering, ['/', '/org', '/billing'])).toEqual([
      '/register-passkey',
      '/register-passkey',
      '/register-passkey',
    ]);
  });

  it('admits a recovery session to a guarded enrollment route without looping', async () => {
    expect(await visitAll(recovering, ['/register-passkey'])).toEqual([
      '/register-passkey',
    ]);
  });

  it('takes the enrollment route from the guard options', async () => {
    expect(await visitAll(recovering, ['/settings'])).toEqual(['/enroll']);
  });
});

describe('when the session changes on a guarded page', () => {
  const memberOnly = {
    body: { ...(signedIn.body as object), user: { ...user, roles: ['user'] } },
  };

  async function start(url: string, extraRoutes: RouteRecordRaw[] = []) {
    let session: AdapterReply = signedIn;
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: Page, beforeEnter: authGuard },
        { path: '/login', component: Page, beforeEnter: guestGuard },
        { path: '/public', component: Page },
        { path: '/denied', component: Page },
        {
          path: '/org',
          component: Page,
          children: [
            { path: '', component: Page },
            { path: 'settings', component: Page },
          ],
          beforeEnter: requireAuth({ roles: 'org:admin' }),
        },
        {
          path: '/billing',
          component: Page,
          beforeEnter: requireAuth({
            roles: 'org:admin',
            forbiddenRedirectTo: '/denied',
          }),
        },
        ...extraRoutes,
      ],
    });
    const adapter = createAdapter({ 'GET /users/me': () => session });
    const wrapper = mount(RouterView, {
      global: {
        plugins: [
          router,
          createSeamlessAuth({
            apiHost: 'https://app.example.com',
            fetch: adapter.fetch,
          }),
        ],
      },
    });
    const auth = wrapper.vm.$.appContext.provides[
      SEAMLESS_AUTH_KEY as symbol
    ] as SeamlessAuth;

    await router.push(url);
    await flushPromises();

    return {
      router,
      path: () => router.currentRoute.value.fullPath,
      async become(next: AdapterReply) {
        session = next;
        await auth.refreshSession();
        await flushPromises();
      },
    };
  }

  it('sends the page to the login screen when the session ends', async () => {
    const page = await start('/');
    expect(page.path()).toBe('/');
    await page.become(signedOut);
    expect(page.path()).toBe('/login');
  });

  it('keeps checking a parent guard while moving between its children', async () => {
    const page = await start('/org');
    await page.router.push('/org/settings');
    await flushPromises();
    await page.become(signedOut);
    expect(page.path()).toBe('/login');
  });

  it('moves a page whose role went away to forbiddenRedirectTo, or signedInPath', async () => {
    const billing = await start('/billing');
    await billing.become(memberOnly);
    expect(billing.path()).toBe('/denied');

    const org = await start('/org/settings');
    await org.become(memberOnly);
    expect(org.path()).toBe('/');
  });

  it('sends a recovery session to factor enrollment', async () => {
    const page = await start('/', [{ path: '/register-passkey', component: Page }]);
    await page.become(recovering);
    expect(page.path()).toBe('/register-passkey');
  });

  it('checks a guard run from beforeEach', async () => {
    const page = await start('/public', [{ path: '/private', component: Page }]);
    const guard = requireAuth();
    page.router.beforeEach((to, from) =>
      to.path === '/private' ? guard.call(undefined, to, from, () => undefined) : true
    );
    await page.router.push('/private');
    await flushPromises();
    expect(page.path()).toBe('/private');

    await page.become(signedOut);
    expect(page.path()).toBe('/login');
  });

  it('leaves a page no guard admitted alone', async () => {
    const page = await start('/');
    await page.router.push('/public');
    await flushPromises();
    await page.become(signedOut);
    expect(page.path()).toBe('/public');
  });
});
