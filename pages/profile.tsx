import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  ArrowLeft, Bell, BellOff, ChevronDown, ChevronRight, ChevronUp,
  Download, ExternalLink, FileText, LogOut, Mail, Moon, Printer,
  RefreshCw, Shield, Sun, Wallet, HelpCircle, AlertCircle, Monitor,
  Briefcase,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { apiJson } from '../lib/api';
import { BASE_URL, HELP_URL, SUPPORT_EMAIL } from '../lib/config';
import type { Invoice, Job, Printer as PrinterType } from '../lib/types';
import { usePushNotifications } from '../lib/pushNotifications';

type ThemeMode = 'light' | 'dark' | 'system';

/* ─── Reusable menu row ─── */
const MenuRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  sub?: string;
  right?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
}> = ({ icon, label, sub, right, onClick, danger }) => (
  <button
    type="button"
    onClick={onClick}
    style={{
      all: 'unset', display: 'flex', alignItems: 'center', gap: 14,
      padding: '13px 0', width: '100%', cursor: onClick ? 'pointer' : 'default',
      borderBottom: '1px solid var(--border)', boxSizing: 'border-box',
    }}
  >
    <span style={{
      width: 34, height: 34, borderRadius: 10,
      background: danger ? 'rgba(239,68,68,0.10)' : 'rgba(232,82,42,0.10)',
      border: `1px solid ${danger ? 'rgba(239,68,68,0.20)' : 'rgba(232,82,42,0.20)'}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      color: danger ? '#ef4444' : 'var(--accent)',
    }}>
      {icon}
    </span>
    <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
      <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: danger ? '#ef4444' : 'var(--text)' }}>
        {label}
      </span>
      {sub && (
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 1, lineHeight: 1.4 }}>
          {sub}
        </span>
      )}
    </span>
    {right !== undefined ? right : (
      onClick && <ChevronRight size={16} strokeWidth={2.2} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
    )}
  </button>
);

const ProfilePage: React.FC = () => {
  const router = useRouter();
  const { token, email, isAdmin, logout } = useAuth();

  const userEmail = email || 'unknown';
  const initial = (email && email.trim()[0]?.toUpperCase()) || 'U';

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalBody, setModalBody] = useState<string>('');
  const [modalPrimaryLabel, setModalPrimaryLabel] = useState<string>('OK');
  const modalPrimaryActionRef = useRef<(() => void) | null>(null);
  const [modalSecondaryLabel, setModalSecondaryLabel] = useState<string | null>(null);
  const modalSecondaryActionRef = useRef<(() => void) | null>(null);

  const [stats, setStats] = useState<{ total: number; printed: number; active: number } | null>(null);
  const [ownerJobId, setOwnerJobId] = useState('');
  const [printers, setPrinters] = useState<PrinterType[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [invoicesExpanded, setInvoicesExpanded] = useState(false);

  const [themeMode, setThemeMode] = useState<ThemeMode>('system');

  const {
    isSupported: pushSupported, isSubscribed: pushSubscribed,
    permission: pushPermission, isLoading: pushLoading,
    subscribe: pushSubscribe, unsubscribe: pushUnsubscribe,
    requestPermission: requestPushPerm,
  } = usePushNotifications(token);

  const handlePushToggle = async () => {
    if (pushSubscribed) {
      await pushUnsubscribe();
    } else {
      if (pushPermission !== 'granted') {
        const result = await requestPushPerm();
        if (result !== 'granted') {
          setModalTitle('Permission denied');
          setModalBody('Please allow notifications in your browser settings to enable push notifications.');
          setModalPrimaryLabel('OK');
          modalPrimaryActionRef.current = () => setModalOpen(false);
          setModalSecondaryLabel(null);
          setModalOpen(true);
          return;
        }
      }
      const success = await pushSubscribe();
      if (!success) {
        setModalTitle('Subscription failed');
        setModalBody('Failed to enable push notifications. Please try again.');
        setModalPrimaryLabel('OK');
        modalPrimaryActionRef.current = () => setModalOpen(false);
        setModalSecondaryLabel(null);
        setModalOpen(true);
      }
    }
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/').catch(() => { });
  };

  const handleWalletSupport = () => {
    if (typeof window === 'undefined') return;
    const sub = encodeURIComponent('Wallet / refund support');
    const bod = encodeURIComponent(`Email: ${userEmail}\n\nWallet issue type:\nJob ID / Payment ID:\nPhone number:\n`);
    const isInApp = typeof (window as any).ReactNativeWebView !== 'undefined';
    if (isInApp) window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${sub}&body=${bod}`, '_blank');
    else window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${sub}&body=${bod}`;
  };

  const fetchStats = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const jobs = await apiJson<Job[]>('/jobs/summary', { method: 'GET' }, token);
      const total = jobs.length;
      const printed = jobs.filter((j) => j.display_state === 'PRINTED').length;
      const active = jobs.filter((j) => ['QUEUED', 'PRINTING', 'READY_TO_PRINT', 'PREPARED_UNPAID'].includes(j.display_state)).length;
      setStats({ total, printed, active });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load stats');
    } finally { setLoading(false); }
  }, [token]);

  const fetchPrinters = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const data = await apiJson<PrinterType[]>('/printers/', { method: 'GET' }, token);
      setPrinters(data);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load printers');
    } finally { setLoading(false); }
  }, [token]);

  const fetchInvoices = useCallback(async () => {
    if (!token) return;
    setLoadingInvoices(true); setInvoiceError(null);
    try {
      const data = await apiJson<Invoice[]>('/payments/my/invoices', { method: 'GET' }, token);
      setInvoices(data || []);
    } catch (err: any) {
      setInvoiceError(err?.message ?? 'Failed to load invoices');
    } finally { setLoadingInvoices(false); }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    fetchStats();
    fetchInvoices();
  }, [token, fetchStats, fetchInvoices]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const getter = (window as any).__printitGetTheme as (() => ThemeMode) | undefined;
      if (getter) setThemeMode(getter());
    } catch { setThemeMode('system'); }
  }, []);

  const handleSetTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
    if (typeof window === 'undefined') return;
    const setter = (window as any).__printitSetTheme as ((m: ThemeMode) => void) | undefined;
    if (setter) setter(mode);
  };

  const handleOpenHelp = () => { if (typeof window !== 'undefined') window.open(HELP_URL, '_blank', 'noopener'); };

  const handleDownloadInvoicePdf = (invoice: Invoice) => {
    if (!token) return;
    const url = `${BASE_URL}/payments/${invoice.payment_id}/invoice.pdf?token=${encodeURIComponent(token)}`;
    if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
  };

  const handleContactSupport = () => {
    if (typeof window === 'undefined') return;
    const sub = encodeURIComponent('Print vending support request');
    const bod = encodeURIComponent(`Email: ${userEmail}\n\nDescribe your issue here... Please add your mobile number.`);
    const isInApp = typeof (window as any).ReactNativeWebView !== 'undefined';
    if (isInApp) window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${sub}&body=${bod}`, '_blank');
    else window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${sub}&body=${bod}`;
  };

  const handleRefundInfo = () => {
    if (typeof window === 'undefined') return;
    const sub = encodeURIComponent('Refund or payment issue');
    const bod = encodeURIComponent(`Email: ${userEmail}\n\nJob ID / payment details / Phone number:\n`);
    const isInApp = typeof (window as any).ReactNativeWebView !== 'undefined';
    if (isInApp) window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${sub}&body=${bod}`, '_blank');
    else window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${sub}&body=${bod}`;
  };

  const handleOwnerCancelJob = async () => {
    if (!token) return;
    const trimmed = ownerJobId.trim();
    const jobIdNum = parseInt(trimmed, 10);
    if (!trimmed || Number.isNaN(jobIdNum) || jobIdNum <= 0) {
      setModalTitle('Invalid job ID'); setModalBody('Enter a valid job ID to cancel');
      setModalPrimaryLabel('OK'); modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalSecondaryLabel(null); setModalOpen(true); return;
    }
    try {
      setLoading(true);
      await apiJson<Job>(`/admin/jobs/${jobIdNum}/cancel`, { method: 'POST' }, token);
      setModalTitle('Job cancelled'); setModalBody(`Job #${jobIdNum} has been cancelled.`);
      setModalPrimaryLabel('OK'); modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalSecondaryLabel(null); modalSecondaryActionRef.current = null; setModalOpen(true);
      await fetchStats();
    } catch (err: any) {
      setModalTitle('Cancel failed'); setModalBody(err?.message ?? 'Failed to cancel job');
      setModalPrimaryLabel('OK'); modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalSecondaryLabel(null); modalSecondaryActionRef.current = null; setModalOpen(true);
    } finally { setLoading(false); }
  };

  const handleResetPaper = async (printerPublicId: string, printerName: string) => {
    if (!token) return;
    try {
      setLoading(true);
      await apiJson<PrinterType>(`/admin/printers/${printerPublicId}/paper/reset`, { method: 'POST' }, token);
      setModalTitle('Paper usage reset'); setModalBody(`Paper usage has been reset for ${printerName}.`);
      setModalPrimaryLabel('OK'); modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalSecondaryLabel(null); modalSecondaryActionRef.current = null; setModalOpen(true);
      await fetchPrinters();
    } catch (err: any) {
      setModalTitle('Reset failed'); setModalBody(err?.message ?? 'Failed to reset paper usage');
      setModalPrimaryLabel('OK'); modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalSecondaryLabel(null); modalSecondaryActionRef.current = null; setModalOpen(true);
    } finally { setLoading(false); }
  };

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo" style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Profile</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack} style={{ marginRight: 8 }}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
          <button type="button" className="icon-button" aria-label="Logout" onClick={() => { void logout(); }}>
            <LogOut size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="activity-section" style={{ paddingTop: 0 }}>

          {/* ── Hero Profile Banner ── */}
          <div style={{
            background: 'linear-gradient(135deg, var(--accent) 0%, #c0390f 100%)',
            borderRadius: 'var(--radius-md)',
            padding: '24px 20px 20px',
            marginBottom: 16,
            position: 'relative',
            overflow: 'hidden',
          }}>
            {/* Decorative rings */}
            <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.12)', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', top: -10, right: -10, width: 70, height: 70, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.10)', pointerEvents: 'none' }} />

            {/* Refresh button */}
            <button
              type="button"
              onClick={() => void fetchStats()}
              style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 2, padding: '6px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <RefreshCw size={13} strokeWidth={2.4} style={{ color: '#fff', animation: loading ? 'spin 1s linear infinite' : 'none' }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', letterSpacing: '0.04em' }}>Refresh</span>
            </button>

            {/* Avatar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
              <div style={{
                width: 60, height: 60, borderRadius: '50%',
                background: 'rgba(255,255,255,0.18)',
                border: '2px solid rgba(255,255,255,0.4)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                <span style={{ fontSize: 24, fontWeight: 900, color: '#ffffff' }}>{initial}</span>
              </div>
              <div>
                <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)', margin: 0 }}>
                  Signed in as
                </p>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#ffffff', marginTop: 2, wordBreak: 'break-all' }}>
                  {email || 'user'}
                </div>
                {isAdmin && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 800, background: 'rgba(255,255,255,0.18)', color: '#fff', borderRadius: 2, padding: '2px 8px', marginTop: 4, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                    <Shield size={9} strokeWidth={2.5} /> Admin
                  </span>
                )}
              </div>
            </div>

            {/* Stat pills */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {stats ? (
                <>
                  {[
                    { label: 'Total Jobs', val: stats.total },
                    { label: 'Active', val: stats.active },
                    { label: 'Printed', val: stats.printed },
                  ].map(({ label, val }) => (
                    <div key={label} style={{
                      background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)',
                      borderRadius: 2, padding: '5px 12px', display: 'flex', alignItems: 'center', gap: 6,
                    }}>
                      <span style={{ fontSize: 14, fontWeight: 900, color: '#ffffff' }}>{val}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.75)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
                    </div>
                  ))}
                </>
              ) : loading ? (
                <div className="skel" style={{ width: 200, height: 28, borderRadius: 2, background: 'rgba(255,255,255,0.15)' }} />
              ) : null}
            </div>
          </div>

          {/* ── Appearance ── */}
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)', marginBottom: 14, padding: '4px 16px 8px' }}>
            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)', margin: '12px 0 2px' }}>Appearance</p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(232,82,42,0.10)', border: '1px solid rgba(232,82,42,0.20)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', flexShrink: 0 }}>
                  {themeMode === 'dark' ? <Moon size={16} strokeWidth={2.2} /> : themeMode === 'light' ? <Sun size={16} strokeWidth={2.2} /> : <Monitor size={16} strokeWidth={2.2} />}
                </span>
                <div>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Theme</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{themeMode === 'system' ? 'System default' : themeMode === 'dark' ? 'Dark mode' : 'Light mode'}</span>
                </div>
              </div>
              {/* Segmented pill toggle */}
              <div style={{ display: 'flex', background: 'var(--bg-muted)', borderRadius: 2, padding: 3, gap: 2, border: '1px solid var(--border)' }}>
                {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSetTheme(m)}
                    style={{
                      padding: '4px 10px', borderRadius: 2, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700,
                      background: themeMode === m ? 'var(--text)' : 'transparent',
                      color: themeMode === m ? 'var(--surface)' : 'var(--text-muted)',
                      transition: 'all 0.18s ease',
                    }}
                  >
                    {m === 'light' ? 'Light' : m === 'dark' ? 'Dark' : 'Auto'}
                  </button>
                ))}
              </div>
            </div>

            {/* Notifications */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <span style={{ width: 34, height: 34, borderRadius: 10, background: pushSubscribed ? 'rgba(34,197,94,0.10)' : 'rgba(232,82,42,0.10)', border: `1px solid ${pushSubscribed ? 'rgba(34,197,94,0.25)' : 'rgba(232,82,42,0.20)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: pushSubscribed ? '#22c55e' : 'var(--accent)', flexShrink: 0 }}>
                  {pushSubscribed ? <Bell size={16} strokeWidth={2.2} /> : <BellOff size={16} strokeWidth={2.2} />}
                </span>
                <div>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Notifications</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', maxWidth: 160 }}>
                    {!pushSupported ? 'Not supported on this browser' : pushSubscribed ? 'Alerts enabled' : pushPermission === 'denied' ? 'Blocked in browser settings' : 'Get printer alerts'}
                  </span>
                </div>
              </div>
              {/* Toggle switch */}
              <button
                type="button"
                onClick={handlePushToggle}
                disabled={!pushSupported || pushLoading || pushPermission === 'denied'}
                style={{
                  width: 46, height: 26, borderRadius: 2, border: 'none', cursor: pushSupported && !pushLoading && pushPermission !== 'denied' ? 'pointer' : 'not-allowed',
                  background: pushSubscribed ? '#22c55e' : 'var(--bg-muted)', position: 'relative',
                  transition: 'background 0.22s ease', flexShrink: 0, padding: 0,
                  boxShadow: pushSubscribed ? '0 0 0 3px rgba(34,197,94,0.15)' : 'none',
                }}
                aria-label="Toggle notifications"
              >
                <span style={{
                  position: 'absolute', top: 3, left: pushSubscribed ? 23 : 3,
                  width: 20, height: 20, borderRadius: '50%', background: '#fff',
                  transition: 'left 0.22s ease', boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
                }} />
              </button>
            </div>
          </div>

          {/* ── Wallet shortcut ── */}
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)', marginBottom: 14, padding: '4px 16px' }}>
            <MenuRow
              icon={<Wallet size={16} strokeWidth={2.2} />}
              label="My Wallet"
              sub="View balance, top-up & transaction history"
              onClick={() => router.push('/wallet').catch(() => { })}
            />
          </div>

          {/* ── Invoices ── */}
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)', marginBottom: 14, padding: '4px 16px' }}>
            <button
              type="button"
              onClick={() => {
                setInvoicesExpanded((v) => !v);
                if (!invoicesExpanded && invoices.length === 0) void fetchInvoices();
              }}
              style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', width: '100%', cursor: 'pointer', boxSizing: 'border-box' }}
            >
              <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(232,82,42,0.10)', border: '1px solid rgba(232,82,42,0.20)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', flexShrink: 0 }}>
                <FileText size={16} strokeWidth={2.2} />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Invoices</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>All paid jobs including refunds</span>
              </span>
              {invoicesExpanded
                ? <ChevronUp size={16} strokeWidth={2.2} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                : <ChevronDown size={16} strokeWidth={2.2} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              }
            </button>

            {invoicesExpanded && (
              <div style={{ paddingBottom: 8 }}>
                <div style={{ height: 1, background: 'var(--border)', marginBottom: 8 }} />
                {loadingInvoices && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
                    {[1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 56, borderRadius: 'var(--radius-sm)' }} />)}
                  </div>
                )}
                {invoiceError && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#ef4444', fontSize: 13, padding: '8px 0' }}>
                    <AlertCircle size={14} />{invoiceError}
                  </div>
                )}
                {!loadingInvoices && !invoiceError && invoices.length === 0 && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 0' }}>No invoices yet.</p>
                )}
                {!loadingInvoices && invoices.length > 0 && (
                  <div className="job-list">
                    {invoices.map((inv) => (
                      <button
                        key={inv.payment_id}
                        type="button"
                        className="job-row stagger-item"
                        onClick={() => router.push(`/invoices/${inv.payment_id}`).catch(() => { })}
                        style={{ width: '100%' }}
                      >
                        <div className="job-main">
                          <div className="job-filename">{inv.invoice_number}</div>
                          <div className="job-meta">
                            ₹{inv.amount} · {inv.status}{inv.printer_name ? ` · ${inv.printer_name}` : ''}
                          </div>
                          {inv.job_original_filename && (
                            <div className="job-meta">{inv.job_original_filename} ({inv.job_page_count ?? '-'} pages)</div>
                          )}
                          {inv.created_at && <div className="job-meta">{new Date(inv.created_at).toLocaleString()}</div>}
                        </div>
                        <Download size={14} strokeWidth={2} style={{ color: 'var(--text-muted)', flexShrink: 0 }}
                          onClick={(e) => { e.stopPropagation(); handleDownloadInvoicePdf(inv); }}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Support ── */}
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)', marginBottom: 14, padding: '4px 16px' }}>
            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)', margin: '12px 0 2px' }}>Support</p>
            <MenuRow icon={<HelpCircle size={16} strokeWidth={2.2} />} label="How to use the kiosk" sub="Watch a short walkthrough video" onClick={handleOpenHelp} />
            <MenuRow icon={<Mail size={16} strokeWidth={2.2} />} label="Contact support" sub="Email our team with your issue" onClick={handleContactSupport} />
            <MenuRow icon={<Wallet size={16} strokeWidth={2.2} />} label="Wallet issues" sub="Top-up not credited · Balance incorrect" onClick={handleWalletSupport} />
            <MenuRow icon={<AlertCircle size={16} strokeWidth={2.2} />} label="Refunds & payment issues" sub="Charged but no print? Let us know" onClick={handleRefundInfo} />
            <MenuRow icon={<Shield size={16} strokeWidth={2.2} />} label="Terms of Service" right={<ExternalLink size={14} strokeWidth={2} style={{ color: 'var(--text-muted)' }} />} onClick={() => router.push('/policies/terms').catch(() => { })} />
            <MenuRow icon={<Shield size={16} strokeWidth={2.2} />} label="Privacy Policy" right={<ExternalLink size={14} strokeWidth={2} style={{ color: 'var(--text-muted)' }} />} onClick={() => router.push('/policies/privacy').catch(() => { })} />
            <div style={{ borderBottom: 'none' }}>
              <MenuRow icon={<Shield size={16} strokeWidth={2.2} />} label="Refund & Cancellation Policy" right={<ExternalLink size={14} strokeWidth={2} style={{ color: 'var(--text-muted)' }} />} onClick={() => router.push('/policies/refund').catch(() => { })} />
            </div>
          </div>

          {/* ── Admin Panel ── */}
          {isAdmin && (
            <div className="live-card" style={{ borderRadius: 'var(--radius-md)', marginBottom: 14, border: '1px solid rgba(232,82,42,0.30)', padding: '4px 16px' }}>
              <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)', margin: '12px 0 8px' }}>Owner Dashboard</p>

              <MenuRow 
                icon={<Briefcase size={16} strokeWidth={2.2} />} 
                label="Settlements & Payouts" 
                sub="Review bank details and process kiosk owner payouts" 
                onClick={() => router.push('/owner/settlements').catch(() => { })} 
              />
              
              {/* Cancel job */}
              <div style={{ marginBottom: 12, marginTop: 16 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 600 }}>Cancel job by ID</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="number"
                    className="auth-input"
                    placeholder="Job ID"
                    value={ownerJobId}
                    onChange={(e) => setOwnerJobId(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    style={{ background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', padding: '0 16px', fontWeight: 800, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}
                    onClick={() => void handleOwnerCancelJob()}
                  >
                    Cancel
                  </button>
                </div>
              </div>

              {/* Printers */}
              <div style={{ height: 1, background: 'var(--border)', marginBottom: 12 }} />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, margin: 0 }}>Printers</p>
                <button type="button" className="chip" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => void fetchPrinters()}>
                  <RefreshCw size={11} strokeWidth={2.4} style={{ marginRight: 4 }} /> Refresh
                </button>
              </div>
              {printers.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>No printers loaded. Tap Refresh.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  {printers.map((p) => {
                    const capacity = p.paper_capacity ?? 250;
                    const used = p.paper_used ?? 0;
                    const remaining = Math.max(capacity - used, 0);
                    const pct = Math.round((remaining / capacity) * 100);
                    return (
                      <div key={p.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '12px', background: 'var(--bg-muted)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{p.name}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.printer_id} · {p.status}</div>
                          </div>
                          <button
                            type="button"
                            style={{ background: 'rgba(239,68,68,0.10)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 2, padding: '5px 12px', fontSize: 11, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
                            onClick={() => void handleResetPaper(p.printer_id, p.name)}
                          >
                            Reset Paper
                          </button>
                        </div>
                        {/* Paper progress bar */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 5, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: pct > 30 ? '#22c55e' : pct > 10 ? '#f59e0b' : '#ef4444', borderRadius: 2, transition: 'width 0.4s ease' }} />
                          </div>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', fontWeight: 600 }}>{remaining}/{capacity}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Sign out ── */}
          <button
            type="button"
            onClick={() => void logout()}
            style={{
              all: 'unset', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
              width: '100%', padding: '14px 0', borderRadius: 'var(--radius-md)', cursor: 'pointer',
              border: '1px solid rgba(239,68,68,0.30)', color: '#ef4444',
              fontSize: 14, fontWeight: 800, letterSpacing: '0.04em', boxSizing: 'border-box',
              transition: 'background 0.15s ease',
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(239,68,68,0.07)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
          >
            <LogOut size={16} strokeWidth={2.4} />
            Sign Out
          </button>

          <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', marginTop: 20, letterSpacing: '0.04em' }}>
            PrintIT · Kiosk-Ready
          </p>
        </section>
      </main>

      {/* ── Modal ── */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)} role="button" tabIndex={-1}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ position: 'relative' }}>
            <div className="modal-header" style={{ position: 'relative' }}>
              <div className="modal-header-accent" />
              <div style={{ fontWeight: 800, paddingTop: 4 }}>{modalTitle}</div>
              <div style={{ marginLeft: 'auto' }}>
                <button type="button" className="chip" style={{ fontSize: 12 }} onClick={() => setModalOpen(false)}>Close</button>
              </div>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>{modalBody}</div>
              {modalSecondaryLabel ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="chip" style={{ flex: 1, justifyContent: 'center', display: 'flex', padding: '10px 16px', borderRadius: 'var(--radius-md)' }}
                    onClick={() => { const fn = modalSecondaryActionRef.current; if (fn) fn(); else setModalOpen(false); }}>
                    {modalSecondaryLabel}
                  </button>
                  <button type="button" className="btn-select-files" style={{ flex: 1 }}
                    onClick={() => { const fn = modalPrimaryActionRef.current; if (fn) fn(); else setModalOpen(false); }}>
                    {modalPrimaryLabel}
                  </button>
                </div>
              ) : (
                <button type="button" className="btn-select-files" style={{ width: '100%' }}
                  onClick={() => { const fn = modalPrimaryActionRef.current; if (fn) fn(); else setModalOpen(false); }}>
                  {modalPrimaryLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfilePage;
