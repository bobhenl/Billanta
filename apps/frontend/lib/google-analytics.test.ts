// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { CONSENT_CHANGED_EVENT, CONSENT_COOKIE, CONSENT_VERSION } from '@/lib/consent';
import { REGION_STORAGE_KEY } from '@/lib/consent-region';
import { GA_SCRIPT_ID, cleanUrl, resetGaState, startGoogleAnalytics, trackPageView } from '@/lib/google-analytics';

const ID = 'G-TEST123';

/** Just enough of window and document for lib/consent.ts and lib/google-analytics.ts. */
function setup(opts: { url?: string; consent?: boolean | null; cookies?: string[] } = {}) {
  const url = new URL(opts.url ?? 'https://www.billanta.cz/cs/pricing');
  const jar = new Map<string, string>();
  const writes: string[] = [];
  const elements = new Map<string, { id: string; src: string; async: boolean }>();
  const storage = new Map<string, string>();
  const events = new EventTarget();
  let reloads = 0;

  const document = {
    referrer: '',
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    },
    set cookie(line: string) {
      writes.push(line);
      const [pair] = line.split(';');
      const at = pair!.indexOf('=');
      const name = pair!.slice(0, at).trim();
      if (/max-age=0/i.test(line)) jar.delete(name);
      else jar.set(name, pair!.slice(at + 1));
    },
    getElementById: (id: string) => elements.get(id) ?? null,
    createElement: () => ({ id: '', src: '', async: false }),
    head: { appendChild: (el: { id: string; src: string; async: boolean }) => elements.set(el.id, el) }
  };
  const window = {
    location: {
      get href() {
        return url.href;
      },
      get pathname() {
        return url.pathname;
      },
      get hostname() {
        return url.hostname;
      },
      protocol: 'https:',
      reload: () => {
        reloads++;
      }
    },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value)
    },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events)
  } as unknown as Window & Record<string, unknown>;

  Object.assign(globalThis, { window, document });
  // The region answer "banner needed", so nothing runs before a choice and no request is made.
  storage.set(REGION_STORAGE_KEY, JSON.stringify({ banner: true, at: Date.now() }));
  globalThis.fetch = () => Promise.reject(new Error('no network in tests'));
  if (opts.consent != null) {
    jar.set(CONSENT_COOKIE, encodeURIComponent(JSON.stringify({ v: CONSENT_VERSION, analytics: opts.consent })));
  }
  for (const cookie of opts.cookies ?? []) document.cookie = cookie;
  writes.length = 0;

  return {
    window,
    jar,
    writes,
    script: () => elements.get(GA_SCRIPT_ID),
    calls: () => ((window.dataLayer as IArguments[] | undefined) ?? []).map((args) => Array.from(args)),
    pageViews: () =>
      ((window.dataLayer as IArguments[] | undefined) ?? [])
        .map((args) => Array.from(args))
        .filter((args) => args[0] === 'event' && args[1] === 'page_view'),
    navigate: (to: string) => {
      const next = new URL(to, url);
      url.pathname = next.pathname;
      url.search = next.search;
    },
    reloads: () => reloads,
    consent: (analytics: boolean) =>
      window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT, { detail: { v: CONSENT_VERSION, analytics } }))
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Google Analytics loading', () => {
  beforeEach(() => resetGaState());

  it('loads nothing without a measurement ID, even with consent', async () => {
    const env = setup({ consent: true });
    startGoogleAnalytics(undefined, '/cs/pricing');
    startGoogleAnalytics('', '/cs/pricing');
    await settle();
    assert.equal(env.script(), undefined);
    assert.equal(env.window.gtag, undefined);
  });

  it('loads nothing before the visitor has answered the banner', async () => {
    const env = setup({ consent: null });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    assert.equal(env.script(), undefined);
    assert.equal(env.window.gtag, undefined);
  });

  it('loads nothing after "essential only"', async () => {
    const env = setup({ consent: false });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    assert.equal(env.script(), undefined);
  });

  it('loads nothing on the pupils\' pages, whatever the consent says', async () => {
    for (const path of ['/cs/for-schools', '/sk/join/ABC123', '/en/security/confidential']) {
      resetGaState();
      const env = setup({ url: `https://www.billanta.cz${path}`, consent: true });
      startGoogleAnalytics(ID, path);
      await settle();
      assert.equal(env.script(), undefined, path);
    }
  });

  it('with consent: Consent Mode defaults all denied, grants analytics only, then one page view', async () => {
    const env = setup({ consent: true });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();

    assert.equal(env.script()?.src, `https://www.googletagmanager.com/gtag/js?id=${ID}`);
    const calls = env.calls();
    const defaults = calls.findIndex((args) => args[0] === 'consent' && args[1] === 'default');
    const config = calls.findIndex((args) => args[0] === 'config');
    assert.ok(defaults >= 0 && defaults < config, 'consent default comes before config');
    assert.deepEqual(calls[defaults]![2], {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    const updates = calls.filter((args) => args[0] === 'consent' && args[1] === 'update');
    assert.deepEqual(updates, [['consent', 'update', { analytics_storage: 'granted' }]]);
    assert.deepEqual(calls[config]![2], {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: 60 * 60 * 24 * 395
    });
    assert.equal(env.pageViews().length, 1);
  });

  it('starts after a later "accept" on the same page', async () => {
    const env = setup({ consent: null });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    assert.equal(env.script(), undefined);
    env.consent(true);
    assert.ok(env.script());
  });

  it('on withdrawal: denies storage, disables the tag and deletes _ga cookies on host and parent domain', async () => {
    const env = setup({ consent: true, cookies: ['_ga=GA1.1.1', '_ga_TEST123=GS1.1', 'NEXT_LOCALE=cs'] });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    env.consent(false);

    assert.deepEqual(env.calls().at(-1), ['consent', 'update', { analytics_storage: 'denied' }]);
    assert.equal(env.window[`ga-disable-${ID}`], true);
    assert.deepEqual([...env.jar.keys()], [CONSENT_COOKIE, 'NEXT_LOCALE']);
    for (const name of ['_ga', '_ga_TEST123']) {
      assert.ok(env.writes.includes(`${name}=; Max-Age=0; Path=/`), `${name} host`);
      assert.ok(env.writes.includes(`${name}=; Max-Age=0; Path=/; Domain=.billanta.cz`), `${name} apex`);
      assert.ok(env.writes.includes(`${name}=; Max-Age=0; Path=/; Domain=.www.billanta.cz`), `${name} www`);
    }
    // No page view while disabled.
    env.navigate('/cs/about');
    trackPageView(ID);
    assert.equal(env.pageViews().length, 1);
  });

  it('a new "accept" after withdrawal grants storage again and counts the page once', async () => {
    const env = setup({ consent: true });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    env.consent(false);
    env.navigate('/cs/about');
    trackPageView(ID);
    env.consent(true);

    assert.deepEqual(env.calls().filter((args) => args[0] === 'consent' && args[1] === 'update').at(-1), [
      'consent',
      'update',
      { analytics_storage: 'granted' }
    ]);
    assert.equal(env.window[`ga-disable-${ID}`], false);
    assert.deepEqual(
      env.pageViews().map((args) => (args[2] as { page_location: string }).page_location),
      ['https://www.billanta.cz/cs/pricing', 'https://www.billanta.cz/cs/about']
    );
  });

  it('client-side navigation into a pupils\' page stops the tag and reloads', async () => {
    const env = setup({ consent: true });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    env.navigate('/cs/for-schools');
    startGoogleAnalytics(ID, '/cs/for-schools');
    trackPageView(ID);
    assert.equal(env.reloads(), 1);
    assert.equal(env.window[`ga-disable-${ID}`], true);
    assert.equal(env.pageViews().length, 1);
  });
});

