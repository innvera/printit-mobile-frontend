import React from 'react';
import { useRouter } from 'next/router';
import { ArrowLeft, ScrollText } from 'lucide-react';
import { TERMS_OF_SERVICE } from '../../lib/policies';

const TermsPage: React.FC = () => {
  const router = useRouter();
  const handleBack = () => {
    if (window.history.length > 1) router.back();
    else router.push('/profile').catch(() => { });
  };

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo" style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Terms of Service</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="activity-section">

          {/* Hero header */}
          <div style={{
            background: 'linear-gradient(135deg, var(--accent) 0%, #c0390f 100%)',
            borderRadius: 'var(--radius-md)', padding: '20px', marginBottom: 16,
            display: 'flex', alignItems: 'center', gap: 14, position: 'relative', overflow: 'hidden',
          }}>
            <div style={{ position: 'absolute', top: -20, right: -20, width: 90, height: 90, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.12)', pointerEvents: 'none' }} />
            <span style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.30)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <ScrollText size={22} strokeWidth={2} style={{ color: '#fff' }} />
            </span>
            <div>
              <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.75)', margin: 0 }}>Legal</p>
              <div style={{ fontSize: 16, fontWeight: 900, color: '#fff', letterSpacing: '-0.01em' }}>Terms of Service</div>
              <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.70)', margin: '2px 0 0', fontWeight: 600 }}>PrintIT · Kiosk Platform</p>
            </div>
          </div>

          {/* Content card */}
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)', padding: '20px' }}>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.75, color: 'var(--text-muted)', fontWeight: 450 }}>
              {TERMS_OF_SERVICE}
            </div>
          </div>

          <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', marginTop: 16, letterSpacing: '0.04em' }}>
            PrintIT · All rights reserved
          </p>
        </section>
      </main>
    </div>
  );
};

export default TermsPage;
