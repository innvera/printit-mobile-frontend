import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '../../lib/AuthContext';
import { BASE_URL } from '../../lib/config';
import { ArrowLeft, CheckCircle, FileText, Upload, Plus, Trash2, ChevronRight, ChevronDown } from 'lucide-react';
import type { JobAnalyze } from '../../lib/types';

const pageRangeRegex = /^[0-9,\-\s]+$/;

type FileConfig = {
  id: string;
  file: File;
  name: string;
  size: number;
  analysis: JobAnalyze | null;
  copies: string;
  color: boolean;
  duplex: boolean;
  pageRange: string;
  previewUrl: string | null;
  loading: boolean;
  error?: string;
  isOpen: boolean; // For accordion UI
  jobCreatedId?: number; // once uploaded
};

const computeEffectivePages = (totalPages: number | null | undefined, pageRange: string): number | null => {
  if (!totalPages || totalPages <= 0) return null;
  const trimmed = (pageRange || '').trim();
  if (!trimmed) return totalPages;
  const pages = new Set<number>();
  try {
    for (const rawPart of trimmed.split(',')) {
      const part = rawPart.trim();
      if (!part) continue;
      if (part.includes('-')) {
        const [startStr, endStr] = part.split('-', 2);
        let start = parseInt(startStr, 10);
        let end = parseInt(endStr, 10);
        if (Number.isNaN(start) || Number.isNaN(end)) return totalPages;
        if (start > end) { const tmp = start; start = end; end = tmp; }
        for (let p = start; p <= end; p += 1) {
          if (p >= 1 && p <= totalPages) pages.add(p);
        }
      } else {
        const p = parseInt(part, 10);
        if (Number.isNaN(p)) return totalPages;
        if (p >= 1 && p <= totalPages) pages.add(p);
      }
    }
  } catch { return totalPages; }
  return pages.size > 0 ? pages.size : totalPages;
};

const computePriceRupees = (pageCount: number | null | undefined, copiesStr: string, color: boolean, duplex: boolean, pageRange: string): number => {
  let copies = parseInt(copiesStr || '1', 10);
  if (Number.isNaN(copies) || copies < 1) copies = 1;
  const totalPages = pageCount && pageCount > 0 ? pageCount : 1;
  const effectivePagesRaw = computeEffectivePages(totalPages, pageRange);
  let effectivePages = effectivePagesRaw && effectivePagesRaw > 0 ? effectivePagesRaw : totalPages;
  if (effectivePages < 1) effectivePages = 1;
  if (color) return effectivePages * 10 * copies;
  if (duplex) {
    if (effectivePages === 1) return 2 * copies;
    return ((effectivePages - 1) * 1.5 + 2) * copies;
  }
  return effectivePages * 2 * copies;
};

const fetchWithTimeout = async (input: RequestInfo, init: RequestInit, timeoutMs = 60000): Promise<Response> => {
  const AC: typeof AbortController | undefined = typeof AbortController !== 'undefined' ? AbortController : undefined;
  if (!AC) return fetch(input, init);
  const controller = new AC();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(input, { ...init, signal: controller.signal }); }
  finally { clearTimeout(id); }
};

const isPdfFile = (file: File | null | undefined): boolean => {
  if (!file) return false;
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return type === 'application/pdf' || name.endsWith('.pdf');
};

