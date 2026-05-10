import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowLeft, CheckCircle, XCircle, FileText, Check, DollarSign } from 'lucide-react';
import { useAuth } from '../../lib/AuthContext';
import { apiJson } from '../../lib/api';

type PendingBankDetail = {
  id: number;
  user_id: number;
  account_name: string;
  account_number: string;
  ifsc_code: string;
  pan_or_aadhar_front: string | null;
  pan_or_aadhar_back: string | null;
  status: string;
  created_at: string;
  user_email: string;
  user_phone: string | null;
  user_is_kiosk_owner: boolean;
};

type PendingSettlement = {
  user_id: number;
  user_email: string;
  user_phone: string | null;
  unsettled_revenue: number;
  bank_details: {
    account_name: string;
    account_number: string;
    ifsc_code: string;
  };
};

const SettlementsAdminPage: React.FC = () => {
  const router = useRouter();
  const { token, isAdmin } = useAuth();
  const [bankDetailsList, setBankDetailsList] = useState<PendingBankDetail[]>([]);
  const [settlementsList, setSettlementsList] = useState<PendingSettlement[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [processModalOpen, setProcessModalOpen] = useState(false);
  const [selectedUserForPayout, setSelectedUserForPayout] = useState<PendingSettlement | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutPeriodStart, setPayoutPeriodStart] = useState('');
  const [payoutPeriodEnd, setPayoutPeriodEnd] = useState('');
  const [txRef, setTxRef] = useState('');
  const [processingPayout, setProcessingPayout] = useState(false);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/profile').catch(() => { });
  };

  const fetchData = useCallback(async () => {
    if (!token || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [banks, payouts] = await Promise.all([
        apiJson<PendingBankDetail[]>('/owner/bank-details/pending', { method: 'GET' }, token),
        apiJson<PendingSettlement[]>('/owner/settlements/pending', { method: 'GET' }, token)
      ]);
      setBankDetailsList(banks);
      setSettlementsList(payouts);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load settling data');
    } finally {
      setLoading(false);
    }
  }, [token, isAdmin]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleBankApproval = async (detailId: number, status: 'APPROVED' | 'REJECTED') => {
    if (!token) return;
    try {
      await apiJson(`/owner/bank-details/${detailId}/status?status=${status}`, { method: 'POST' }, token);
      fetchData();
    } catch (err: any) {
      alert(err?.message ?? `Failed to ${status} bank details`);
    }
  };

  const openProcessModal = (user: PendingSettlement) => {
    setSelectedUserForPayout(user);
    setPayoutAmount(user.unsettled_revenue.toString());
    setPayoutPeriodStart('');
    setPayoutPeriodEnd(new Date().toISOString().split('T')[0]);
    setTxRef('');
    setProcessModalOpen(true);
  };

  const handleProcessSettlement = async () => {
    if (!token || !selectedUserForPayout) return;
    
    if (!payoutAmount || !payoutPeriodStart || !payoutPeriodEnd || !txRef) {
      alert('Fill all fields (amount, start date, end date, reference)');
      return;
    }

    setProcessingPayout(true);
    try {
      await apiJson('/owner/settlements', {
        method: 'POST',
        body: JSON.stringify({
          user_id: selectedUserForPayout.user_id,
          amount: parseFloat(payoutAmount),
          period_start: new Date(payoutPeriodStart).toISOString(),
          period_end: new Date(payoutPeriodEnd).toISOString(),
          transaction_reference: txRef
        })
      }, token);
      
      setProcessModalOpen(false);
      fetchData();
    } catch (err: any) {
      alert(err?.message ?? 'Failed to process settlement');
    } finally {
      setProcessingPayout(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="app-root" style={{ padding: 24, textAlign: 'center', color: '#ef4444', fontWeight: 'bold' }}>
        Access Denied. Admins Only.
      </div>
    );
  }

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">SETTLEMENTS & PAYOUTS</div>
        <div className="top-bar-right">
          <button type="button" className="chip" onClick={handleBack}>
            <ArrowLeft size={14} style={{ marginRight: 4 }} /> Back
          </button>
        </div>
      </header>
      
      <main className="main-scroll" style={{ paddingBottom: 60 }}>
        <section className="activity-section">
          {error && (
            <div style={{ color: '#ef4444', background: 'rgba(239,68,68,0.1)', padding: 12, borderRadius: 8, marginBottom: 16 }}>
              {error}
            </div>
          )}

          {loading ? (
            <div style={{ color: 'var(--text-muted)' }}>Loading records...</div>
          ) : (
            <>
              {/* Bank Details Approvals */}
              <div style={{ marginBottom: 32 }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 12, color: 'var(--text)' }}>
                  Pending Bank Approvals ({bankDetailsList.length})
                </h2>
                
                {bankDetailsList.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No pending bank details.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {bankDetailsList.map(bank => (
                      <div key={bank.id} style={{ background: 'var(--bg-muted)', border: '1px solid var(--border)', borderRadius: 12, padding: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700 }}>{bank.user_email}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Phone: {bank.user_phone || 'N/A'}</div>
                          </div>
                          <span className="badge" style={{ background: '#f59e0b', color: '#fff' }}>Pending</span>
                        </div>
                        
                        <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
                          <div><strong>Name:</strong> {bank.account_name}</div>
                          <div><strong>A/C:</strong> {bank.account_number}</div>
                          <div><strong>IFSC:</strong> {bank.ifsc_code}</div>
                        </div>

                        <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
                          {bank.pan_or_aadhar_front && (
                            <a href={bank.pan_or_aadhar_front} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <FileText size={14}/> View Front ID
                            </a>
                          )}
                          {bank.pan_or_aadhar_back && (
                            <a href={bank.pan_or_aadhar_back} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <FileText size={14}/> View Back ID
                            </a>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          <button 
                            className="btn btn-primary" 
                            style={{ flex: 1, padding: 8, background: '#10b981', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }}
                            onClick={() => handleBankApproval(bank.id, 'APPROVED')}
                          >
                            <CheckCircle size={16} /> Approve
                          </button>
                          <button 
                            className="btn btn-outline" 
                            style={{ flex: 1, padding: 8, color: '#ef4444', borderColor: '#ef4444', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }}
                            onClick={() => handleBankApproval(bank.id, 'REJECTED')}
                          >
                            <XCircle size={16} /> Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending Payouts */}
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 12, color: 'var(--text)' }}>
                  Due Payouts ({settlementsList.length})
                </h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
                  Kiosk owners with approved bank details and positive unsettled revenue.
                </p>

                {settlementsList.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No pending payouts.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {settlementsList.map(user => (
                      <div key={user.user_id} style={{ background: 'var(--bg-muted)', border: '1px solid var(--border)', borderRadius: 12, padding: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700 }}>{user.user_email}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Due: <span style={{ color: 'var(--accent)', fontWeight: 800 }}>₹{parseFloat(user.unsettled_revenue.toString()).toFixed(2)}</span></div>
                          </div>
                          <button 
                            className="btn btn-primary"
                            style={{ padding: '6px 12px', fontSize: 12, borderRadius: 2 }}
                            onClick={() => openProcessModal(user)}
                          >
                            Settle Now
                          </button>
                        </div>

                        <div style={{ background: 'var(--bg)', padding: 10, borderRadius: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                          <strong>{user.bank_details.account_name}</strong> &bull; {user.bank_details.account_number} &bull; {user.bank_details.ifsc_code}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>

      {processModalOpen && selectedUserForPayout && (
        <div className="modal-backdrop" onClick={() => setProcessModalOpen(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ fontWeight: 800 }}>Process Settlement</div>
              <button className="chip" onClick={() => setProcessModalOpen(false)}>Close</button>
            </div>
            
            <div className="modal-body">
              <div style={{ fontSize: 13, marginBottom: 16, color: 'var(--text-muted)' }}>
                Processing payment for <strong>{selectedUserForPayout.user_email}</strong>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (₹)</label>
                  <input type="number" className="auth-input" value={payoutAmount} onChange={e => setPayoutAmount(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                </div>
                
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>Period Start</label>
                    <input type="date" className="auth-input" value={payoutPeriodStart} onChange={e => setPayoutPeriodStart(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>Period End</label>
                    <input type="date" className="auth-input" value={payoutPeriodEnd} onChange={e => setPayoutPeriodEnd(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Transaction Reference / Receipt URL</label>
                  <input type="text" className="auth-input" placeholder="e.g. UTR number or image link" value={txRef} onChange={e => setTxRef(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                </div>
              </div>

              <button 
                className="btn-select-files" 
                style={{ width: '100%', marginTop: 24, padding: 12, background: 'var(--accent)', color: '#fff', opacity: processingPayout ? 0.7 : 1 }}
                onClick={handleProcessSettlement}
                disabled={processingPayout}
              >
                {processingPayout ? 'Processing...' : 'Mark as Settled'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SettlementsAdminPage;
