import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowLeft, CheckCircle, Clock, Download, Copy, AlertCircle, Printer, FileText, CreditCard } from 'lucide-react';
import { useAuth } from '../../lib/AuthContext';
import { apiJson } from '../../lib/api';
import { BASE_URL } from '../../lib/config';
import type { Invoice } from '../../lib/types';

const InvoiceDetailPage: React.FC = () => {
  const router = useRouter();
  const { token } = useAuth();
  const { paymentId } = router.query;

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!token || !paymentId) return;
    const idNum = Array.isArray(paymentId) ? parseInt(paymentId[0], 10) : parseInt(paymentId, 10);
    if (!idNum || Number.isNaN(idNum)) { setError('Invalid invoice id'); return; }

    const fetchInvoice = async () => {
      setLoading(true); setError(null);
      try {
        const data = await apiJson<Invoice>(`/payments/${idNum}/invoice`, { method: 'GET' }, token);
        setInvoice(data);
      } catch (err: any) {
        setError(err?.message ?? 'Failed to load invoice');
      } finally { setLoading(false); }
    };
    void fetchInvoice();
  }, [paymentId, token]);

  const handleBack = () => {
    if (window.history.length > 1) router.back();
    else router.push('/profile').catch(() => { });
  };

  const handleDownloadPdf = () => {
    if (!token || !invoice) return;
    const url = `${BASE_URL}/payments/${invoice.payment_id}/invoice.pdf?token=${encodeURIComponent(token)}`;
    window.open(url, '_blank', 'noopener');
  };

  const handleCopyId = () => {
    if (!invoice) return;
    navigator.clipboard.writeText(String(invoice.invoice_number || invoice.payment_id)).catch(() => { });
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const isPaid = invoice?.status === 'PAID';
  const isRefunded = invoice?.status === 'REFUNDED';
  const statusColor = isPaid ? '#22c55e' : isRefunded ? '#f59e0b' : '#ef4444';
  const paymentMethodLabel =
    invoice?.payment_method === 'WALLET' ? 'Wallet' :
    invoice?.payment_method === 'RAZORPAY' ? 'Razorpay' :
    invoice?.payment_method ?? '—';

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">
          <span className="accent-dot" />
          Invoice
        </div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="activity-section">

          {/* Loading */}
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="skel" style={{ height: 200, borderRadius: 'var(--radius-md)' }} />
              <div className="skel" style={{ height: 300, borderRadius: 'var(--radius-md)' }} />
              <div className="skel" style={{ height: 52, borderRadius: 'var(--radius-md)' }} />
            </div>
          )}

          {/* Error */}
          {error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.20)', borderRadius: 'var(--radius-md)', padding: '14px 16px' }}>
              <AlertCircle size={18} strokeWidth={2} style={{ color: '#ef4444', flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: '#ef4444', fontWeight: 600 }}>{error}</span>
            </div>
          )}

          {invoice && (
            <>
              {/* ── Hero Amount Card ── */}
              <div className="invoice-hero">
                <div className="invoice-hero-gradient" />
                <div className="invoice-hero-body">
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <p className="invoice-amount-label">Total Paid</p>
                      <p className="invoice-amount">
                        ₹{invoice.amount}
                        <span>{invoice.currency}</span>
                      </p>
                      <div className="invoice-number-row">
                        <span className="invoice-number">{invoice.invoice_number || `#${invoice.payment_id}`}</span>
                        <button type="button" className="invoice-copy-btn" onClick={handleCopyId}>
                          {copied
                            ? <CheckCircle size={10} strokeWidth={2.5} style={{ color: '#22c55e' }} />
                            : <Copy size={10} strokeWidth={2.5} />
                          }
                          {copied ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    {/* Status icon */}
                    <div style={{
                      width: 52, height: 52, borderRadius: '50%',
                      background: `${statusColor}18`, border: `1.5px solid ${statusColor}40`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: statusColor, flexShrink: 0,
                    }}>
                      {isPaid ? <CheckCircle size={24} strokeWidth={2} /> : isRefunded ? <span style={{ fontSize: 22 }}>↩</span> : <AlertCircle size={24} strokeWidth={2} />}
                    </div>
                  </div>

                  {/* Date + status badge */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
                    {invoice.created_at && (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                        {new Date(invoice.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                    <span
                      className="invoice-status-badge"
                      style={{ background: `${statusColor}18`, border: `1px solid ${statusColor}40`, color: statusColor }}
                    >
                      {isPaid ? <CheckCircle size={11} strokeWidth={2.5} /> : <Clock size={11} strokeWidth={2.5} />}
                      {invoice.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* ── Payment Details Table ── */}
              <div className="invoice-table">
                <div className="invoice-section-header">
                  <CreditCard size={10} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
                  Payment
                </div>
                {invoice.payment_method && (
                  <div className="invoice-row">
                    <span className="invoice-row-label">Method</span>
                    <span className="invoice-row-value">{paymentMethodLabel}</span>
                  </div>
                )}
                <div className="invoice-row">
                  <span className="invoice-row-label">Payment ID</span>
                  <span className="invoice-row-value" style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>
                    #{invoice.payment_id}
                  </span>
                </div>
              </div>

              {/* ── Job Details Table ── */}
              {(invoice.job_original_filename || invoice.job_page_count != null || invoice.printer_name) && (
                <div className="invoice-table">
                  <div className="invoice-section-header">
                    <FileText size={10} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
                    Document
                  </div>
                  {invoice.job_original_filename && (
                    <div className="invoice-row">
                      <span className="invoice-row-label">File</span>
                      <span className="invoice-row-value">{invoice.job_original_filename}</span>
                    </div>
                  )}
                  {invoice.job_page_count != null && (
                    <div className="invoice-row">
                      <span className="invoice-row-label">Pages</span>
                      <span className="invoice-row-value">{invoice.job_page_count}</span>
                    </div>
                  )}
                  {invoice.printer_name && (
                    <div className="invoice-row">
                      <span className="invoice-row-label">Printer</span>
                      <span className="invoice-row-value">
                        {invoice.printer_name}
                        {invoice.printer_public_id && <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}> · {invoice.printer_public_id}</span>}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* ── Print Options Table ── */}
              {invoice.job_options && Object.keys(invoice.job_options).length > 0 && (
                <div className="invoice-table">
                  <div className="invoice-section-header">
                    <Printer size={10} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
                    Print Options
                  </div>
                  {Object.entries(invoice.job_options).map(([key, value]) => (
                    <div key={key} className="invoice-row">
                      <span className="invoice-row-label">{key.replace(/_/g, ' ')}</span>
                      <span className="invoice-row-value" style={{
                        color: value === true ? '#22c55e' : value === false ? 'var(--text-muted)' : 'var(--text)',
                        fontWeight: value === true ? 800 : 700,
                      }}>
                        {value === null ? 'Default' : value === true ? '✓ Yes' : value === false ? 'No' : String(value)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Download ── */}
              <div style={{ position: 'relative', marginBottom: 20 }}>
                <button
                  type="button"
                  className="btn-select-files"
                  style={{ borderRadius: 'var(--radius-md)', gap: 10, justifyContent: 'center', display: 'flex', width: '100%' }}
                  onClick={handleDownloadPdf}
                >
                  <Download size={16} strokeWidth={2.4} />
                  Download PDF Invoice
                </button>
                <span className="btn-badge" style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                  PDF
                </span>
              </div>

              <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-subtle)', letterSpacing: '0.04em', marginBottom: 8 }}>
                PrintIT · Tax Invoice · {new Date(invoice.created_at || Date.now()).getFullYear()}
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  );
};

export default InvoiceDetailPage;
