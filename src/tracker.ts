// Served as /script.js. Plain ES2017 with no build step, so it must not use backticks or
// "${" (this file is a String.raw template literal). Comments live here, not in the served
// script:
// - flush(): visibilitychange-hidden and pagehide often fire together, so a beacon is sent only
//   when the engaged time grew since the last one.
// - pageview(): each call takes a sequence token; an older response that arrives after a newer
//   SPA navigation must not set eventId.
// - onNavigate(): runs on the next task so a router has swapped the <head> (and the slug meta
//   tag) first, and catches everything so nothing throws into the host page's router.
// - A prerendered page counts its view only when it is shown (prerenderingchange). Until then
//   cfAnalytics.last stays pending, so a counter that awaits it shows up once the page is shown.
//   A resolved null is only for pages that never track (localhost, webdriver, data-auto=false).
// - flush(): sentMs advances only when sendBeacon accepted the beacon, so a refused one is
//   retried on the next flush.
export const TRACKER_JS = String.raw`(function () {
  try {
    var script = document.currentScript;
    if (!script) {
      return;
    }

    var site = script.getAttribute('data-site');
    if (!site) {
      console.warn('cf-analytics: add data-site="your-domain.com" to the script tag');
      return;
    }

    var api = new URL(script.src).origin;
    var host = location.hostname;
    var none = function () {
      return Promise.resolve(null);
    };

    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || /\.local$/.test(host) || navigator.webdriver) {
      window.cfAnalytics = { pageview: none, like: none, stats: none, last: none() };
      return;
    }

    var json = function (request) {
      return request
        .then(function (response) {
          return response.ok ? response.json() : null;
        })
        .catch(function () {
          return null;
        });
    };

    var post = function (path, body, keepalive) {
      return json(fetch(api + path, {
        method: 'POST',
        keepalive: !!keepalive,
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(body),
      }));
    };

    var metaSlug = function () {
      var meta = document.querySelector('meta[name="cf-analytics:slug"]');
      return (meta && meta.getAttribute('content')) || undefined;
    };

    var currentSlug = function () {
      return (metaSlug() || location.pathname.replace(/^\/+|\/+$/g, '') || 'index').toLowerCase();
    };

    var eventId = null;
    var engagedMs = 0;
    var sentMs = 0;
    var visibleSince = null;
    var sequence = 0;

    var startClock = function () {
      visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
    };

    var flush = function () {
      if (visibleSince !== null) {
        engagedMs += Date.now() - visibleSince;
        visibleSince = null;
      }

      if (eventId !== null && engagedMs > sentMs && navigator.sendBeacon) {
        var beacon = JSON.stringify({ site: site, id: eventId, engaged_ms: engagedMs });
        if (navigator.sendBeacon(api + '/api/v1/engagement', beacon)) {
          sentMs = engagedMs;
        }
      }
    };

    var lastPath = null;
    var referrer = document.referrer;

    var pageview = function () {
      var params = new URLSearchParams(location.search);
      var body = {
        site: site,
        path: location.pathname,
        slug: metaSlug(),
        referrer: referrer || undefined,
        utm_source: params.get('utm_source') || undefined,
        utm_medium: params.get('utm_medium') || undefined,
        utm_campaign: params.get('utm_campaign') || undefined,
        ref: params.get('ref') || undefined,
      };
      var slug = currentSlug();
      var token = ++sequence;
      lastPath = location.pathname;
      referrer = location.href;
      eventId = null;
      engagedMs = 0;
      sentMs = 0;
      startClock();

      var promise = post('/api/v1/event', body, true).then(function (data) {
        if (token === sequence && data && data.id) {
          eventId = data.id;
        }

        var detail = data ? { slug: slug, views: data.views, likes: data.likes } : null;
        document.dispatchEvent(new CustomEvent('cf-analytics:pageview', { detail: detail }));
        return data;
      });
      window.cfAnalytics.last = promise;
      return promise;
    };

    var like = function (count, opts) {
      var options = opts || {};
      var body = { site: site, slug: options.slug || metaSlug(), path: location.pathname, count: count || 1 };
      return post('/api/v1/likes', body, options.keepalive);
    };

    var stats = function (slug) {
      var query = '?site=' + encodeURIComponent(site) + '&slug=' + encodeURIComponent(slug || currentSlug());
      return json(fetch(api + '/api/v1/stats' + query));
    };

    window.cfAnalytics = { pageview: pageview, like: like, stats: stats, last: none() };

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        startClock();
      } else {
        flush();
      }
    });
    window.addEventListener('pagehide', flush);

    if (script.getAttribute('data-auto') === 'false') {
      return;
    }

    var onNavigate = function () {
      setTimeout(function () {
        try {
          if (location.pathname === lastPath) {
            return;
          }

          flush();
          pageview();
        } catch (error) {
        }
      }, 0);
    };

    var pushState = history.pushState;
    history.pushState = function () {
      var result = pushState.apply(this, arguments);
      onNavigate();
      return result;
    };
    window.addEventListener('popstate', onNavigate);

    if (document.prerendering) {
      var resolveFirst;
      window.cfAnalytics.last = new Promise(function (resolve) {
        resolveFirst = resolve;
      });
      document.addEventListener('prerenderingchange', function () {
        resolveFirst(pageview());
      }, { once: true });
    } else {
      pageview();
    }
  } catch (error) {
  }
})();
`;
