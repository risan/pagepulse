// Served as a standalone, minified /script.js. Never block the host page or its router.
// Keep pending measurements with their own view across SPA navigations.
(function () {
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

    // The site owner can turn counting off in their own browser. Nothing is stored for other readers.
    var ignored = false;
    try {
      var url = new URL(location.href);
      var choice = url.searchParams.get('pagepulse');
      if (choice) {
        localStorage.setItem('pagepulse', choice);
        url.searchParams.delete('pagepulse');
        history.replaceState(history.state, '', url);
      }

      ignored = localStorage.getItem('pagepulse') === 'ignore';
    } catch (error) {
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
      // Reading the counters keeps them on the page. Without an event id, nothing else is sent either.
      if (ignored) {
        return stats(body.slug);
      }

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

    var current = null;
    var engagedMs = 0;
    var visibleSince = null;
    var wasVisible = false;
    var maxScroll = null;
    var scrollTimer = null;

    var startClock = function () {
      if (document.visibilityState === 'visible') {
        visibleSince = Date.now();
        wasVisible = true;
      } else {
        visibleSince = null;
      }
    };

    var scrollDepth = function () {
      var doc = document.documentElement;
      var body = document.body;
      var height = Math.max(doc ? doc.scrollHeight || 0 : 0, body ? body.scrollHeight || 0 : 0);
      var view = window.innerHeight || (doc ? doc.clientHeight || 0 : 0);
      if (!(height > 0 && view > 0)) {
        return null;
      }

      var top = window.scrollY || window.pageYOffset || (doc ? doc.scrollTop || 0 : 0);
      return Math.min(100, Math.max(0, Math.round(((top + view) / height) * 100)));
    };

    var updateScroll = function (force) {
      try {
        if (!force && document.visibilityState !== 'visible') {
          return;
        }

        var depth = scrollDepth();
        if (depth !== null && (maxScroll === null || depth > maxScroll)) {
          maxScroll = depth;
        }
      } catch (error) {
      }
    };

    var send = function (path, payload) {
      try {
        if (navigator.sendBeacon) {
          return navigator.sendBeacon(api + path, JSON.stringify(payload));
        }

        post(path, payload, true);
        return true;
      } catch (error) {
        return false;
      }
    };

    var report = function (view) {
      if (view.id && view.pending) {
        view.pending.id = view.id;
        if (send('/api/v1/engagement', view.pending)) {
          view.sentMs = view.pending.engaged_ms;
          view.sentScroll = view.pending.scroll_depth === undefined ? -1 : view.pending.scroll_depth;
          view.pending = null;
        }
      }
    };

    var flush = function (measureScroll) {
      if (visibleSince !== null) {
        engagedMs += Date.now() - visibleSince;
        visibleSince = null;
      }

      if (scrollTimer !== null) {
        clearTimeout(scrollTimer);
        scrollTimer = null;
      }

      if (measureScroll !== false && wasVisible) {
        updateScroll(true);
      }

      if (current && (engagedMs > current.sentMs || (maxScroll !== null && maxScroll > current.sentScroll))) {
        current.pending = { site: site, engaged_ms: engagedMs, scroll_depth: maxScroll === null ? undefined : maxScroll };
        report(current);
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
      if (current) {
        // The router may already have swapped the DOM, so do not sample the previous page here.
        flush(false);
      }

      var view = { sentMs: 0, sentScroll: -1 };
      current = view;
      lastPath = location.pathname;
      referrer = location.href;
      engagedMs = 0;
      wasVisible = false;
      maxScroll = null;
      startClock();

      var promise = post('/api/v1/views', body, true).then(function (data) {
        if (data && data.id) {
          view.id = data.id;
          report(view);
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

    var whenOpened = function (run) {
      if (document.prerendering) {
        document.addEventListener('prerenderingchange', run, { once: true });
      } else {
        run();
      }
    };

    if (script.hasAttribute('data-missing')) {
      whenOpened(function () {
        if (!ignored) {
          post('/api/v1/missing', { site: site, path: location.pathname, referrer: referrer || undefined }, true);
        }
      });
      return;
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        startClock();
      } else {
        flush(true);
      }
    });
    window.addEventListener('load', function () {
      updateScroll(false);
    }, { once: true });
    window.addEventListener('scroll', function () {
      if (scrollTimer !== null) {
        return;
      }

      scrollTimer = setTimeout(function () {
        scrollTimer = null;
        updateScroll(false);
      }, 200);
    }, { passive: true });
    window.addEventListener('pagehide', function () {
      flush(true);
    });

    var outbound = function (event) {
      try {
        if (!current || event.defaultPrevented || event.button !== (event.type === 'click' ? 0 : 1)) {
          return;
        }

        var link = event.target.closest('a[href]');
        if (!link || !/^https?:$/.test(link.protocol)) {
          return;
        }

        var domain = link.hostname.replace(/^www\./, '');
        if (!domain || domain === host.replace(/^www\./, '')) {
          return;
        }

        var repo = domain === 'github.com' &&
          !/^\/(account|auth|join|login|orgs|password_reset|sessions|settings|users)\//i.test(link.pathname) &&
          link.pathname.match(/^\/[a-z0-9-]{1,39}\/[\w.-]{1,100}(?=\/|$)/i);
        var destination = domain + (repo ? repo[0] : '');
        window.cfAnalytics.last.then(function (data) {
          if (data && data.id) {
            send('/api/v1/outbound', { site: site, id: data.id, destination: destination });
          }
        });
      } catch (error) {
      }
    };

    if (script.getAttribute('data-outbound') !== 'false') {
      document.addEventListener('click', outbound, { passive: true });
      document.addEventListener('auxclick', outbound, { passive: true });
    }

    if (script.getAttribute('data-auto') === 'false') {
      return;
    }

    var onNavigate = function () {
      setTimeout(function () {
        try {
          if (location.pathname === lastPath) {
            return;
          }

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
      whenOpened(function () {
        resolveFirst(pageview());
      });
    } else {
      pageview();
    }
  } catch (error) {
  }
})();
