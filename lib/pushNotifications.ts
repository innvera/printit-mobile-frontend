import { useEffect, useState } from 'react';

import { apiJson } from './api';

// Web Push Subscription Manager
// This handles registering the service worker and subscribing to push notifications

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

// Convert VAPID key from base64url to Uint8Array
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Register the service worker
async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) {
    console.warn('[Push] Service workers not supported');
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
    });
    console.log('[Push] Service Worker registered:', registration);
    return registration;
  } catch (error) {
    console.error('[Push] Service Worker registration failed:', error);
    return null;
  }
}

// Subscribe to push notifications
async function subscribeToPush(
  registration: ServiceWorkerRegistration,
  token: string
): Promise<PushSubscription | null> {
  if (!VAPID_PUBLIC_KEY) {
    console.warn('[Push] VAPID public key not set');
    return null;
  }

  try {
    const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as unknown as BufferSource,
    });

    console.log('[Push] Push subscription:', subscription);

    // Send subscription to server
    const subscriptionData = {
      endpoint: subscription.endpoint,
      p256dh: arrayBufferToBase64(subscription.getKey('p256dh')!),
      auth: arrayBufferToBase64(subscription.getKey('auth')!),
    };

    await apiJson('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(subscriptionData),
    }, token);

    console.log('[Push] Subscription saved to server');
    return subscription;
  } catch (error) {
    console.error('[Push] Push subscription failed:', error);
    return null;
  }
}

// Convert ArrayBuffer to base64
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

// Unsubscribe from push notifications
async function unsubscribeFromPush(token: string): Promise<boolean> {
  if (!('serviceWorker' in navigator)) {
    return false;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();

    if (subscription) {
      // Send unsubscribe to server
      const subscriptionData = {
        endpoint: subscription.endpoint,
        p256dh: arrayBufferToBase64(subscription.getKey('p256dh')!),
        auth: arrayBufferToBase64(subscription.getKey('auth')!),
      };

      await apiJson('/push/unsubscribe', {
        method: 'POST',
        body: JSON.stringify(subscriptionData),
      }, token);

      // Unsubscribe locally
      await subscription.unsubscribe();
      console.log('[Push] Unsubscribed from push notifications');
    }

    return true;
  } catch (error) {
    console.error('[Push] Unsubscribe failed:', error);
    return false;
  }
}

// Check if push is supported
export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window;
}

// Check if permission is granted
export function isPushPermissionGranted(): boolean {
  return Notification.permission === 'granted';
}

// Request permission
export async function requestPushPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) {
    return 'denied';
  }

  return await Notification.requestPermission();
}

// Initialize push notifications (register SW and subscribe)
export async function initializePushNotifications(token: string): Promise<boolean> {
  if (!isPushSupported()) {
    console.warn('[Push] Push notifications not supported');
    return false;
  }

  // Check permission
  if (Notification.permission === 'denied') {
    console.warn('[Push] Notification permission denied');
    return false;
  }

  // Request permission if not granted
  if (Notification.permission !== 'granted') {
    const permission = await requestPushPermission();
    if (permission !== 'granted') {
      console.warn('[Push] Notification permission not granted');
      return false;
    }
  }

  // Register service worker
  const registration = await registerServiceWorker();
  if (!registration) {
    return false;
  }

  // Wait for service worker to be ready
  await navigator.serviceWorker.ready;

  // Check if already subscribed
  const existingSubscription = await registration.pushManager.getSubscription();
  if (existingSubscription) {
    console.log('[Push] Already subscribed');
    // Re-send subscription to server in case it was lost
    const subscriptionData = {
      endpoint: existingSubscription.endpoint,
      p256dh: arrayBufferToBase64(existingSubscription.getKey('p256dh')!),
      auth: arrayBufferToBase64(existingSubscription.getKey('auth')!),
    };
    try {
      await apiJson(
        '/push/subscribe',
        {
          method: 'POST',
          body: JSON.stringify(subscriptionData),
        },
        token,
      );
      return true;
    } catch (error) {
      console.warn('[Push] Failed to sync existing subscription:', error);
      return false;
    }
  }

  // Subscribe
  const subscription = await subscribeToPush(registration, token);
  return subscription !== null;
}

// React hook for push notifications
export function usePushNotifications(token: string | null) {
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    // Check support and permission on mount
    setIsSupported(isPushSupported());
    if ('Notification' in window) {
      setPermission(Notification.permission);
    } else {
      setPermission('denied');
    }

    // Check if already subscribed
    if (isPushSupported()) {
      navigator.serviceWorker.ready
        .then(async (registration) => {
          const subscription = await registration.pushManager.getSubscription();
          setIsSubscribed(!!subscription);
        })
        .catch(() => {
          setIsSubscribed(false);
        });
    }
  }, []);

  const subscribe = async (): Promise<boolean> => {
    if (!token) return false;

    setIsLoading(true);
    try {
      const success = await initializePushNotifications(token);
      if (success) {
        setIsSubscribed(true);
        setPermission('granted');
      }
      return success;
    } finally {
      setIsLoading(false);
    }
  };

  const unsubscribe = async (): Promise<boolean> => {
    if (!token) return false;

    setIsLoading(true);
    try {
      const success = await unsubscribeFromPush(token);
      if (success) {
        setIsSubscribed(false);
      }
      return success;
    } finally {
      setIsLoading(false);
    }
  };

  const requestPermission = async (): Promise<NotificationPermission> => {
    const result = await requestPushPermission();
    setPermission(result);
    return result;
  };

  return {
    isSupported,
    isSubscribed,
    permission,
    isLoading,
    subscribe,
    unsubscribe,
    requestPermission,
  };
}
