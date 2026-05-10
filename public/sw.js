/// <reference lib="webworker" />

// Service Worker for PrintIT Web Push Notifications

const CACHE_NAME = 'printit-v' + new Date().getTime(); // Bust cache on every deployment

// Install event - cache assets
self.addEventListener('install', (event) => {
  console.log('[Service Worker] Installing...');
  self.skipWaiting();
});

// Activate event - claim clients
self.addEventListener('activate', (event) => {
  console.log('[Service Worker] Activating...');
  event.waitUntil(self.clients.claim());
});

// Push event - handle incoming push notifications
self.addEventListener('push', (event) => {
  console.log('[Service Worker] Push received:', event);

  let data = {};
  try {
    data = event.data?.json() || {};
  } catch (e) {
    console.error('[Service Worker] Error parsing push data:', e);
    data = {
      notification: {
        title: 'PrintIT',
        body: 'New notification',
      },
    };
  }

  const notification = data.notification || {};
  const title = notification.title || 'PrintIT';
  const options = {
    body: notification.body || 'New notification',
    icon: notification.icon || '/icon-192x192.png',
    badge: notification.badge || '/icon-72x72.png',
    tag: notification.tag || 'printit-notification',
    requireInteraction: notification.requireInteraction ?? true,
    renotify: notification.renotify ?? true,
    data: notification.data || {},
    actions: notification.actions || [
      { action: 'open', title: 'View' },
      { action: 'close', title: 'Dismiss' },
    ],
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Notification click event - handle user interaction
self.addEventListener('notificationclick', (event) => {
  console.log('[Service Worker] Notification click:', event);

  event.notification.close();

  const notificationData = event.notification.data || {};
  const url = notificationData.url || '/notifications';

  if (event.action === 'close') {
    // Just close the notification
    return;
  }

  // Open the app and navigate to the appropriate page
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Check if there's already an open window
      for (const client of clientList) {
        if (client.url && new URL(client.url).pathname === url) {
          // Focus existing window
          return client.focus();
        }
      }

      // Open new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(url);
      }
    })
  );
});

// Message event - handle messages from the main thread
self.addEventListener('message', (event) => {
  console.log('[Service Worker] Message received:', event.data);

  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});

// Fetch event - optional caching strategy
self.addEventListener('fetch', (event) => {
  // Let the browser handle the fetch by default
  // You can add caching strategies here if needed
});
