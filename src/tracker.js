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
      console.warn('cf-analytics: the script tag needs data-site');
      return;
    }

    var api = new URL(script.src).origin;
    var host = location.hostname;
    var none = function () {
      return Promise.resolve(null);
    };

    if (/^(localhost|127\.0\.0\.1|\[::1])$|\.local$/.test(host) || navigator.webdriver) {
      window.cfAnalytics = { pageview: none, like: none, click: none, stats: none, last: none() };
      return;
    }

    // The site owner can turn counting off in their own browser. Nothing is stored for other readers.
    var choice = new URLSearchParams(location.search).get('pagepulse');
    if (choice !== 'ignore' && choice !== 'count') {
      choice = null;
    }

    // Read for each event: the choice can change after a prerendered page was loaded. The choice in
    // the address counts even when the browser blocks storage.
    var ignored = function () {
      try {
        return (choice || localStorage.getItem('pagepulse')) === 'ignore';
      } catch (error) {
      }
    };

    var json = function (path, init) {
      return fetch(api + path, init)
        .then(function (response) {
          return response.ok ? response.json() : null;
        })
        .catch(none);
    };

    var write = function (path, body, keepalive) {
      return json(path, {
        method: 'POST',
        keepalive: !!keepalive,
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(body),
      });
    };

    // Not counted: the same answer with the current counters. Without an id, nothing else is sent either.
    var post = function (path, body, keepalive) {
      return ignored()
        ? stats(body.slug).then(function (data) {
          return data && { ok: true, id: null, views: data.views, likes: data.likes };
        })
        : write(path, body, keepalive);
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
      visibleSince = null;
      if (document.visibilityState === 'visible') {
        visibleSince = Date.now();
        wasVisible = true;
      }
    };

    var scrollDepth = function () {
      var doc = document.documentElement || {};
      var body = document.body || {};
      var height = Math.max(doc.scrollHeight || 0, body.scrollHeight || 0);
      var view = window.innerHeight || doc.clientHeight;
      if (!(height > 0 && view > 0)) {
        return null;
      }

      var top = window.scrollY || doc.scrollTop || 0;
      return Math.min(100, Math.max(0, Math.round(((top + view) / height) * 100)));
    };

    var updateScroll = function (force) {
      if (!force && document.visibilityState !== 'visible') {
        return;
      }

      var depth = scrollDepth();
      if (depth !== null && (maxScroll === null || depth > maxScroll)) {
        maxScroll = depth;
      }
    };

    var send = function (path, payload) {
      if (ignored()) {
        return true;
      }

      try {
        if (navigator.sendBeacon) {
          return navigator.sendBeacon(api + path, JSON.stringify(payload));
        }

        write(path, payload, true);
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
      };
      ['utm_source', 'utm_medium', 'utm_campaign', 'ref'].forEach(function (name) {
        body[name] = params.get(name) || undefined;
      });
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
      opts = opts || {};
      return post('/api/v1/likes', { site: site, slug: opts.slug || metaSlug(), path: location.pathname, count: count || 1 }, opts.keepalive);
    };

    var stats = function (slug) {
      return json('/api/v1/stats?' + new URLSearchParams({ site: site, slug: slug || currentSlug() }));
    };

    // Only after a counted view, so clicks are not sent when the owner ignores their own visits.
    var sendWithView = function (path, body) {
      return window.cfAnalytics.last.then(function (data) {
        if (data && data.id) {
          body.site = site;
          body.id = data.id;
          send(path, body);
        }
      });
    };

    var click = function (name) {
      return sendWithView('/api/v1/clicks', { name: name });
    };

    window.cfAnalytics = { pageview: pageview, like: like, click: click, stats: stats, last: none() };

    // Resolves at once, or when a prerendered page is opened.
    var opened = new Promise(function (resolve) {
      if (document.prerendering) {
        document.addEventListener('prerenderingchange', resolve, { once: true });
      } else {
        resolve();
      }
    });

    if (choice) {
      // Blocked storage must not keep the parameter in the address.
      opened.then(function () {
        localStorage.setItem('pagepulse', choice);
        // From now on another tab can change it.
        choice = null;
      }).catch(none).then(function () {
        var url = new URL(location.href);
        url.searchParams.delete('pagepulse');
        history.replaceState(history.state, '', url);
      }).catch(none);
    }

    if (script.hasAttribute('data-missing')) {
      window.cfAnalytics.pageview = window.cfAnalytics.like = window.cfAnalytics.click = none;
      opened.then(function () {
        if (!ignored()) {
          write('/api/v1/missing', { site: site, path: location.pathname, referrer: referrer || undefined }, true);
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
        sendWithView('/api/v1/outbound', { destination: destination });
      } catch (error) {
      }
    };

    if (script.getAttribute('data-outbound') !== 'false') {
      document.addEventListener('click', outbound, { passive: true });
      document.addEventListener('auxclick', outbound, { passive: true });
    }

    var named = function (event) {
      try {
        var button = event.target.closest('[data-pagepulse-click]');
        // The middle mouse button opens links, but does not press buttons.
        if (button && (event.type === 'click' || (event.button === 1 && event.target.closest('a[href]')))) {
          click(button.getAttribute('data-pagepulse-click'));
        }
      } catch (error) {
      }
    };

    // In the capture phase, so a page that stops the event cannot hide the click.
    document.addEventListener('click', named, { capture: true, passive: true });
    document.addEventListener('auxclick', named, { capture: true, passive: true });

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

    window.cfAnalytics.last = opened.then(pageview).catch(none);
  } catch (error) {
  }
})();
