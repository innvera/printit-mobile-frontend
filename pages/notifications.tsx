import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bell, Check, Trash2, Volume2, VolumeX } from 'lucide-react';
import { useRouter } from 'next/router';
import { useAuth } from '../lib/AuthContext';
import { apiJson } from '../lib/api';

type Notification = {
  id: number;
  printer_id: number;
  notification_type: 'LOW_PAPER' | 'OUT_OF_PAPER' | 'OFFLINE' | 'ERROR';
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

type NotificationResponse = {
  notifications: Notification[];
  unread_count: number;
  total_count: number;
};

const NotificationsPage: React.FC = () => {
  const router = useRouter();
  const { token, isAdmin } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);
  const [seenNotificationIds, setSeenNotificationIds] = useState<Set<number>>(new Set());

  // Initialize audio context for sound notifications
  useEffect(() => {
    if (typeof window !== 'undefined' && isAdmin) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      setAudioContext(ctx);
    }
  }, [isAdmin]);

  const playNotificationSound = useCallback(() => {
    if (!audioContext || !soundEnabled) return;

    // Create a pleasant notification sound
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    // Two-tone notification sound
    oscillator.frequency.setValueAtTime(523.25, audioContext.currentTime); // C5
    oscillator.frequency.setValueAtTime(659.25, audioContext.currentTime + 0.1); // E5

    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.4);

    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.4);
  }, [audioContext, soundEnabled]);

  const fetchNotifications = useCallback(async () => {
    if (!token || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<NotificationResponse>(
        '/notifications/',
        { method: 'GET' },
        token
      );
      
      // Check for new notifications (IDs we haven't seen before)
      const currentIds = new Set(data.notifications.map((n) => n.id));
      const hasNewNotifications = data.notifications.some(
        (n) => !n.is_read && !seenNotificationIds.has(n.id)
      );
      
      // Update seen IDs
      setSeenNotificationIds((prev) => {
        const next = new Set(prev);
        currentIds.forEach((id) => next.add(id));
        return next;
      });
      
      setNotifications(data.notifications);
      setUnreadCount(data.unread_count);

      // Play sound only if there are NEW unread notifications (not seen before)
      if (hasNewNotifications && soundEnabled) {
        playNotificationSound();
      }
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [token, isAdmin, playNotificationSound, seenNotificationIds, soundEnabled]);

  // Poll for new notifications every 10 seconds
  useEffect(() => {
    void fetchNotifications();
    const interval = setInterval(() => {
      void fetchNotifications();
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const markAsRead = async (notificationId: number) => {
    if (!token) return;
    try {
      await apiJson(
        `/notifications/${notificationId}/read`,
        { method: 'POST' },
        token
      );
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err: any) {
      setError(err?.message ?? 'Failed to mark as read');
    }
  };

  const markAllAsRead = async () => {
    if (!token) return;
    try {
      await apiJson(
        '/notifications/mark-all-read',
        { method: 'POST' },
        token
      );
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to mark all as read');
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'LOW_PAPER':
        return (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'rgba(249, 115, 22, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#f97316',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="6" y="4" width="12" height="16" rx="2" />
              <line x1="6" y1="16" x2="18" y2="16" />
            </svg>
          </div>
        );
      case 'OUT_OF_PAPER':
        return (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'rgba(239, 68, 68, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ef4444',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="6" y="4" width="12" height="16" rx="2" />
              <line x1="6" y1="16" x2="18" y2="16" />
              <line x1="9" y1="20" x2="15" y2="20" />
            </svg>
          </div>
        );
      case 'OFFLINE':
        return (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'rgba(107, 114, 128, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#6b7280',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
              <line x1="12" y1="2" x2="12" y2="12" />
            </svg>
          </div>
        );
      case 'ERROR':
        return (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'rgba(239, 68, 68, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ef4444',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
        );
      default:
        return (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'rgba(34, 197, 94, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#22c55e',
            }}
          >
            <Bell size={20} />
          </div>
        );
    }
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString();
  };

  if (!isAdmin) {
    return (
      <div className="app-root">
        <header className="top-bar">
          <div className="top-bar-logo">Notifications</div>
          <div className="top-bar-right">
            <button type="button" className="back-icon-button" aria-label="Back" onClick={() => router.back()}>
              <ArrowLeft size={18} strokeWidth={2.4} />
            </button>
          </div>
        </header>

        <main className="main-scroll">
          <div className="live-card" style={{ marginTop: 24, textAlign: 'center' }}>
            <Bell size={48} style={{ color: 'var(--text-muted)', marginBottom: 16 }} />
            <p style={{ color: 'var(--text-muted)' }}>Notifications are only available for admin users.</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">
          Notifications
          {unreadCount > 0 && (
            <span
              style={{
                marginLeft: 8,
                background: '#ef4444',
                color: 'white',
                borderRadius: 2,
                padding: '2px 8px',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {unreadCount}
            </span>
          )}
        </div>
        <div className="top-bar-right">
          <button
            type="button"
            className="icon-button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? 'Disable sound' : 'Enable sound'}
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button type="button" className="back-icon-button" aria-label="Back" onClick={() => router.back()}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        {error && (
          <div className="live-card" style={{ marginTop: 12, borderLeft: '3px solid #ef4444' }}>
            <p style={{ color: '#ef4444', fontSize: 13 }}>{error}</p>
          </div>
        )}

        {notifications.length > 0 && unreadCount > 0 && (
          <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <button type="button" className="chip chip-primary" onClick={markAllAsRead}>
              <Check size={14} style={{ marginRight: 4 }} />
              Mark all read
            </button>
          </div>
        )}

        <div className="job-list" style={{ marginTop: 12 }}>
          {loading && notifications.length === 0 && (
            <div className="live-card" style={{ textAlign: 'center', padding: 24 }}>
              <p style={{ color: 'var(--text-muted)' }}>Loading notifications…</p>
            </div>
          )}

          {!loading && notifications.length === 0 && (
            <div className="live-card" style={{ textAlign: 'center', padding: 40 }}>
              <Bell size={48} style={{ color: 'var(--text-muted)', marginBottom: 16 }} />
              <p style={{ color: 'var(--text-muted)', marginBottom: 8 }}>No notifications</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                You&apos;ll be notified when printers need attention
              </p>
            </div>
          )}

          {notifications.map((notification) => (
            <div
              key={notification.id}
              className="job-row"
              style={{
                opacity: notification.is_read ? 0.7 : 1,
                borderLeft: notification.is_read ? undefined : '3px solid #f97316',
              }}
            >
              <div className="job-main" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                {getNotificationIcon(notification.notification_type)}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    className="job-filename"
                    style={{
                      fontWeight: notification.is_read ? 500 : 700,
                    }}
                  >
                    {notification.title}
                  </div>
                  <div className="job-meta">{notification.message}</div>
                  <div
                    className="job-meta"
                    style={{
                      marginTop: 4,
                      fontSize: 11,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>{formatTime(notification.created_at)}</span>
                    {!notification.is_read && (
                      <span
                        style={{
                          color: '#f97316',
                          fontWeight: 600,
                        }}
                      >
                        New
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="job-side">
                {!notification.is_read && (
                  <button
                    type="button"
                    className="chip"
                    onClick={() => markAsRead(notification.id)}
                    title="Mark as read"
                  >
                    <Check size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
};

export default NotificationsPage;
