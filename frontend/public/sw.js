const CACHE_VERSION = "innerpause-v3";
const APP_SHELL_CACHE = `${CACHE_VERSION}-app-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
// Must match frontend/lib/offline-audio.ts, which downloads sounds into it.
const AUDIO_CACHE = `${CACHE_VERSION}-audio`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;

// Pause sounds: the built-in tracks (/audio/), the server's renderings and
// original uploads. Each of these URLs always serves the same file (a
// rendering's key names its exact content; a new upload gets a new id), so
// caching on first play is safe, and makes played Pauses work offline.
const isPauseAudio = (pathname) =>
  pathname.startsWith("/audio/") ||
  pathname.startsWith("/api/sounds/renders/") ||
  /^\/api\/sounds\/[a-f0-9]{24}\/file$/.test(pathname);
const OFFLINE_URL = "/offline";

// The app's icons are not listed here: which set is live is a build setting
// (frontend/lib/brand-assets.ts), and the manifest names them. Install reads
// the manifest and caches whatever icons it lists.
const APP_SHELL_ASSETS = [OFFLINE_URL, "/manifest.webmanifest"];
const FALLBACK_ICON = "/branding/pwa/icon-192.png";

// The notification icon is the manifest's 192px icon, so a change of the
// app's icon reaches notifications without editing this file.
const manifestIcon = async () => {
  try {
    const response =
      (await caches.match("/manifest.webmanifest")) || (await fetch("/manifest.webmanifest"));
    const manifest = await response.clone().json();
    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    const icon =
      icons.find((entry) => entry.sizes === "192x192" && entry.purpose !== "maskable") ||
      icons.find((entry) => entry.purpose !== "maskable");
    return icon?.src || FALLBACK_ICON;
  } catch {
    return FALLBACK_ICON;
  }
};

const manifestIconUrls = async (cache) => {
  try {
    const manifest = await (await cache.match("/manifest.webmanifest")).json();
    return (manifest.icons || []).map((entry) => entry.src).filter(Boolean);
  } catch {
    return [];
  }
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then(async (cache) => {
      await cache.addAll(APP_SHELL_ASSETS);
      const icons = await manifestIconUrls(cache);
      // An icon that fails to download must not stop the update.
      await Promise.all(icons.map((url) => cache.add(url).catch(() => {})));
    }),
  );
});

// Sound files nothing plays now: the old mixes folder (moved to
// /audio/mixes-v2/ with a steady tone, 21 Dec 2026), and Binaural,
// Mindspace, Bilateral calm and the tuned Piano (taken out 23 Dec 2026).
const RETIRED_SOUNDS = [
  "/audio/mixes/",
  "/audio/mixes-v2/binaural-focus_",
  "/audio/mixes-v2/mindspace_",
  "/audio/mixes-v2/bilateral-calm_",
  "/audio/mixes-v2/tuned-piano_",
  // The old male voice (Matthew), replaced by a calmer one (Gregory), 23 Dec 2026.
  "/audio/voice/matthew/",
  ...[396, 417, 528, 639, 741, 852, 963].map((hz) => `/audio/chakras/${hz}/piano_`),
];
const dropRetiredSounds = async () => {
  const cache = await caches.open(AUDIO_CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.filter((request) => RETIRED_SOUNDS.some((folder) => new URL(request.url).pathname.startsWith(folder))).map((request) => cache.delete(request)));
};

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => ![APP_SHELL_CACHE, ASSET_CACHE, AUDIO_CACHE, PAGE_CACHE].includes(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(dropRetiredSounds)
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

const isAppNavigation = (request) =>
  request.mode === "navigate" ||
  (request.method === "GET" &&
    request.headers.get("accept")?.includes("text/html") &&
    !new URL(request.url).pathname.startsWith("/api/"));

const serveCachedRangeResponse = async (request, cachedResponse) => {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) return cachedResponse;

  const arrayBuffer = await cachedResponse.arrayBuffer();
  const size = arrayBuffer.byteLength;
  const match = /bytes=(\d+)-(\d+)?/.exec(rangeHeader);

  if (!match) {
    return new Response(null, {
      status: 416,
      statusText: "Range Not Satisfiable",
      headers: { "Content-Range": `bytes */${size}` },
    });
  }

  const start = Number(match[1]);
  const end = Math.min(match[2] ? Number(match[2]) : size - 1, size - 1);
  if (start >= size || start > end) {
    return new Response(null, {
      status: 416,
      statusText: "Range Not Satisfiable",
      headers: { "Content-Range": `bytes */${size}` },
    });
  }
  const chunk = arrayBuffer.slice(start, end + 1);

  return new Response(chunk, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Accept-Ranges": "bytes",
      "Content-Type": cachedResponse.headers.get("Content-Type") || "audio/mpeg",
    },
  });
};

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isPauseAudio(url.pathname)) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(url.pathname);
        if (cached) {
          return serveCachedRangeResponse(request, cached);
        }

        try {
          const response = await fetch(request);
          if (response.ok && !request.headers.get("range")) {
            cache.put(url.pathname, response.clone());
          } else if (request.headers.get("range")) {
            fetch(url.pathname)
              .then((fullResponse) => {
                if (fullResponse.ok) cache.put(url.pathname, fullResponse.clone());
              })
              .catch(() => {});
          }
          return response;
        } catch {
          return cached ? serveCachedRangeResponse(request, cached) : Response.error();
        }
      }),
    );
    return;
  }

  // Pages: network first. Each page loaded is kept, so pages visited
  // before open offline. The query string is ignored when offline, so any
  // /pause/player?session=... works once the player has been opened.
  if (isAppNavigation(request)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const pages = await caches.open(PAGE_CACHE);
          // ignoreVary: Next varies pages on its router headers, which
          // differ between a saved page and a later navigation to it.
          return (
            (await pages.match(request, { ignoreVary: true })) ||
            (await pages.match(request, { ignoreSearch: true, ignoreVary: true })) ||
            (await caches.match(OFFLINE_URL))
          );
        }),
    );
    return;
  }

  // The manifest decides which icons the phone shows, so read it fresh when
  // online; the saved copy is only for offline.
  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => cache.put("/manifest.webmanifest", copy));
          }
          return response;
        })
        .catch(async () => (await caches.match("/manifest.webmanifest")) || Response.error()),
    );
    return;
  }

  // Icons and build files: answer from the cache at once and refresh it in
  // the background, so a changed file shows from the next visit on.
  if (
    url.pathname.startsWith("/_next/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/branding/") ||
    url.pathname === "/favicon.ico"
  ) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          fetch(request)
            .then((response) => {
              if (response.ok) cache.put(request, response.clone());
            })
            .catch(() => {});
          return cached;
        }

        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
  }
});

// Practice reminders — closed-app web push (ported from Kinverse's
// feature/practice-guided-breathing-mindspace). The server sends
// { title, body, tag, url }; tapping opens the app on that url.
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() || {};
  } catch {
    payload = { body: event.data?.text() };
  }
  const title = payload.title || "Your Practice is ready";
  event.waitUntil(
    manifestIcon().then((icon) =>
      self.registration.showNotification(title, {
        body: payload.body || "Take a few minutes to return to yourself.",
        icon,
        badge: icon,
        tag: payload.tag || "innerpause-daily-practice",
        renotify: false,
        data: { url: payload.url || "/practice" },
      }),
    ),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Marked so the app can count the tap (notification_opened); the app
  // removes the mark from the address at once.
  const target = new URL(event.notification.data?.url || "/practice", self.location.origin);
  target.searchParams.set("from", "notification");
  const tag = event.notification.tag || "";
  target.searchParams.set("kind", tag.startsWith("practice-") ? "practice" : tag.startsWith("calm-") ? "calm" : tag.startsWith("routine-") ? "routine" : tag === "innerpause-test" ? "test" : "other");
  const destination = target.href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => client.url.startsWith(self.location.origin));
      if (existing) {
        existing.navigate(destination);
        return existing.focus();
      }
      return self.clients.openWindow(destination);
    }),
  );
});

// The browser replaced this device's push subscription (it expired or was
// refreshed). Subscribe again with the same key and tell the server, so the
// Practice reminder keeps arriving. If this fails, the app reconnects the
// reminder next time it opens (syncPushSubscription).
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const oldEndpoint = event.oldSubscription?.endpoint;
      const applicationServerKey = event.oldSubscription?.options?.applicationServerKey;
      const subscription =
        event.newSubscription ||
        (applicationServerKey
          ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
          : null);
      if (!oldEndpoint || !subscription) return;
      await fetch("/api/practice/push-subscriptions/renew", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldEndpoint, subscription: subscription.toJSON() }),
      });
    })().catch(() => {}),
  );
});
