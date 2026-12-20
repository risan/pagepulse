// Served as /script.js. Plain ES2017 with no build step, so it must not use backticks or
// "${" (this file is a String.raw template literal).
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
    var visibleSince = null;

    var startClock = function () {
      visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
    };

    var flush = function () {
      if (visibleSince !== null) {
        engagedMs += Date.now() - visibleSince;
        visibleSince = null;
      }

      if (eventId !== null && engagedMs > 0 && navigator.sendBeacon) {
        navigator.sendBeacon(api + '/api/v1/engagement', JSON.stringify({ site: site, id: eventId, engaged_ms: engagedMs }));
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
      lastPath = location.pathname;
      referrer = location.href;
      eventId = null;
      engagedMs = 0;
      startClock();

      var promise = post('/api/v1/event', body, true).then(function (data) {
        if (data && data.id) {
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
      if (location.pathname === lastPath) {
        return;
      }

      flush();
      pageview();
    };

    var pushState = history.pushState;
    history.pushState = function () {
      var result = pushState.apply(this, arguments);
      onNavigate();
      return result;
    };
    window.addEventListener('popstate', onNavigate);

    pageview();
  } catch (error) {
    // Never break the host page.
  }
})();
`;