describe('Google Analytics page views', () => {
  beforeEach(() => resetGaState());

  it('counts the first page once and each new path once', async () => {
    const env = setup({ consent: true });
    trackPageView(ID); // the route effect runs before the tag has loaded
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    trackPageView(ID); // a re-render on the same path
    assert.equal(env.pageViews().length, 1);

    env.navigate('/cs/about');
    trackPageView(ID);
    env.navigate('/cs/about?tab=team');
    trackPageView(ID);
    const views = env.pageViews();
    assert.equal(views.length, 2);
    assert.deepEqual(views[1]![2], {
      page_location: 'https://www.billanta.cz/cs/about',
      page_referrer: 'https://www.billanta.cz/cs/pricing'
    });
  });

  it('never counts a pupils\' page, even if the tag is still running', async () => {
    const env = setup({ consent: true });
    startGoogleAnalytics(ID, '/cs/pricing');
    await settle();
    env.navigate('/cs/join/ABC123');
    trackPageView(ID);
    assert.equal(env.pageViews().length, 1);
  });

  it('never reports a query string a visitor could have filled in', async () => {
    const env = setup({ url: 'https://www.billanta.cz/cs/search?q=jan%40example.com&utm_source=news#x', consent: true });
    startGoogleAnalytics(ID, '/cs/search');
    await settle();
    const params = env.pageViews()[0]![2] as { page_location: string };
    assert.equal(params.page_location, 'https://www.billanta.cz/cs/search?utm_source=news');
    assert.ok(!JSON.stringify(env.calls()).includes('example.com'));
  });

  it('cleanUrl keeps utm tags only', () => {
    assert.equal(cleanUrl('https://x.cz/a?email=a%40b.cz&utm_campaign=c&utm_medium=m#frag'), 'https://x.cz/a?utm_medium=m&utm_campaign=c');
    assert.equal(cleanUrl('https://x.cz/a?token=abc'), 'https://x.cz/a');
    assert.equal(cleanUrl(''), '');
  });
});