const NewJobPage: React.FC = () => {
  const router = useRouter();
  const { token, logout } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [filesData, setFilesData] = useState<FileConfig[]>([]);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [jobCreatedOpen, setJobCreatedOpen] = useState(false);
  const [createdJobIds, setCreatedJobIds] = useState<number[]>([]);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) { router.back(); }
    else { router.push('/').catch(() => { }); }
  };

  const currentTotalJobs = filesData.length;

  const handleFilesChosen = (fileList: FileList | null) => {
    setGlobalError(null);
    if (!fileList) return;

    const newFiles: FileConfig[] = [];
    const maxFiles = 5;

    for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (isPdfFile(file)) {
            newFiles.push({
                id: Math.random().toString(36).substring(2, 9),
                file,
                name: file.name,
                size: file.size,
                analysis: null,
                copies: '1',
                color: false,
                duplex: false,
                pageRange: '',
                previewUrl: null, // intentionally deferring previews in multijob array 
                loading: false,
                isOpen: true,
            });
        }
    }

    if (newFiles.length === 0) {
        setGlobalError("Only PDF files are allowed.");
        return;
    }

    setFilesData(prev => {
        const combined = [...prev, ...newFiles];
        if (combined.length > maxFiles) {
             setGlobalError(`You can only upload up to ${maxFiles} files at a time. Extra files were dropped.`);
             return combined.slice(0, maxFiles);
        }
        return combined;
    });
  };

  const handleFileChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    handleFilesChosen(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    handleFilesChosen(e.dataTransfer.files);
  };

  const handleRemoveFile = (id: string) => {
     setFilesData(prev => prev.filter(f => f.id !== id));
  };

  const updateFileProp = <K extends keyof FileConfig>(id: string, prop: K, value: FileConfig[K]) => {
     setFilesData(prev => prev.map(f => (f.id === id ? { ...f, [prop]: value } : f)));
  };

  const toggleAccordion = (id: string) => {
     setFilesData(prev => prev.map(f => (f.id === id ? { ...f, isOpen: !f.isOpen } : f)));
  };

  const validateOptionsItem = (item: FileConfig): boolean => {
    const intCopies = parseInt(item.copies || '1', 10) || 1;
    if (intCopies < 1 || intCopies > 50) return false;
    const trimmed = item.pageRange.trim();
    if (trimmed && !pageRangeRegex.test(trimmed)) return false;
    return true;
  };

  const handleAnalyzeFile = async (id: string) => {
    if (!token) return;
    const item = filesData.find(f => f.id === id);
    if (!item) return;

    if (!validateOptionsItem(item)) {
       updateFileProp(id, 'error', 'Invalid copies (1-50) or page range format (e.g. 1-3,5)');
       return;
    }

    updateFileProp(id, 'error', undefined);
    updateFileProp(id, 'loading', true);

    try {
      const formData = new FormData();
      formData.append('file', item.file);
      formData.append('options', JSON.stringify({ 
        copies: parseInt(item.copies || '1', 10) || 1, 
        color: item.color, 
        page_range: item.pageRange.trim() || null, 
        duplex: item.duplex 
      }));

      const res = await fetchWithTimeout(`${BASE_URL}/jobs/analyze`, { method: 'POST', body: formData }, 45000);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json() as JobAnalyze;
      updateFileProp(id, 'analysis', data);
    } catch (err: any) {
      updateFileProp(id, 'error', err?.message || 'Failed to analyze document.');
      if (err?.message?.includes('validate credentials')) {
         await logout();
         setGlobalError('Session expired.');
      }
    } finally {
      updateFileProp(id, 'loading', false);
    }
  };

  const handleAnalyzeAll = async () => {
     for (const item of filesData) {
        if (!item.analysis && !item.loading) {
            await handleAnalyzeFile(item.id);
        }
     }
  };

  const handleCreateAllJobs = async () => {
      if (!token) return;
      
      // Validation check
      const unanalyzed = filesData.filter(f => !f.analysis);
      if (unanalyzed.length > 0) {
          setGlobalError(`Please analyze all ${unanalyzed.length} remaining files before proceeding.`);
          return;
      }

      setGlobalLoading(true);
      setGlobalError(null);
      
      const newJobIds: number[] = [];

      for (const item of filesData) {
          if (!validateOptionsItem(item)) {
              setGlobalError(`Invalid configuration for ${item.name}.`);
              setGlobalLoading(false);
              return;
          }
      }

      try {
          for (const item of filesData) {
            const formData = new FormData();
            formData.append('file', item.file);
            formData.append('options', JSON.stringify({
                copies: parseInt(item.copies || '1', 10) || 1,
                color: item.color,
                page_range: item.pageRange.trim() || null,
                duplex: item.duplex,
            }));

            const res = await fetchWithTimeout(`${BASE_URL}/jobs/`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData,
            }, 60000);

            if (!res.ok) throw new Error(`Upload failed for ${item.name}.`);
            // Assuming creation pushes back a JobRead with an id. 
            // Workaround since original backend didn't consistently expose it safely on mass scripts:
            // The original logic just showed a generic "Print job queued" popup.
            // Wait, we need the job ids! 
            // In original Create Jobs, it redirected to / using jobCreatedOpen. But we need to pay for them together natively!
            const dbJob = await res.json();
            if (dbJob && dbJob.id) {
               newJobIds.push(dbJob.id);
            }
          }

          if (newJobIds.length > 0) {
              setCreatedJobIds(newJobIds);
              setJobCreatedOpen(true);
          } else {
              setGlobalError("Jobs successfully created, but couldn't retrieve IDs for batch payment. Check dashboard.");
          }

      } catch (err: any) {
          setGlobalError(err?.message || "Failed to create jobs.");
      } finally {
          setGlobalLoading(false);
      }
  };

  const handleProceedToPayment = () => {
      setJobCreatedOpen(false);
      if (createdJobIds.length > 0) {
          router.push(`/printers?jobIds=${createdJobIds.join(',')}`).catch(() => {});
      } else {
          router.push('/').catch(() => {});
      }
  };

  const totalCost = filesData.reduce((acc, f) => {
      if (f.analysis) {
         return acc + computePriceRupees(f.analysis.page_count, f.copies, f.color, f.duplex, f.pageRange);
      }
      return acc;
  }, 0);

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">NEW JOBS</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="hero-section">
          <span className="hero-kicker">Multi-Document Upload</span>
          <h1 className="hero-title">Batch print<br /><span className="hero-title-accent">multiple PDFs.</span></h1>
          <p className="hero-subtitle">Upload up to 5 PDFs at once, set individual options, and pay for them together.</p>
        </section>

        <section className="activity-section">
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)' }}>
            
            <div style={{ marginBottom: 12 }}>
              <input ref={fileInputRef} type="file" multiple accept="application/pdf" onChange={handleFileChange} style={{ display: 'none' }} />
              <div
                className={`drop-zone${isDragOver ? ' drag-over' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop} onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }} onDragLeave={() => setIsDragOver(false)}
                role="button" tabIndex={0}
              >
                <div className="drop-zone-icon"><Upload size={22} strokeWidth={2} /></div>
                <p className="drop-zone-title">Drop PDFs or click to browse</p>
                <p className="drop-zone-sub">Upload up to 5 PDF files · Max 64 MB each</p>
              </div>
            </div>

            {globalError && <p style={{ marginTop: 4, fontSize: 13, color: '#ef4444', fontWeight: 600 }}>{globalError}</p>}

            {filesData.length > 0 && (
               <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {filesData.map((f, idx) => {
                      const estimatedPriceCard = f.analysis ? computePriceRupees(f.analysis.page_count, f.copies, f.color, f.duplex, f.pageRange) : 0;
                      return (
                      <div key={f.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)' }}>
                          {/* Accordion header */}
                          <div 
                              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', cursor: 'pointer', background: 'var(--bg-muted)', borderTopLeftRadius: 'var(--radius-md)', borderTopRightRadius: 'var(--radius-md)' }}
                              onClick={() => toggleAccordion(f.id)}
                          >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, maxWidth: '80%' }}>
                                  <FileText size={18} color="var(--accent)" />
                                  <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                                      <span style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{f.name}</span>
                                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                          {(f.size / (1024*1024)).toFixed(2)} MB 
                                          {f.analysis ? ` • ₹${estimatedPriceCard.toFixed(2)}` : ' • Unanalyzed'}
                                      </span>
                                  </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                  <button type="button" aria-label="Remove" onClick={(e) => { e.stopPropagation(); handleRemoveFile(f.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                                      <Trash2 size={16} color="#ef4444" />
                                  </button>
                                  {f.isOpen ? <ChevronDown size={18} color="var(--text-muted)" /> : <ChevronRight size={18} color="var(--text-muted)" />}
                              </div>
                          </div>
                          
                          {/* Accordion body */}
                          {f.isOpen && (
                              <div style={{ padding: 12, borderTop: '1px solid var(--border)' }}>
                                  {f.error && <p style={{ color: '#ef4444', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>{f.error}</p>}
                                  
                                  <button type="button" className="btn-paper-shop" style={{ width: '100%', marginBottom: 12, opacity: f.loading ? 0.7 : 1 }} onClick={() => handleAnalyzeFile(f.id)} disabled={f.loading}>
                                      {f.loading ? 'Analyzing…' : (f.analysis ? 'Re-analyze PDF' : 'Analyze PDF')}
                                  </button>

                                  {f.analysis && (
                                    <div style={{ fontSize: 12 }}>
                                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, marginBottom: 12 }}>
                                        <div>
                                          <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Copies</label>
                                          <input type="number" min={1} max={50} value={f.copies} onChange={(e) => updateFileProp(f.id, 'copies', e.target.value)} className="auth-input" style={{ width: '100%' }} />
                                        </div>
                                        <div>
                                          <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Color</label>
                                          <button type="button" onClick={() => updateFileProp(f.id, 'color', !f.color)} className="chip" style={{ width: '100%', justifyContent: 'center', background: f.color ? 'var(--accent)' : undefined, color: f.color ? '#ffffff' : undefined, borderColor: f.color ? 'transparent' : undefined }}>{f.color ? 'Color ✓' : 'B/W'}</button>
                                        </div>
                                        <div>
                                          <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Page range</label>
                                          <input type="text" placeholder="All (e.g. 1-3,5)" value={f.pageRange} onChange={(e) => updateFileProp(f.id, 'pageRange', e.target.value)} className="auth-input" style={{ width: '100%' }} />
                                        </div>
                                        <div>
                                          <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Duplex</label>
                                          <button type="button" onClick={() => updateFileProp(f.id, 'duplex', !f.duplex)} className="chip" style={{ width: '100%', justifyContent: 'center', background: f.duplex ? 'var(--text)' : undefined, color: f.duplex ? 'var(--surface)' : undefined, borderColor: f.duplex ? 'transparent' : undefined }}>{f.duplex ? 'Double-sided ✓' : 'Single-sided'}</button>
                                        </div>
                                      </div>
                                      <p style={{ color: 'var(--text-muted)' }}>Pages: {f.analysis.page_count != null ? f.analysis.page_count : 'Unknown'}</p>
                                    </div>
                                  )}
                              </div>
                          )}
                      </div>
                  )})}
               </div>
            )}

            {filesData.length > 0 && (
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '2px dashed var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <span style={{ fontWeight: 800 }}>Total Estimations ({filesData.length} files)</span>
                        <span style={{ fontWeight: 900, color: 'var(--accent)', fontSize: 18 }}>₹{totalCost.toFixed(2)}</span>
                    </div>
                    
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button type="button" className="chip" style={{ flex: 1, padding: 12, justifyContent: 'center' }} onClick={handleAnalyzeAll}>
                            Analyze All
                        </button>
                        <button type="button" className="btn-select-files" style={{ flex: 2, background: 'var(--accent)', opacity: globalLoading ? 0.7 : 1 }} onClick={handleCreateAllJobs} disabled={globalLoading}>
                            {globalLoading ? 'Creating jobs…' : '✓ Upload & Confirm All'}
                        </button>
                    </div>
                </div>
            )}
          </div>
        </section>
      </main>

      {jobCreatedOpen && (
        <div className="modal-backdrop" onClick={() => { setJobCreatedOpen(false); }} role="button" tabIndex={-1}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ position: 'relative' }}>
            {/* Confetti */}
            <div className="confetti" aria-hidden="true">
              {Array.from({ length: 18 }).map((_, i) => {
                const left = `${(i / 18) * 100}%`;
                const delay = `${(i % 6) * 30}ms`;
                const colors = ['#22c55e', 'var(--accent)', '#f97316', '#a78bfa', '#facc15'];
                return <span key={i} style={{ left, background: colors[i % colors.length], animationDelay: delay }} />;
              })}
            </div>

            <div className="modal-body" style={{ paddingTop: 28 }}>
              {/* Premium success card */}
              <div className="job-success-card" style={{ padding: '28px 20px 20px', marginBottom: 14 }}>
                <div className="job-success-icon">✓</div>
                <p className="job-success-title">Batch Uploaded!</p>
                <p className="job-success-sub">
                  {createdJobIds.length} document{createdJobIds.length !== 1 ? 's' : ''} queued and ready to print.
                </p>
                <div className="job-success-stats">
                  <div className="job-success-stat">
                    <span className="job-success-stat-value">{createdJobIds.length}</span>
                    <span className="job-success-stat-label">Files</span>
                  </div>
                  <div className="job-success-stat">
                    <span className="job-success-stat-value" style={{ fontSize: 16 }}>₹{totalCost.toFixed(2)}</span>
                    <span className="job-success-stat-label">Est. Cost</span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button type="button" className="btn-select-files" style={{ width: '100%' }} onClick={handleProceedToPayment}>
                  Proceed to Checkout
                </button>
                <button type="button" className="chip" style={{ width: '100%', justifyContent: 'center', padding: '12px' }} onClick={() => { setJobCreatedOpen(false); router.push('/').catch(() => {}); }}>
                  Go to Dashboard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default NewJobPage;
