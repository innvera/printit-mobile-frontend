import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { APP_NAME, SUPPORT_EMAIL } from '../lib/config';
import { useAuth } from '../lib/AuthContext';
import { checkIsAdmin, login, googleLogin } from '../lib/api';
import { Zap, Lock, Monitor, AlertCircle, ArrowRight, Shield } from 'lucide-react';

const EMAIL_REGEX = /.+@.+\..+/;
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: any) => void;
          prompt: (callback?: (notification: any) => void) => void;
          renderButton: (parent: HTMLElement, config: any) => void;
          cancel: () => void;
        };
      };
    };
  }
}

const PILLS: { icon: React.ReactNode; label: string }[] = [
  { icon: <Zap size={11} strokeWidth={2.4} />, label: 'Fast' },
  { icon: <Lock size={11} strokeWidth={2.4} />, label: 'Secure' },
  { icon: <Monitor size={11} strokeWidth={2.4} />, label: 'Kiosk-Ready' },
];

const LoginPage: React.FC = () => {
  const router = useRouter();
  const { setSession, email: savedEmail } = useAuth();
  const [email, setEmail] = useState(savedEmail ?? '');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gsiReady, setGsiReady] = useState(false);
  const [mounted, setMounted] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 30);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    if (typeof window === 'undefined') return;
    if (window.google?.accounts?.id) { setGsiReady(true); return; }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true; script.defer = true;
    script.onload = () => setGsiReady(true);
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    if (!gsiReady || !GOOGLE_CLIENT_ID || !window.google) return;
    const handleCredentialResponse = async (response: any) => {
      console.log('Google credential response received');
      const idToken: string = response.credential;
      setError(null); setGoogleLoading(true);
      try {
        console.log('Attempting googleLogin API call...');
        const data = await googleLogin(idToken);
        console.log('googleLogin success, checking admin status...');
        const isAdmin = await checkIsAdmin(data.access_token);
        console.log('Setting session...');
        await setSession(data.access_token, data.email, isAdmin, data.full_name);
        router.replace('/').catch(() => {});
      } catch (err: any) {
        console.error('Google login internal error:', err);
        setError(err?.message ?? 'Google login failed');
      } finally { setGoogleLoading(false); }
    };
    console.log('Initializing Google Identity Services with Client ID:', GOOGLE_CLIENT_ID);
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID, callback: handleCredentialResponse,
      auto_select: false, cancel_on_tap_outside: true,
      itp_support: true, use_fedcm_for_prompt: true,
    });
    if (googleBtnRef.current) {
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        type: 'standard', theme: 'outline', size: 'large',
        text: 'signin_with', shape: 'rectangular',
        width: googleBtnRef.current.offsetWidth, logo_alignment: 'left',
      });
    }
  }, [gsiReady, setSession, router]);

  const handleSubmit = async () => {
    setError(null);
    if (!EMAIL_REGEX.test(email)) { setError('Enter a valid email'); return; }
    if (!password || password.length < 6) { setError('Password must be at least 6 characters'); return; }
    setLoading(true);
    try {
      const token = await login(email, password);
      const isAdmin = await checkIsAdmin(token);
      await setSession(token, email, isAdmin, null);
      router.replace('/').catch(() => {});
    } catch (err: any) {
      setError(err?.message ?? 'Authentication failed');
    } finally { setLoading(false); }
  };

  const handleForgotPassword = () => {
    const subject = encodeURIComponent('Reset my PrintIT password');
    const body = encodeURIComponent(`Email: ${email || 'unknown'}\n\nI would like to reset my password.`);
    if (typeof window !== 'undefined') window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  };

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', position: 'relative', overflow: 'hidden' }}>
      <Head>
        {GOOGLE_CLIENT_ID && <meta name="google-signin-client_id" content={GOOGLE_CLIENT_ID} />}
      </Head>

      {/* Noise overlay */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 9998, opacity: 0.04,
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")` }} />

      {/* Vertical grid lines */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 1,
        backgroundImage: 'linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px)',
        backgroundSize: '33.33% 100%', backgroundPosition: '33.33% 0, 66.66% 0', backgroundRepeat: 'no-repeat' }} />

      {/* Big decorative background text */}
      <div style={{
        position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        fontSize: 'clamp(8rem, 35vw, 22rem)', fontWeight: 900, letterSpacing: '-0.05em',
        color: 'var(--surface)', pointerEvents: 'none', userSelect: 'none',
        whiteSpace: 'nowrap', zIndex: 0, lineHeight: 1,
      }}>PRINT</div>

      {/* Left: Hero panel — desktop only */}
      <div style={{
        display: 'none', flex: 1, flexDirection: 'column', justifyContent: 'flex-end',
        padding: '52px 48px', borderRight: '1px solid var(--border)',
        position: 'relative', zIndex: 2,
        opacity: mounted ? 1 : 0, transform: mounted ? 'none' : 'translateY(20px)',
        transition: 'opacity 0.6s ease, transform 0.6s ease',
      }}
        className="login-hero"
      >
        {/* Kicker */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', display: 'inline-block', animation: 'pulse-dot 2s ease-in-out infinite' }} />
          <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Self-Service Printing
          </span>
        </div>

        {/* Big headline */}
        <div style={{ fontSize: 'clamp(3rem, 6vw, 6rem)', fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 0.88, textTransform: 'uppercase', marginBottom: 20 }}>
          <div style={{ color: 'var(--text)' }}>Print</div>
          <div style={{ color: 'var(--text)' }}>anything,</div>
          <div style={{ color: 'var(--accent)' }}>instantly.</div>
        </div>

        <p style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500, lineHeight: 1.6, maxWidth: 280, marginBottom: 28 }}>
          Send documents to any nearby PrintIT kiosk in under 2 minutes.
        </p>

        {/* Feature pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PILLS.map((pill) => (
            <span key={pill.label} style={{
              display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px',
              border: '1px solid var(--border)', borderRadius: 2,
              fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
              color: 'var(--text-muted)',
            }}>
              <span style={{ color: 'var(--accent)' }}>{pill.icon}</span>
              {pill.label}
            </span>
          ))}
        </div>
      </div>

      {/* Right: Login form */}
      <div style={{
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '40px 20px', position: 'relative', zIndex: 2, minHeight: '100dvh',
      }}>
        <div style={{
          width: '100%', maxWidth: 370,
          opacity: mounted ? 1 : 0, transform: mounted ? 'none' : 'translateY(18px)',
          transition: 'opacity 0.5s ease 0.1s, transform 0.5s ease 0.1s',
        }}>
          {/* Wordmark */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 30 }}>
            <div style={{ width: 18, height: 2, background: 'var(--accent)', flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--text)' }}>
              {APP_NAME}
            </span>
          </div>

          {/* Heading */}
          <div style={{ fontSize: 'clamp(2.2rem, 9vw, 3.2rem)', fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 0.9, textTransform: 'uppercase', color: 'var(--text)', marginBottom: 8 }}>
            Sign In
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500, marginBottom: 26, lineHeight: 1.5 }}>
            Your kiosk is waiting.
          </p>

          {/* Card */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border-medium)', borderRadius: 4, padding: 22, position: 'relative' }}>
            {/* Orange top accent */}
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, var(--accent), transparent 60%)', borderRadius: '4px 4px 0 0' }} />

            {/* Pills */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 18, flexWrap: 'wrap' }}>
              {PILLS.map((pill) => (
                <span key={pill.label} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px',
                  border: '1px solid var(--border)', borderRadius: 2,
                  fontSize: 9, fontWeight: 700, letterSpacing: '0.09em', textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                }}>
                  <span style={{ color: 'var(--accent)' }}>{pill.icon}</span>
                  {pill.label}
                </span>
              ))}
            </div>

            {/* Email */}
            <label style={{ display: 'block', fontSize: 9, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>Email</label>
            <input
              type="email"
              className="auth-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
              style={{ marginBottom: 12 }}
            />

            {/* Password */}
            <label style={{ display: 'block', fontSize: 9, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>Password</label>
            <div style={{ position: 'relative', marginBottom: 6 }}>
              <input
                type={passwordVisible ? 'text' : 'password'}
                className="auth-input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
                style={{ paddingRight: 60 }}
              />
              <button
                type="button"
                onClick={() => setPasswordVisible((v) => !v)}
                style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--text-muted)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}
              >
                {passwordVisible ? 'Hide' : 'Show'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleForgotPassword}
              style={{ fontSize: 11, color: 'var(--accent)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontWeight: 700, marginBottom: 16, letterSpacing: '0.04em' }}
            >
              Forgot password?
            </button>

            {error && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 2, padding: '9px 11px', marginBottom: 12 }}>
                <AlertCircle size={14} strokeWidth={2.2} style={{ color: '#f87171', flexShrink: 0, marginTop: 1 }} />
                <span style={{ color: '#f87171', fontSize: 12, fontWeight: 500, lineHeight: 1.4 }}>{error}</span>
              </div>
            )}

            {/* Submit */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn-select-files"
                style={{ opacity: loading || googleLoading ? 0.72 : 1 }}
                onClick={handleSubmit}
                disabled={loading || googleLoading}
              >
                {loading ? 'Please wait…' : <><span>Continue</span><ArrowRight size={14} strokeWidth={2.6} /></>}
              </button>
              <span style={{
                position: 'absolute', top: -5, right: -5,
                display: 'flex', alignItems: 'center', gap: 3, padding: '2px 6px',
                background: 'var(--accent)', color: '#fff', borderRadius: 2,
                fontSize: 8, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase',
              }}>
                <Shield size={7} strokeWidth={2.5} /> Secure
              </span>
            </div>

            {/* Google Sign-in — always rendered, themed for dark/light mode */}
            <div className="google-divider">
              <span className="google-divider-line" />
              <span className="google-divider-text">or continue with</span>
              <span className="google-divider-line" />
            </div>

            {googleLoading ? (
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                padding: '12px', border: '1px solid var(--border)', borderRadius: 4,
                background: 'var(--bg-muted)',
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 1s linear infinite' }}>
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Signing in with Google…
                </span>
              </div>
            ) : (
              <div style={{ position: 'relative' }}>
                {/* Hidden GSI renderer — positioned off-screen */}
                <div
                  ref={googleBtnRef}
                  style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: '1px', height: '1px', overflow: 'hidden', top: 0, left: 0 }}
                />
                {/* Our styled button — triggers GSI One Tap prompt */}
                <button
                  id="google-signin-btn"
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    console.log('Google sign-in button clicked');
                    if (!GOOGLE_CLIENT_ID) {
                      console.error('GOOGLE_CLIENT_ID is missing');
                      setError('Google sign-in is not configured. Please use email login.');
                      return;
                    }
                    if (window.google?.accounts?.id) {
                      console.log('Prompting Google Identity Services...');
                      window.google.accounts.id.prompt((notification: any) => {
                        console.log('GSI Notification:', notification);
                        const momentType = notification.getMomentType?.();
                        const isSkipped = notification.isSkippedMoment?.();
                        const isNotDisplayed = notification.isNotDisplayed?.();

                        if (isNotDisplayed || isSkipped) {
                          console.log(`Prompt not displayed (${isNotDisplayed}) or skipped (${isSkipped}), attempting fallback button click`);
                          // The GSI button is rendered inside googleBtnRef. We look for its internal click target.
                          const btn = googleBtnRef.current?.querySelector('div[role="button"]') as HTMLElement | null;
                          if (btn) {
                            btn.click();
                          } else {
                            console.log('Fallback: Re-rendering standard button to ensure visibility');
                            if (window.google?.accounts?.id) {
                              window.google.accounts.id.renderButton(googleBtnRef.current!, {
                                type: 'standard', theme: 'outline', size: 'large'
                              });
                              setTimeout(() => {
                                const retryBtn = googleBtnRef.current?.querySelector('div[role="button"]') as HTMLElement | null;
                                retryBtn?.click();
                              }, 100);
                            }
                          }
                        }
                      });
                    } else {
                      console.error('window.google.accounts.id is missing');
                      setError('Google sign-in loading, please try again in a moment.');
                    }
                  }}
                  style={{
                    width: '100%', height: 44,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                    background: 'var(--bg)', border: '1px solid var(--border-medium)',
                    borderRadius: 4, cursor: loading ? 'not-allowed' : 'pointer',
                    transition: 'border-color 0.15s, background 0.15s',
                    fontSize: 13, fontWeight: 600, color: 'var(--text)',
                    opacity: loading ? 0.6 : 1,
                  }}
                  onMouseEnter={e => {
                    if (!loading) {
                      e.currentTarget.style.borderColor = 'rgba(66,133,244,0.7)';
                      e.currentTarget.style.background = 'var(--bg-muted)';
                    }
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = 'var(--border-medium)';
                    e.currentTarget.style.background = 'var(--bg)';
                  }}
                >
                  {/* Google G SVG logo */}
                  <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0 }}>
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  Sign in with Google
                </button>
              </div>
            )}

            <div style={{ height: 1, borderTop: '1px dashed var(--border)', margin: '16px -22px 14px' }} />
            <p style={{ fontSize: 10, color: 'var(--text-subtle)', textAlign: 'center', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 700, margin: 0 }}>
              PrintIT · Kiosk-Ready · Instant
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
