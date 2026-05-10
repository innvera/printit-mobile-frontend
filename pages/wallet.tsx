import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, IndianRupee, ReceiptText } from 'lucide-react';
import { useRouter } from 'next/router';
import { useAuth } from '../lib/AuthContext';
import { apiJson } from '../lib/api';

type WalletLedgerItem = {
  id: number;
  amount: number;
  entry_type: string;
  status: string;
  reference_type?: string | null;
  reference_id?: string | null;
  created_at: string;
};

type WalletLedgerResponse = {
  balance: number;
  items: WalletLedgerItem[];
};

type WalletTopupOrderResponse = {
  ledger_id: number;
  amount: number;
  currency: string;
  razorpay_order_id: string;
  razorpay_key_id: string;
};

type RazorpayHandlerResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

const WalletPage: React.FC = () => {
  const router = useRouter();
  const { token } = useAuth();

  const [balance, setBalance] = useState<number>(0);
  const [displayBalance, setDisplayBalance] = useState<number>(0);
  const [balanceKey, setBalanceKey] = useState(0);
  const prevBalRef = useRef<number>(0);
  const [items, setItems] = useState<WalletLedgerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Count-up: prev → new, never flashes to 0
  useEffect(() => {
    const startVal = prevBalRef.current;
    const endVal = balance;
    prevBalRef.current = endVal;
    if (startVal === endVal) { setDisplayBalance(endVal); return; }
    const duration = 600;
    const startTime = performance.now();
    const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
    let raf: number;
    const tick = (now: number) => {
      const elapsed = Math.min(now - startTime, duration);
      setDisplayBalance(startVal + (endVal - startVal) * easeOut(elapsed / duration));
      if (elapsed < duration) raf = requestAnimationFrame(tick);
      else setDisplayBalance(endVal);
    };
    setBalanceKey((k) => k + 1);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [balance]);
  const [topupAmount, setTopupAmount] = useState<string>('');
  const [razorpayReady, setRazorpayReady] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalBody, setModalBody] = useState<string>('');
  const [modalPrimaryLabel, setModalPrimaryLabel] = useState<string>('OK');
  const modalPrimaryActionRef = useRef<(() => void) | null>(null);
  const [modalShowConfetti, setModalShowConfetti] = useState(false);

  const fetchWallet = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<WalletLedgerResponse>('/wallet/ledger', { method: 'GET' }, token);
      setBalance(typeof data.balance === 'number' ? data.balance : 0);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load wallet');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchWallet();
  }, [fetchWallet]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const existing = document.getElementById('razorpay-checkout-js');
    if (existing) {
      setRazorpayReady(true);
      return;
    }

    const script = document.createElement('script');
    script.id = 'razorpay-checkout-js';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => setRazorpayReady(true);
    script.onerror = () => {
      setRazorpayReady(false);
    };
    document.body.appendChild(script);
  }, []);

  const openModal = (next: {
    title: string;
    body: string;
    primaryLabel?: string;
    primaryAction?: (() => void) | null;
    confetti?: boolean;
  }) => {
    setModalTitle(next.title);
    setModalBody(next.body);
    setModalPrimaryLabel(next.primaryLabel ?? 'OK');
    modalPrimaryActionRef.current = next.primaryAction ?? (() => setModalOpen(false));
    setModalShowConfetti(!!next.confetti);
    setModalOpen(true);
  };

  const parsedTopup = useMemo(() => {
    const n = parseFloat(topupAmount);
    if (!topupAmount || Number.isNaN(n)) return null;
    return n;
  }, [topupAmount]);

  const handleTopup = async () => {
    if (!token) return;
    if (!razorpayReady) {
      openModal({
        title: 'Please wait',
        body: 'Payment widget is not ready yet. Please try again.',
      });
      return;
    }

    const amount = parsedTopup;
    if (amount == null || amount <= 0) {
      openModal({ title: 'Invalid amount', body: 'Enter a valid top-up amount.' });
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const order = await apiJson<WalletTopupOrderResponse>(
        '/wallet/topup/order',
        { method: 'POST', body: JSON.stringify({ amount_rupees: amount }) },
        token,
      );

      const RazorpayConstructor = (window as any).Razorpay;
      if (!RazorpayConstructor) {
        throw new Error('Payment widget not available');
      }

      const amountPaise = Math.round(order.amount * 100);

      const rzp = new RazorpayConstructor({
        key: order.razorpay_key_id,
        amount: `${amountPaise}`,
        currency: order.currency,
        name: 'PrintIT Wallet',
        description: `Wallet top-up ₹${order.amount.toFixed(2)}`,
        order_id: order.razorpay_order_id,
        handler: (_response: RazorpayHandlerResponse) => {
          openModal({
            title: 'Top-up in progress',
            body: 'If payment succeeded, your wallet will update shortly.',
            primaryLabel: 'Refresh',
            primaryAction: () => {
              setModalOpen(false);
              void fetchWallet();
            },
            confetti: true,
          });
        },
        modal: {
          ondismiss: () => {
            openModal({
              title: 'Top-up cancelled',
              body: 'No money was added. You can try again anytime.',
              primaryLabel: 'OK',
              primaryAction: () => setModalOpen(false),
            });
          },
        },
        theme: { color: 'var(--accent)' },
      });

      rzp.open();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to start top-up');
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/').catch(() => { });
    }
  };

  const formatAmount = (amt: number) => {
    const sign = amt >= 0 ? '+' : '-';
    const abs = Math.abs(amt);
    return `${sign}₹${abs.toFixed(2)}`;
  };

  const quickTopups = [50, 100, 200, 500];

  const formatEntryTitle = (it: WalletLedgerItem) => {
    const t = String(it.entry_type || '').replace(/_/g, ' ').toLowerCase();
    if (t.includes('topup')) return 'Wallet Top-up';
    if (t.includes('bank refund')) return 'Returned to users bank';
    if (t.includes('hold')) return 'Print payment';
    if (t.includes('debit')) return 'Print payment';
    if (t.includes('refund')) return 'Refund';
    if (t.includes('credit')) return 'Credit';
    return it.entry_type;
  };

  const formatStatusLabel = (status: string) => {
    const s = String(status || '').toUpperCase();
    if (s === 'SUCCESS') return 'Success';
    if (s === 'PENDING') return 'Pending';
    if (s === 'FAILED') return 'Failed';
    return s;
  };

  const statusPillStyle = (status: string): React.CSSProperties => {
    const s = String(status || '').toUpperCase();
    if (s === 'SUCCESS') {
      return {
        background: 'rgba(34, 197, 94, 0.14)',
        border: '1px solid rgba(34, 197, 94, 0.35)',
        color: 'var(--success)',
      };
    }
    if (s === 'FAILED') {
      return {
        background: 'rgba(239, 68, 68, 0.14)',
        border: '1px solid rgba(239, 68, 68, 0.35)',
        color: '#ef4444',
      };
    }
    return {
      background: 'rgba(148, 163, 184, 0.12)',
      border: '1px solid rgba(148, 163, 184, 0.30)',
      color: 'var(--text-muted)',
    };
  };

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">WALLET</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">

        {/* ── Balance hero ── */}
        <section className="activity-section" style={{ paddingBottom: 0 }}>
          <div style={{ marginBottom: 16 }}>
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 4 }}>PrintIT Wallet</p>
            <h1 style={{ fontSize: 22, fontWeight: 950, letterSpacing: '-0.02em', color: 'var(--text)', margin: 0 }}>Your balance</h1>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>Add money and pay for prints <span style={{ color: 'var(--accent)', fontWeight: 700 }}>without gateway fees</span>.</p>
          </div>

          <div
            className="live-card"
            style={{ borderRadius: 'var(--radius-md)', display: 'block' }}
          >
            {/* Balance row */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block' }}>Available Balance</span>
                {loading && items.length === 0 ? (
                  <div className="skel skel-line lg" style={{ width: 180, marginTop: 6 }} />
                ) : (
                  <div
                    style={{
                      fontSize: 40, fontWeight: 950, letterSpacing: '-0.03em',
                      lineHeight: 1.05, color: 'var(--accent)', marginTop: 4,
                      display: 'block', width: '100%',
                      fontVariantNumeric: 'tabular-nums',
                      fontFeatureSettings: '"tnum"',
                    }}
                  >
                    ₹{displayBalance.toFixed(2)}
                  </div>
                )}
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.4 }}>Use wallet balance at checkout — no extra charges.</p>
              </div>
              <div
                style={{
                  width: 52, height: 52, borderRadius: 'var(--radius-md)',
                  background: 'rgba(232, 82, 42, 0.10)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: '1px solid rgba(232, 82, 42, 0.22)', flexShrink: 0,
                  marginTop: 2,
                }}
              >
                <IndianRupee size={24} strokeWidth={2.6} style={{ color: 'var(--accent)' }} />
              </div>
            </div>

            {/* Divider */}
            <div style={{ height: 1, background: 'var(--border)', margin: '16px 0' }} />

            {/* Quick topup chips */}
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 10 }}>Quick top-up</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {quickTopups.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={String(parsedTopup) === String(amt) ? 'chip chip-primary' : 'chip'}
                  style={{ fontWeight: 700 }}
                  onClick={() => setTopupAmount(String(amt))}
                  disabled={loading}
                >
                  +₹{amt}
                </button>
              ))}
            </div>

            {/* Custom amount input + button */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="auth-input"
                inputMode="decimal"
                placeholder="Custom amount (₹)"
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn-select-files"
                style={{ whiteSpace: 'nowrap', flexShrink: 0, width: 'auto', opacity: loading ? 0.75 : 1 }}
                onClick={() => void handleTopup()}
                disabled={loading}
              >
                Add money
              </button>
            </div>

            {error && (
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.20)', borderRadius: 'var(--radius-sm)', padding: '8px 12px' }}>
                <span style={{ color: '#ef4444' }}>⚠</span>
                <span style={{ color: '#ef4444', fontSize: 13, fontWeight: 600 }}>{error}</span>
              </div>
            )}
          </div>
        </section>

        {/* ── History ── */}
        <section className="activity-section">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)' }}>Transaction History</span>
            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
            <button
              type="button"
              className="chip"
              style={{ fontSize: 11, padding: '4px 10px' }}
              onClick={() => void fetchWallet()}
              disabled={loading}
            >
              Refresh
            </button>
          </div>

          <div className="job-list">
            {loading && items.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="job-row" style={{ alignItems: 'center', gap: 10 }}>
                    <div className="skel" style={{ width: 38, height: 38, borderRadius: 14 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="skel skel-line" style={{ width: '62%' }} />
                      <div style={{ height: 8 }} />
                      <div className="skel skel-line sm" style={{ width: '44%' }} />
                    </div>
                    <div className="skel skel-line" style={{ width: 72 }} />
                  </div>
                ))}
              </div>
            )}

            {!loading && items.length === 0 && (
              <div className="empty-state">
                <div style={{ fontSize: 28, marginBottom: 8 }}>🧾</div>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>No transactions yet</div>
                <div className="hero-subtitle">Top up your wallet to get started.</div>
              </div>
            )}

            {items.map((it) => {
              const isCredit = it.amount >= 0;
              const Icon = isCredit ? ArrowDownLeft : ArrowUpRight;
              const isPrintPayment = it.entry_type === 'HOLD' || it.entry_type === 'DEBIT';
              const referenceLabel = it.reference_id
                ? isPrintPayment
                  ? ` · Job #${it.reference_id}`
                  : it.reference_type
                    ? ` · ${it.reference_type} #${it.reference_id}`
                    : ` · #${it.reference_id}`
                : '';
              return (
                <div
                  key={it.id}
                  className="job-row"
                  style={{ alignItems: 'center', gap: 10 }}
                >
                  <div
                    style={{
                      width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      border: '1px solid var(--border)',
                      background: isCredit ? 'rgba(34, 197, 94, 0.10)' : 'rgba(232, 82, 42, 0.08)',
                      color: isCredit ? '#22c55e' : 'var(--accent)',
                    }}
                  >
                    <Icon size={16} strokeWidth={2.6} />
                  </div>

                  <div className="job-main">
                    <div className="job-filename" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{formatEntryTitle(it)}</span>
                      {it.status && it.status !== 'SUCCESS' && (
                        <span
                          style={{
                            fontSize: 10, padding: '2px 7px', borderRadius: 2,
                            fontWeight: 800, letterSpacing: '0.04em',
                            ...statusPillStyle(it.status),
                          }}
                        >
                          {formatStatusLabel(it.status)}
                        </span>
                      )}
                    </div>
                    <div className="job-meta">
                      {new Date(it.created_at).toLocaleString()}{referenceLabel}
                    </div>
                  </div>

                  <div
                    style={{
                      fontWeight: 900, letterSpacing: '-0.01em', flexShrink: 0,
                      color: isCredit ? '#22c55e' : 'var(--text)',
                    }}
                  >
                    {formatAmount(it.amount)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)} role="button" tabIndex={-1}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ position: 'relative' }}
          >
            {modalShowConfetti && (
              <div className="confetti" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, i) => {
                  const left = `${(i / 18) * 100}%`;
                  const delay = `${(i % 6) * 30}ms`;
                  const colors = ['#22c55e', 'var(--accent)', '#f97316', '#a78bfa', '#facc15'];
                  return <span key={i} style={{ left, background: colors[i % colors.length], animationDelay: delay }} />;
                })}
              </div>
            )}
            <div className="modal-header" style={{ position: 'relative' }}>
              <div className="modal-header-accent" />
              <div style={{ fontWeight: 800 }}>{modalTitle}</div>
              <div style={{ marginLeft: 'auto' }}>
                <button type="button" className="chip" style={{ fontSize: 12 }} onClick={() => setModalOpen(false)}>Close</button>
              </div>
            </div>
            <div className={`modal-body${modalShowConfetti ? ' receipt-modal-body' : ''}`}>
              {modalShowConfetti ? (
                <div className="receipt-paper">
                  <div className="receipt-icon">✓</div>
                  <p className="receipt-title">{modalTitle}</p>
                  <p className="receipt-detail">{modalBody}</p>
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>{modalBody}</div>
              )}
              <button
                type="button"
                className="btn-select-files"
                style={{ width: '100%' }}
                onClick={() => {
                  const fn = modalPrimaryActionRef.current;
                  if (fn) fn();
                  else setModalOpen(false);
                }}
              >
                {modalPrimaryLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WalletPage;
