import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { apiJson } from '../lib/api';

import type { PaymentOrder } from '../lib/types';

type Mode = 'single' | 'multi';

type RazorpayHandlerResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

const PaymentPage: React.FC = () => {
  const { token } = useAuth();
  const router = useRouter();
  const [razorpayReady, setRazorpayReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalBody, setModalBody] = useState<string>('');
  const [modalPrimaryLabel, setModalPrimaryLabel] = useState<string>('OK');
  const modalPrimaryActionRef = React.useRef<(() => void) | null>(null);
  const [modalShowConfetti, setModalShowConfetti] = useState(false);

  const isReady = router.isReady;
  const query = router.query;

  const mode: Mode = (query.mode as Mode) || 'single';
  const jobId =
    typeof query.jobId === 'string' && query.jobId
      ? parseInt(query.jobId, 10)
      : undefined;
  const jobIds: number[] | undefined =
    typeof query.jobIds === 'string' && query.jobIds
      ? query.jobIds
        .split(',')
        .map((v) => parseInt(v.trim(), 10))
        .filter((v) => !Number.isNaN(v))
      : undefined;

  const isMulti = mode === 'multi' || (Array.isArray(jobIds) && jobIds.length > 1);
  const jobCount = Array.isArray(jobIds) && jobIds.length > 0 ? jobIds.length : 1;

  const printerName =
    typeof query.printerName === 'string' && query.printerName
      ? query.printerName
      : undefined;
  const printerPublicId =
    typeof query.printerPublicId === 'string' && query.printerPublicId
      ? query.printerPublicId
      : undefined;

  const paymentOrder: PaymentOrder | null = useMemo(() => {
    if (!query.paymentId || !query.amount || !query.baseAmount || !query.platformFee) {
      return null;
    }
    const amount = parseFloat(String(query.amount));
    const baseAmount = parseFloat(String(query.baseAmount));
    const platformFee = parseFloat(String(query.platformFee));
    const paymentId = parseInt(String(query.paymentId), 10);
    const currency = String(query.currency || 'INR');
    const razorpayOrderId = String(query.razorpayOrderId || '');
    const razorpayKeyId = String(query.razorpayKeyId || '');

    if (
      Number.isNaN(amount) ||
      Number.isNaN(baseAmount) ||
      Number.isNaN(platformFee) ||
      Number.isNaN(paymentId) ||
      !razorpayOrderId ||
      !razorpayKeyId
    ) {
      return null;
    }

    return {
      payment_id: paymentId,
      job_id: jobId ?? (Array.isArray(jobIds) && jobIds.length > 0 ? jobIds[0] : 0),
      printer_id: 0,
      printer_public_id: printerPublicId || '',
      amount,
      base_amount: baseAmount,
      platform_fee: platformFee,
      currency,
      razorpay_order_id: razorpayOrderId,
      razorpay_key_id: razorpayKeyId,
    };
  }, [query, jobId, jobIds, printerPublicId]);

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
    script.onload = () => {
      setRazorpayReady(true);
    };
    script.onerror = () => {
      setModalTitle('Payment unavailable');
      setModalBody('Failed to load payment widget. Please refresh the page and try again.');
      setModalPrimaryLabel('OK');
      modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalShowConfetti(false);
      setModalOpen(true);
    };
    document.body.appendChild(script);
  }, []);

  const handleBackNav = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/').catch(() => { });
    }
  };

  const handleCancel = () => {
    setModalTitle('Payment cancelled');
    setModalBody('No money was captured. You can try again when you are ready.');
    setModalPrimaryLabel('Back to jobs');
    modalPrimaryActionRef.current = () => {
      setModalOpen(false);
      router.push('/').catch(() => { });
    };
    setModalShowConfetti(false);
    setModalOpen(true);
  };

  const handleSuccess = async (message: RazorpayHandlerResponse) => {
    if (!token || !paymentOrder) return;

    try {
      setSubmitting(true);
      await apiJson(
        '/payments/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            payment_id: paymentOrder.payment_id,
            razorpay_order_id: message.razorpay_order_id,
            razorpay_payment_id: message.razorpay_payment_id,
            razorpay_signature: message.razorpay_signature,
          }),
        },
        token,
      );

      const count = jobCount;
      setModalTitle('Payment successful');
      setModalBody(
        count > 1
          ? `Payment verified and ${count} jobs queued for printing.`
          : 'Payment verified and job queued for printing.',
      );
      setModalPrimaryLabel('Done');
      modalPrimaryActionRef.current = () => {
        setModalOpen(false);
        router.push('/').catch(() => { });
      };
      setModalShowConfetti(true);
      setModalOpen(true);
    } catch (err: any) {
      setModalTitle('Payment verification failed');
      setModalBody(err?.message ?? 'Failed to verify payment or queue job');
      setModalPrimaryLabel('OK');
      modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalShowConfetti(false);
      setModalOpen(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleWebPay = () => {
    if (!paymentOrder) return;

    const RazorpayConstructor = (window as any).Razorpay;
    if (!RazorpayConstructor) {
      setModalTitle('Please wait');
      setModalBody('Payment widget is not ready yet. Please try again.');
      setModalPrimaryLabel('OK');
      modalPrimaryActionRef.current = () => setModalOpen(false);
      setModalShowConfetti(false);
      setModalOpen(true);
      return;
    }

    const totalAmount = paymentOrder.amount;
    const amountPaise = Math.round(totalAmount * 100);

    let printerLabel = paymentOrder.printer_public_id;
    if (printerName) {
      printerLabel = printerName;
    }

    let description: string;
    if (isMulti) {
      description = `${jobCount} jobs | ${printerLabel}`;
    } else {
      const safeJobId = jobId ?? (Array.isArray(jobIds) && jobIds.length > 0 ? jobIds[0] : '');
      description = `Job #${safeJobId} | ${printerLabel}`;
    }

    const rzp = new RazorpayConstructor({
      key: paymentOrder.razorpay_key_id,
      amount: `${amountPaise}`,
      currency: paymentOrder.currency,
      name: 'PrintIT',
      description,
      order_id: paymentOrder.razorpay_order_id,
      handler: (response: RazorpayHandlerResponse) => {
        void handleSuccess({
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: () => {
          handleCancel();
        },
      },
      theme: { color: 'var(--accent)' },
    });

    rzp.open();
  };

  if (!isReady || !paymentOrder) {
    return (
      <div className="app-root">
        <header className="top-bar">
          <div className="top-bar-logo">PAY &amp; CONFIRM</div>
          <div className="top-bar-right">
            <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBackNav}>
              <ArrowLeft size={18} strokeWidth={2.4} />
            </button>
          </div>
        </header>
        <main className="main-scroll">
          <section className="activity-section">
            <div className="live-card">
              <p className="hero-subtitle">Preparing payment…</p>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">PAY &amp; CONFIRM</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBackNav}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="activity-section">

          {/* Step label */}
          <div style={{ marginBottom: 20 }}>
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 4 }}>Final step</p>
            <h1 style={{ fontSize: 22, fontWeight: 950, letterSpacing: '-0.02em', color: 'var(--text)', margin: 0 }}>Complete your order</h1>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>Review the breakdown below and tap <span style={{ color: 'var(--accent)', fontWeight: 700 }}>Continue to payment</span> when ready.</p>
          </div>

          {/* Price card */}
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)', marginBottom: 12 }}>
            {/* Big price hero */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, marginBottom: 16 }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total Payable</span>
                <p style={{ fontSize: 40, fontWeight: 950, letterSpacing: '-0.03em', lineHeight: 1, color: 'var(--accent)', margin: 0, marginTop: 2 }}>
                  ₹{paymentOrder.amount.toFixed(2)}
                </p>
              </div>
            </div>

            {/* Breakdown rows */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Print cost</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>₹{paymentOrder.base_amount.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Gateway fee <span style={{ fontSize: 11, color: 'var(--text-muted)', opacity: 0.75 }}>(2%, max ₹2)</span></span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>₹{paymentOrder.platform_fee.toFixed(2)}</span>
              </div>
              <div style={{ height: 1, background: 'var(--border)' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Total</span>
                <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent)' }}>₹{paymentOrder.amount.toFixed(2)}</span>
              </div>
            </div>

            {/* Info note */}
            <p style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              🔒 Once payment is successful, your {isMulti ? 'jobs' : 'job'} will be queued until {isMulti ? 'they are' : 'it is'} printed or cancelled by the operator. Gateway fees are not kept by us.
            </p>

            {/* Button */}
            <div style={{ marginTop: 16 }}>
              {submitting && (
                <p style={{ fontSize: 13, marginBottom: 8, color: 'var(--text-muted)' }}>Confirming payment…</p>
              )}
              <button
                type="button"
                className="btn-select-files"
                style={{ width: '100%', opacity: !razorpayReady || submitting ? 0.7 : 1 }}
                onClick={handleWebPay}
                disabled={!razorpayReady || submitting}
              >
                {razorpayReady ? 'Continue to payment →' : 'Loading payment widget…'}
              </button>
            </div>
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
                  <p className="receipt-title">Payment confirmed!</p>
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

export default PaymentPage;
