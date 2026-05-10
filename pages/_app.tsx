import React, { useEffect, useRef, useState } from 'react';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Inter } from 'next/font/google';
import '../styles/globals.css';
import { AuthProvider, useAuth } from '../lib/AuthContext';
import { initializePushNotifications } from '../lib/pushNotifications';
import { Smartphone, Download, X } from 'lucide-react';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

type ThemeMode = 'light' | 'dark' | 'system';

type RouteGuardProps = {
  children: React.ReactNode;
  a2hsOpen: boolean;
  setA2hsOpen: (v: boolean) => void;
  a2hsVariant: 'android' | 'ios';
  setA2hsVariant: (v: 'android' | 'ios') => void;
  deferredPromptRef: React.MutableRefObject<any>;
};

const RouteGuard: React.FC<RouteGuardProps> = ({
  children,
  a2hsOpen,
  setA2hsOpen,
  a2hsVariant,
  setA2hsVariant,
  deferredPromptRef,
}) => {
  const router = useRouter();
  const { token, initializing } = useAuth();

  const markDismissed = () => {
    try {
      const DISMISSED_KEY = 'printit_a2hs_dismissed_at';
      window.localStorage.setItem(DISMISSED_KEY, Date.now().toString());
    } catch { }
    setA2hsOpen(false);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const publicPaths = ['/login'];
    const path = router.pathname;

    if (initializing) return;

    if (!token && !publicPaths.includes(path)) {
      router.replace('/login').catch(() => { });
      return;
    }

    if (token && path === '/login') {
      router.replace('/').catch(() => { });
    }
  }, [initializing, token, router]);

  // Register service worker for push notifications when logged in
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!token) return;

    // Initialize push notifications (registers service worker and subscribes)
    void initializePushNotifications(token);
  }, [token]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      const zoomKeys = ['+', '-', '=', '0'];
      const blockedKeys = ['c', 'x', 'v', 'a', 's', 'p'];
      if (zoomKeys.includes(key) || blockedKeys.includes(key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, []);

  // Global button ripple effect
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const RIPPLE_SELECTORS = '.btn, .btn-dark, .btn-select-files, .btn-paper-shop, .chip, .back-icon-button, .icon-button';

    const handleRipple = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const btn = target.closest(RIPPLE_SELECTORS) as HTMLElement | null;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      btn.style.setProperty('--ripple-x', `${x}px`);
      btn.style.setProperty('--ripple-y', `${y}px`);
      btn.classList.add('ripple-btn');
      btn.classList.remove('rippling');
      // Force reflow
      void btn.offsetWidth;
      btn.classList.add('rippling');
      const cleanup = () => {
        btn.classList.remove('rippling');
        btn.removeEventListener('animationend', cleanup);
      };
      btn.addEventListener('animationend', cleanup);
    };

    document.addEventListener('mousedown', handleRipple);
    return () => document.removeEventListener('mousedown', handleRipple);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const STORAGE_KEY = 'printit_a2hs_installed';
    const DISMISSED_KEY = 'printit_a2hs_dismissed_at';

    const isStandalone = () => {
      const nav: any = window.navigator;
      const standaloneIOS = !!nav?.standalone;
      const standaloneMedia =
        typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
      return standaloneIOS || standaloneMedia;
    };

    const markInstalled = () => {
      try {
        window.localStorage.setItem(STORAGE_KEY, '1');
      } catch { }
      setA2hsOpen(false);
    };

    const markDismissed = () => {
      try {
        window.localStorage.setItem(DISMISSED_KEY, Date.now().toString());
      } catch { }
      setA2hsOpen(false);
    };

    const isIOS = () => {
      const ua = window.navigator.userAgent || '';
      return /iphone|ipad|ipod/i.test(ua);
    };

    const isSafari = () => {
      const ua = window.navigator.userAgent || '';
      const isCriOS = /crios/i.test(ua);
      const isFxiOS = /fxios/i.test(ua);
      const isEdgiOS = /edgios/i.test(ua);
      const isSafariLike = /safari/i.test(ua) && !/chrome|android/i.test(ua);
      return isSafariLike && !isCriOS && !isFxiOS && !isEdgiOS;
    };

    const shouldShow = () => {
      if (isStandalone()) return false;
      try {
        if (window.localStorage.getItem(STORAGE_KEY) === '1') return false;
        
        const dismissedAt = window.localStorage.getItem(DISMISSED_KEY);
        if (dismissedAt) {
          const lastDismissed = parseInt(dismissedAt, 10);
          const oneWeek = 7 * 24 * 60 * 60 * 1000;
          if (Date.now() - lastDismissed < oneWeek) return false;
        }
        return true;
      } catch {
        return true;
      }
    };

    const openIOS = () => {
      setA2hsVariant('ios');
      setA2hsOpen(true);
    };

    const openAndroid = () => {
      setA2hsVariant('android');
      setA2hsOpen(true);
    };

    const onBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      deferredPromptRef.current = e;
      if (shouldShow()) openAndroid();
    };

    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      markInstalled();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt as any);
    window.addEventListener('appinstalled', onAppInstalled);

    const isMobileDevice = () => {
      const ua = window.navigator.userAgent || '';
      return /android|iphone|ipad|ipod|mobile/i.test(ua);
    };

    if (shouldShow() && isMobileDevice()) {
      if (isIOS() && isSafari()) {
        openIOS();
      } else if (deferredPromptRef.current) {
        openAndroid();
      } else {
        // If Chrome hasn't fired beforeinstallprompt yet, show once it does.
      }
    }

    if (isStandalone()) {
      markInstalled();
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt as any);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (initializing) {
    return (
      <div className="app-root" style={{ height: '100dvh' }}>
        <main style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <div className="loader-orange" style={{ width: 24, height: 24, borderWidth: 3 }} />
            <div className="app-loading" style={{ margin: 0, fontSize: 12, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Loading PrintIT<span className="accent">…</span>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // PWA mode detection
  const isStandalone = () => {
    if (typeof window === 'undefined') return false;
    const nav: any = window.navigator;
    const standaloneIOS = !!nav?.standalone;
    const standaloneMedia =
      typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    return standaloneIOS || standaloneMedia;
  };

  const showPWADebug = process.env.NODE_ENV === 'development' || !isStandalone();

  return (
    <>
      {children}      {a2hsOpen && (
        <div className="modal-backdrop" onClick={() => setA2hsOpen(false)} role="button" tabIndex={-1}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ position: 'relative' }}>

            {/* Orange accent bar */}
            <div className="modal-header" style={{ position: 'relative' }}>
              <div className="modal-header-accent" />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 4 }}>
                <Smartphone size={20} strokeWidth={2} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <div>
                  <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)', margin: 0 }}>
                    Install App
                  </p>
                  <div style={{ fontWeight: 900, fontSize: 15, letterSpacing: '-0.01em', color: 'var(--text)' }}>
                    Add to Home Screen
                  </div>
                </div>
                <button
                  type="button"
                  className="chip"
                  style={{ fontSize: 11, marginLeft: 'auto', padding: '4px 12px' }}
                  onClick={() => markDismissed()}
                >
                  <X size={14} strokeWidth={2.5} />
                </button>
              </div>
            </div>

            <div className="modal-body">
              {a2hsVariant === 'android' ? (
                <>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
                    Get a <span style={{ color: 'var(--text)', fontWeight: 700 }}>native app-like experience</span> — faster access, no browser chrome, works offline.
                  </p>
                  <div style={{ position: 'relative', marginBottom: 12 }}>
                    <button
                      type="button"
                      className="btn-select-files"
                      style={{ borderRadius: 'var(--radius-md)', opacity: !deferredPromptRef.current ? 0.6 : 1 }}
                      onClick={async () => {
                        const promptEvent = deferredPromptRef.current;
                        if (!promptEvent) return;
                        promptEvent.prompt();
                        try { await promptEvent.userChoice; } catch { }
                      }}
                      disabled={!deferredPromptRef.current}
                    >
                      <Download size={15} strokeWidth={2.4} />
                      Add to Home Screen
                    </button>
                    <span className="btn-badge">Free</span>
                  </div>
                </>
              ) : (
                <>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.6 }}>
                    Get instant access to PrintIT right from your home screen.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                    {[
                      { step: '1', text: 'Tap the Share button (□↑) in Safari' },
                      { step: '2', text: 'Scroll down and tap "Add to Home Screen"' },
                      { step: '3', text: 'Tap "Add" to confirm' },
                    ].map(({ step, text }) => (
                      <div key={step} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <span style={{ minWidth: 22, height: 22, borderRadius: 999, background: 'var(--accent)', color: '#fff', fontSize: 11, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                          {step}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>{text}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Bottom buttons */}
              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="chip"
                  style={{ flex: 1, justifyContent: 'center', display: 'flex' }}
                  onClick={() => markDismissed()}
                >
                  Later
                </button>
                {a2hsVariant === 'android' && (
                  <button
                    type="button"
                    className="chip"
                    style={{ flex: 1, justifyContent: 'center', display: 'flex', background: 'var(--text)', color: 'var(--surface)', borderColor: 'transparent' }}
                    onClick={() => {
                      const promptEvent = deferredPromptRef.current;
                      if (promptEvent) promptEvent.prompt();
                    }}
                  >
                    Install
                  </button>
                )}
                {a2hsVariant === 'ios' && (
                  <button
                    type="button"
                    className="chip"
                    style={{ flex: 1, justifyContent: 'center', display: 'flex', background: 'var(--text)', color: 'var(--surface)', borderColor: 'transparent' }}
                    onClick={() => markDismissed()}
                  >
                    Later
                  </button>
                )}
              </div>

              {/* Tagline */}
              <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', marginTop: 14, letterSpacing: '0.04em' }}>
                PrintIT · Free · No storage used
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default function PrintItApp({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const [a2hsOpen, setA2hsOpen] = useState(false);
  const [a2hsVariant, setA2hsVariant] = useState<'android' | 'ios'>('android');
  const deferredPromptRef = useRef<any>(null);

  const [renderedComponent, setRenderedComponent] = useState<React.ComponentType<any>>(() => Component);
  const [renderedPageProps, setRenderedPageProps] = useState<any>(() => pageProps);
  const [incomingComponent, setIncomingComponent] = useState<React.ComponentType<any> | null>(null);
  const [incomingPageProps, setIncomingPageProps] = useState<any>(null);
  const [transitioning, setTransitioning] = useState(false);
  const transitionTimerRef = useRef<any>(null);

  // Background update check for PWA
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const checkUpdates = async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration) {
          await registration.update();
        }
      } catch (err) {
        console.error('Failed to check for updates:', err);
      }
    };

    // Check for updates every 10 minutes
    const interval = setInterval(checkUpdates, 10 * 60 * 1000);

    // Initial check
    void checkUpdates();

    return () => clearInterval(interval);
  }, []);


  useEffect(() => {
    if (!transitioning) {
      setRenderedComponent(() => Component);
      setRenderedPageProps(pageProps);
    } else {
      setIncomingComponent(() => Component);
      setIncomingPageProps(pageProps);
    }
  }, [Component, pageProps, transitioning]);

  useEffect(() => {
    const onStart = () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      setTransitioning(true);
      transitionTimerRef.current = setTimeout(() => {
        setTransitioning(false);
        setRenderedComponent(() => incomingComponent ?? Component);
        setRenderedPageProps(incomingPageProps ?? pageProps);
        setIncomingComponent(null);
        setIncomingPageProps(null);
        transitionTimerRef.current = null;
      }, 320);
    };

    const onDone = () => {
      // no-op; we rely on timer to keep the fade duration consistent
    };

    router.events.on('routeChangeStart', onStart);
    router.events.on('routeChangeComplete', onDone);
    router.events.on('routeChangeError', onDone);
    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      router.events.off('routeChangeStart', onStart);
      router.events.off('routeChangeComplete', onDone);
      router.events.off('routeChangeError', onDone);
    };
  }, [router.events, Component, pageProps, incomingComponent, incomingPageProps, transitioning]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const applyTheme = (mode: ThemeMode) => {
      const root = document.documentElement;
      const systemDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const effective: 'light' | 'dark' = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
      root.setAttribute('data-theme', effective);
    };

    const readMode = (): ThemeMode => {
      try {
        const raw = window.localStorage.getItem('printit_theme_mode');
        if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
      } catch { }
      return 'dark';
    };

    const setMode = (mode: ThemeMode) => {
      try {
        window.localStorage.setItem('printit_theme_mode', mode);
      } catch { }
      applyTheme(mode);
    };

    const mode = readMode();
    applyTheme(mode);

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onChange = () => {
      const current = readMode();
      if (current === 'system') applyTheme('system');
    };

    if (mq?.addEventListener) mq.addEventListener('change', onChange);
    else if (mq?.addListener) mq.addListener(onChange);

    (window as any).__printitSetTheme = setMode;
    (window as any).__printitGetTheme = readMode;

    return () => {
      if (mq?.removeEventListener) mq.removeEventListener('change', onChange);
      else if (mq?.removeListener) mq.removeListener(onChange);
    };
  }, []);

  return (
    <div className={inter.variable}>
      <AuthProvider>
        <Head>
          <title>PrintIT</title>
          <link rel="icon" href="/favicon.png?v=2" />
          <link rel="apple-touch-icon" href="/favicon.png?v=2" />
          <link rel="manifest" href="/manifest.json" />
          <meta name="application-name" content="PrintIT" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
          <meta name="apple-touch-fullscreen" content="yes" />
          <meta name="apple-mobile-web-app-title" content="PrintIT" />
          <meta name="theme-color" content="#0a0a0a" />
          <meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: light)" />
          <meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)" />
          <meta
            name="viewport"
            content="width=device-width, initial-scale=1, maximum-scale=1"
          />
        </Head>
        <RouteGuard
          a2hsOpen={a2hsOpen}
          setA2hsOpen={setA2hsOpen}
          a2hsVariant={a2hsVariant}
          setA2hsVariant={setA2hsVariant}
          deferredPromptRef={deferredPromptRef}
        >
          <div className="page-shell">
            <div className={transitioning ? 'page page-transition-out' : 'page page-transition-in'}>
              {React.createElement(renderedComponent, renderedPageProps)}
            </div>
            {transitioning && incomingComponent && (
              <div className="page page-transition-in page-transition-layer">
                {React.createElement(incomingComponent, incomingPageProps)}
              </div>
            )}
          </div>
        </RouteGuard>
      </AuthProvider>
    </div>
  );
}
