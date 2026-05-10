import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  Bell,
  Camera,
  Cloud,
  Eye,
  FileText,
  Home,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { apiJson } from '../lib/api';
import { BASE_URL } from '../lib/config';
import type { Job, DisplayState, PaymentStatusResponse } from '../lib/types';

type WalletMeResponse = {
  balance: number;
};

type PaperProduct = {
  id: number;
  code: string;
  name: string;
  description: string;
  price_rupees: number;
};

const JobCountdown: React.FC<{ createdAt: string; jobId: number; onExpire: (id: number) => void }> = ({ createdAt, jobId, onExpire }) => {
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const EXPIRY_MS = 24 * 60 * 60 * 1000;

  useEffect(() => {
    const calculate = () => {
      const created = new Date(createdAt).getTime();
      const diff = created + EXPIRY_MS - Date.now();
      if (diff <= 0) {
        setTimeLeft(0);
        onExpire(jobId);
        return false;
      }
      setTimeLeft(diff);
      return true;
    };

    calculate();
    const timer = setInterval(() => {
      if (!calculate()) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [createdAt, jobId, onExpire]);

  if (timeLeft <= 0) return null;

  const hours = Math.floor(timeLeft / (1000 * 60 * 60));
  const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000);
  const percentage = (timeLeft / EXPIRY_MS) * 100;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 10, fontWeight: 700 }}>
      <div style={{ position: 'relative', width: 14, height: 14 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="12" cy="12" r="10" fill="none" stroke="var(--border)" strokeWidth="3" />
          <circle
            cx="12"
            cy="12"
            r="10"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3"
            strokeDasharray="62.83"
            strokeDashoffset={62.83 * (1 - percentage / 100)}
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span>{hours}h {minutes}m {seconds}s left</span>
    </div>
  );
};

const HomePage: React.FC = () => {
  const router = useRouter();
  const { token, fullName, email, isAdmin } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalBody, setModalBody] = useState<string>('');
  const [modalPrimaryLabel, setModalPrimaryLabel] = useState<string>('OK');
  const modalPrimaryActionRef = useRef<(() => void) | null>(null);
  const [modalSecondaryLabel, setModalSecondaryLabel] = useState<string | null>(null);
  const modalSecondaryActionRef = useRef<(() => void) | null>(null);
  const [modalShowConfetti, setModalShowConfetti] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [previewRenderError, setPreviewRenderError] = useState<string | null>(null);
  const [previewPageCount, setPreviewPageCount] = useState<number | null>(null);
  const [previewCurrentPage, setPreviewCurrentPage] = useState<number>(1);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewPagesRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'history'>('active');
  const [selectedPreparedJobIds, setSelectedPreparedJobIds] = useState<number[]>([]);
  const [hiddenJobIds, setHiddenJobIds] = useState<number[]>([]);
  const [paperProducts, setPaperProducts] = useState<PaperProduct[]>([]);
  const [paperQuantities, setPaperQuantities] = useState<Record<string, string>>({});
  const [paperShopOpen, setPaperShopOpen] = useState(false);
  const paperShopRef = useRef<HTMLDivElement | null>(null);
  const [activeQuickAction, setActiveQuickAction] = useState<'new' | 'paper'>('new');
  const [comingSoon, setComingSoon] = useState<string | null>(null);

  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletDisplayBalance, setWalletDisplayBalance] = useState<number>(0);
  const [walletBalanceKey, setWalletBalanceKey] = useState(0);
  const walletPrevRef = useRef<number>(0);
  const [walletPromoDismissed, setWalletPromoDismissed] = useState(true);
  const [notificationCount, setNotificationCount] = useState(0);

  // Count-up: always animate from previous displayed value → new value
  useEffect(() => {
    if (walletBalance == null) return;
    const startVal = walletPrevRef.current;
    const endVal = walletBalance;
    walletPrevRef.current = endVal;
    if (startVal === endVal) { setWalletDisplayBalance(endVal); return; }
    const duration = 600;
    const startTime = performance.now();
    const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
    let raf: number;
    const tick = (now: number) => {
      const elapsed = Math.min(now - startTime, duration);
      setWalletDisplayBalance(startVal + (endVal - startVal) * easeOut(elapsed / duration));
      if (elapsed < duration) raf = requestAnimationFrame(tick);
      else setWalletDisplayBalance(endVal);
    };
    setWalletBalanceKey((k) => k + 1);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [walletBalance]);

  const fetchJobs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<Job[]>('/jobs/summary', { method: 'GET' }, token);
      const order: DisplayState[] = [
        'QUEUED',
        'PRINTING',
        'READY_TO_PRINT',
        'PREPARED_UNPAID',
        'NEW',
        'PRINTED',
        'FAILED',
      ];
      data.sort((a, b) => {
        const idxA = order.indexOf(a.display_state as DisplayState);
        const idxB = order.indexOf(b.display_state as DisplayState);
        if (idxA !== idxB) return idxA - idxB;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      setJobs(data);
      setSelectedPreparedJobIds([]);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load jobs');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchJobs();
  }, [fetchJobs]);

  const fetchWallet = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiJson<WalletMeResponse>('/wallet/me', { method: 'GET' }, token);
      if (typeof data?.balance === 'number') setWalletBalance(data.balance);
      else setWalletBalance(0);
    } catch {
      // Wallet should not block the Home screen.
    }
  }, [token]);

  useEffect(() => {
    void fetchWallet();
  }, [fetchWallet]);

  const fetchPaperProducts = useCallback(async () => {
    try {
      const data = await apiJson<PaperProduct[]>('/jobs/paper-shop', { method: 'GET' });
      setPaperProducts(data);
    } catch {
      // Best-effort load for the paper shop
    }
  }, []);

  useEffect(() => {
    void fetchPaperProducts();
  }, [fetchPaperProducts]);

  const fetchNotificationCount = useCallback(async () => {
    if (!token || !isAdmin) return;
    try {
      const data = await apiJson<{ unread_count: number }>(
        '/notifications/unread-count',
        { method: 'GET' },
        token
      );
      setNotificationCount(data.unread_count);
    } catch {
      // Silently fail
    }
  }, [token, isAdmin]);

  useEffect(() => {
    void fetchNotificationCount();
    const interval = setInterval(() => {
      void fetchNotificationCount();
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchNotificationCount]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const dismissed = window.localStorage.getItem('printit_wallet_promo_dismissed') === '1';
      setWalletPromoDismissed(dismissed);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem('printit_hidden_job_ids') || '[]';
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((v) => typeof v === 'number' && Number.isFinite(v));
        setHiddenJobIds(cleaned);
      }
    } catch {
      setHiddenJobIds([]);
    }
  }, []);

  const openModal = (next: {
    title: string;
    body: string;
    primaryLabel?: string;
    primaryAction?: (() => void) | null;
    secondaryLabel?: string | null;
    secondaryAction?: (() => void) | null;
    confetti?: boolean;
  }) => {
    setModalTitle(next.title);
    setModalBody(next.body);
    setModalPrimaryLabel(next.primaryLabel ?? 'OK');
    modalPrimaryActionRef.current = next.primaryAction ?? (() => setModalOpen(false));
    setModalSecondaryLabel(next.secondaryLabel ?? null);
    modalSecondaryActionRef.current = next.secondaryAction ?? null;
    setModalShowConfetti(!!next.confetti);
    setModalOpen(true);
  };

  const activeJobs = useMemo(
    () =>
      jobs
        .filter((j) => !hiddenJobIds.includes(j.id))
        .filter((j) =>
          ['QUEUED', 'PRINTING', 'READY_TO_PRINT', 'PREPARED_UNPAID'].includes(
            j.display_state as DisplayState,
          ),
        ),
    [jobs, hiddenJobIds],
  );

  const historyJobs = useMemo(
    () =>
      jobs
        .filter((j) => ['PRINTED', 'FAILED'].includes(j.display_state as DisplayState))
        .concat(jobs.filter((j) => hiddenJobIds.includes(j.id))),
    [jobs, hiddenJobIds],
  );

  const preparedJobs = useMemo(
    () =>
      jobs.filter((j) =>
        ['NEW', 'PREPARED_UNPAID', 'READY_TO_PRINT', 'FAILED'].includes(
          j.display_state as DisplayState,
        ),
      ),
    [jobs],
  );

  const liveJob = useMemo(() => {
    if (activeJobs.length === 0) return null;
    return activeJobs[0];
  }, [activeJobs]);

  const filteredJobs = useMemo(() => {
    if (activeTab === 'active') return activeJobs;
    if (activeTab === 'history') return historyJobs;
    return jobs;
  }, [activeTab, activeJobs, historyJobs, jobs]);

  const handleSelectJob = (job: Job) => {
    const interactiveStates: DisplayState[] = ['NEW', 'PREPARED_UNPAID', 'READY_TO_PRINT'];
    if (!interactiveStates.includes(job.display_state as DisplayState)) return;
    router.push(`/printers?jobId=${job.id}`).catch(() => { });
  };

  const handleCheckPayment = async (job: Job) => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiJson<PaymentStatusResponse>(
        `/payments/job/${job.id}/refresh`,
        { method: 'POST' },
        token,
      );
      if (result.payment_status === 'PAID') {
        if (result.printer_job_created) {
          openModal({
            title: 'Payment successful',
            body: 'Your payment was successful and the job has been queued for printing.',
            primaryLabel: 'OK',
            confetti: true,
          });
        } else {
          openModal({
            title: 'Payment received',
            body: 'Your payment was successful. If it does not appear in the queue, please try choosing a printer again.',
            primaryLabel: 'OK',
            confetti: true,
          });
        }
      } else if (result.payment_status === 'FAILED') {
        openModal({
          title: 'Payment failed',
          body: 'Razorpay reported that the payment attempt failed. If money was debited, please contact support.',
          primaryLabel: 'OK',
        });
      } else {
        openModal({
          title: 'Payment pending',
          body: 'We could not confirm a successful payment yet. If money was debited, please wait a bit and try again or contact support.',
          primaryLabel: 'OK',
        });
      }
      void fetchJobs();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to check payment status');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteJob = async (job: Job) => {
    if (!token) return;
    openModal({
      title: 'Delete job?',
      body: 'Are you sure you want to delete this prepared job? This cannot be undone.',
      primaryLabel: 'Delete',
      secondaryLabel: 'Cancel',
      secondaryAction: () => {
        setModalOpen(false);
      },
      primaryAction: () => {
        setModalOpen(false);
        void (async () => {
          try {
            await apiJson<void>(`/jobs/${job.id}`, { method: 'DELETE' }, token);
            void fetchJobs();
          } catch (err: any) {
            setError(err?.message ?? 'Failed to delete job');
          }
        })();
      },
    });
  };

  const handlePreviewJob = (job: Job) => {
    if (!token) return;
    (async () => {
      try {
        const resp = await fetch(`${BASE_URL}/jobs/${job.id}/file`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!resp.ok) {
          const text = await resp.text();
          throw new Error(text || `Preview failed with status ${resp.status}`);
        }
        const blob = await resp.blob();
        const blobUrl = URL.createObjectURL(blob);
        setPreviewTitle(job.original_filename || `Job #${job.id}`);
        setPreviewUrl(blobUrl);
        setPreviewRenderError(null);
        setPreviewPageCount(null);
        setPreviewCurrentPage(1);
        setPreviewOpen(true);
      } catch (err: any) {
        openModal({
          title: 'Preview failed',
          body: err?.message ?? 'Unable to open preview. Please try again.',
          primaryLabel: 'OK',
        });
      }
    })();
  };

  useEffect(() => {
    return () => {
      if (previewUrl) {
        try {
          URL.revokeObjectURL(previewUrl);
        } catch {
          // ignore
        }
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    const render = async () => {
      if (!previewOpen || !previewUrl) return;
      const host = previewPagesRef.current;
      if (!host) return;
      host.innerHTML = '';

      try {
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';

        const loadingTask = pdfjsLib.getDocument(previewUrl);
        const pdf = await loadingTask.promise;
        setPreviewPageCount(pdf.numPages);
        setPreviewCurrentPage(1);

        const containerWidth =
          previewContainerRef.current?.clientWidth ?? host.clientWidth ?? 320;

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
          const page = await pdf.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = containerWidth / baseViewport.width;
          const viewport = page.getViewport({ scale });

          const pageWrap = document.createElement('div');
          pageWrap.setAttribute('data-page-number', String(pageNum));
          pageWrap.style.width = '100%';
          pageWrap.style.marginBottom = pageNum === pdf.numPages ? '0px' : '12px';
          pageWrap.style.background = '#ffffff';
          pageWrap.style.borderRadius = '12px';
          pageWrap.style.overflow = 'hidden';
          pageWrap.style.border = '1px solid rgba(148, 163, 184, 0.28)';

          const canvas = document.createElement('canvas');
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);

          pageWrap.appendChild(canvas);
          host.appendChild(pageWrap);

          const context = canvas.getContext('2d');
          if (!context) {
            throw new Error('Canvas not supported');
          }

          await page.render({ canvasContext: context, viewport }).promise;

          // eslint-disable-next-line no-await-in-loop
          await new Promise((r) => setTimeout(r, 0));
        }

        setPreviewRenderError(null);
      } catch {
        setPreviewRenderError('Preview not supported on this device.');
      }
    };

    void render();
  }, [previewOpen, previewUrl]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    if (!previewOpen) return;

    const handleScroll = () => {
      const pagesHost = previewPagesRef.current;
      if (!pagesHost) return;
      const pageEls = Array.from(pagesHost.children) as HTMLElement[];
      if (pageEls.length === 0) return;

      const containerTop = el.getBoundingClientRect().top;
      let bestPage = 1;
      let bestDist = Number.POSITIVE_INFINITY;

      for (const pageEl of pageEls) {
        const rect = pageEl.getBoundingClientRect();
        const dist = Math.abs(rect.top - containerTop);
        if (dist < bestDist) {
          bestDist = dist;
          const n = parseInt(pageEl.getAttribute('data-page-number') || '1', 10);
          bestPage = Number.isFinite(n) ? n : 1;
        }
      }

      setPreviewCurrentPage(bestPage);
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => {
      el.removeEventListener('scroll', handleScroll);
    };
  }, [previewOpen, previewUrl, previewPageCount]);

  const toggleSelectPreparedJob = (jobId: number) => {
    setSelectedPreparedJobIds((prev) => {
      if (prev.includes(jobId)) {
        return prev.filter((id) => id !== jobId);
      }

      if (prev.length >= 3) {
        openModal({
          title: 'Limit reached',
          body: 'You can pay for up to 3 prepared jobs at a time.',
          primaryLabel: 'OK',
        });
        return prev;
      }

      return [...prev, jobId];
    });
  };

  const handleMultiPaySelected = () => {
    if (selectedPreparedJobIds.length === 0) {
      openModal({
        title: 'Select jobs',
        body: 'Please select at least one prepared job to pay for.',
        primaryLabel: 'OK',
      });
      return;
    }
    router.push(`/printers?jobIds=${selectedPreparedJobIds.join(',')}`).catch(() => { });
  };

  const handleMoveLiveToHistory = (job: Job) => {
    openModal({
      title: 'Move to history?',
      body: 'If a job is stuck on “Printing”, you can move it to History on this device. This will not cancel printing on the kiosk, it only hides it from Live status here.',
      primaryLabel: 'Move',
      secondaryLabel: 'Cancel',
      secondaryAction: () => setModalOpen(false),
      primaryAction: () => {
        setModalOpen(false);
        setHiddenJobIds((prev) => {
          const next = prev.includes(job.id) ? prev : [...prev, job.id];
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem('printit_hidden_job_ids', JSON.stringify(next));
            } catch { }
          }
          return next;
        });
      },
    });
  };

  const handleNewJob = () => {
    router.push('/jobs/new').catch(() => { });
  };

  type PrimaryCta =
    | {
      label: string;
      kind: 'primary' | 'secondary';
      action: () => void;
    }
    | null;

  const primaryCta: PrimaryCta = React.useMemo(() => {
    if (liveJob) {
      if (liveJob.payment_status === 'CREATED') {
        return {
          label: 'Check payment',
          action: () => void handleCheckPayment(liveJob),
          kind: 'secondary',
        };
      }

      if (
        ['NEW', 'PREPARED_UNPAID', 'READY_TO_PRINT'].includes(liveJob.display_state as DisplayState)
      ) {
        return {
          label: 'Pay & Print',
          action: () => handleSelectJob(liveJob),
          kind: 'primary',
        };
      }

      return null;
    }

    if (selectedPreparedJobIds.length > 0) {
      return {
        label: 'Pay for selected',
        action: handleMultiPaySelected,
        kind: 'primary',
      };
    }

    const nextPrepared = preparedJobs.find((j) =>
      ['NEW', 'PREPARED_UNPAID', 'READY_TO_PRINT'].includes(j.display_state as DisplayState),
    );
    if (nextPrepared) {
      return {
        label: 'Pay & Print',
        action: () => handleSelectJob(nextPrepared),
        kind: 'primary',
      };
    }

    return {
      label: 'New Print',
      action: handleNewJob,
      kind: 'primary',
    };
  }, [liveJob, preparedJobs, selectedPreparedJobIds, handleNewJob]);

  const handlePaperQuantityChange = (code: string, value: string) => {
    const cleaned = value.replace(/[^0-9]/g, '');
    setPaperQuantities((prev) => ({ ...prev, [code]: cleaned }));
  };

  const handleCreatePaperJob = async (code: string) => {
    if (!token) return;
    const raw = paperQuantities[code]?.trim();
    const copies = parseInt(raw || '0', 10);
    if (!raw || Number.isNaN(copies) || copies <= 0) {
      openModal({
        title: 'Enter quantity',
        body: 'Please enter how many sheets you want to buy.',
        primaryLabel: 'OK',
      });
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const created = await apiJson<Job>(
        '/jobs/paper',
        {
          method: 'POST',
          body: JSON.stringify({ product_code: code, copies }),
        },
        token,
      );

      setPaperQuantities((prev) => ({ ...prev, [code]: '' }));
      await fetchJobs();
      router.push(`/printers?jobId=${created.id}`).catch(() => { });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create paper job');
    } finally {
      setLoading(false);
    }
  };

  const openPaperShop = () => {
    setPaperShopOpen(true);
    setActiveQuickAction('paper');
    if (typeof window !== 'undefined') {
      // Wait for section to render, then scroll into view
      window.setTimeout(() => {
        if (paperShopRef.current) {
          paperShopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 0);
    }
  };

  const closePaperShop = () => {
    setPaperShopOpen(false);
  };

  const showComingSoon = (message: string) => {
    setComingSoon(message);
    window.setTimeout(() => {
      setComingSoon((current) => (current === message ? null : current));
    }, 2200);
  };

  const handleQuickNewPrintClick = () => {
    setActiveQuickAction('new');
    closePaperShop();
    handleNewJob();
  };

  const handleQuickPaperShopClick = () => {
    setActiveQuickAction('paper');
    openPaperShop();
  };

  const initial =
    (fullName && fullName.trim()[0]?.toUpperCase()) ||
    (email && email.trim()[0]?.toUpperCase()) ||
    'U';

  const formatStateLabel = (job: Job): string => {
    let stateLabel = job.display_state.replace(/_/g, ' ');
    if (job.display_state === 'PREPARED_UNPAID') stateLabel = 'Prepared (unpaid)';
    if (job.display_state === 'READY_TO_PRINT') stateLabel = 'Ready to print';
    if (job.display_state === 'QUEUED') {
      stateLabel = job.printer_name ? `In queue at ${job.printer_name}` : 'In queue';
    }
    if (job.display_state === 'FAILED') {
      if (job.status === 'EXPIRED') {
        stateLabel = 'Cancelled & refunded';
      } else if (
        job.payment_status === 'PAID' ||
        job.payment_status === 'REFUND_PENDING' ||
        job.payment_status === 'REFUNDED'
      ) {
        stateLabel = 'Print failed – printer error';
      } else {
        stateLabel = 'Print failed';
      }
    }
    return stateLabel;
  };

  const formatActionText = (job: Job): string => {
    let actionText = 'Tap to choose printer & pay';
    if (job.display_state === 'READY_TO_PRINT') actionText = 'Tap to print';
    if (job.display_state === 'QUEUED') {
      actionText = job.printer_name ? 'In queue at printer' : 'In queue';
    }
    if (job.display_state === 'PRINTING') actionText = 'Printing…';
    if (job.display_state === 'PRINTED') actionText = 'Printed';
    if (job.display_state === 'FAILED') {
      if (job.status === 'EXPIRED') {
        actionText = 'Cancelled & refunded';
      } else if (
        job.payment_status === 'PAID' ||
        job.payment_status === 'REFUND_PENDING' ||
        job.payment_status === 'REFUNDED'
      ) {
        actionText =
          'Print failed due to printer error – your payment will be refunded.';
      } else {
        actionText = 'Print failed – contact support';
      }
    }
    return actionText;
  };

  const getJobChip = (
    job: Job,
  ): { label: string; variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral' } => {
    const state = job.display_state as DisplayState;

    if (state === 'PRINTED') return { label: 'Printed', variant: 'success' };
    if (state === 'PRINTING') return { label: 'Printing', variant: 'info' };
    if (state === 'QUEUED') return { label: 'Queued', variant: 'info' };
    if (state === 'READY_TO_PRINT') return { label: 'Ready', variant: 'success' };
    if (state === 'PREPARED_UNPAID') return { label: 'Prepared', variant: 'warning' };
    if (state === 'FAILED') return { label: 'Failed', variant: 'danger' };

    if (job.payment_status === 'CREATED') return { label: 'Payment pending', variant: 'warning' };
    if (job.payment_status === 'PAID') return { label: 'Paid', variant: 'success' };
    if (job.payment_status === 'REFUND_PENDING') return { label: 'Refund pending', variant: 'warning' };
    if (job.payment_status === 'REFUNDED') return { label: 'Refunded', variant: 'neutral' };

    return { label: 'New', variant: 'neutral' };
  };

  const renderJobSkeletonRow = (key: string) => {
    return (
      <div key={key} className="job-row">
        <div className="job-main">
          <div className="job-skel-line job-skel-title" />
          <div className="job-skel-line job-skel-meta" />
        </div>
        <div className="job-side">
          <div className="job-skel-pill" />
          <div className="job-skel-line job-skel-price" />
        </div>
      </div>
    );
  };

  const renderJobRow = (job: Job) => {
    const created = (job as any)?.created_at || (job as any)?.uploaded_at || (job as any)?.createdAt;
    const dateStr = created ? new Date(created as string).toLocaleString() : '';
    const idAndDate = `Job #${job.id}${dateStr ? ` • ${dateStr}` : ''}`;
    const priceText =
      job.price_rupees != null ? `₹${job.price_rupees.toFixed(2)}` : undefined;
    const metaParts: string[] = [];
    metaParts.push(formatStateLabel(job));
    if (job.printer_name) {
      metaParts.push(
        job.printer_public_id
          ? `${job.printer_name} (${job.printer_public_id})`
          : job.printer_name,
      );
    }
    if (job.page_count != null) {
      metaParts.push(`${job.page_count} pages`);
    }
    const meta = metaParts.join(' · ');
    const interactiveStates: DisplayState[] = ['NEW', 'PREPARED_UNPAID', 'READY_TO_PRINT'];
    const isInteractive = interactiveStates.includes(job.display_state as DisplayState);
    const isPreparedSelectable = job.display_state === 'PREPARED_UNPAID';
    const isSelected =
      isPreparedSelectable && selectedPreparedJobIds.includes(job.id);

    const handleJobExpire = async (id: number) => {
      setJobs((prev) => prev.filter((j) => j.id !== id));
      // Auto-delete from backend
      if (token) {
        try {
          await apiJson<void>(`/jobs/${id}`, { method: 'DELETE' }, token);
        } catch (err) {
          console.error('Failed to auto-delete expired job:', id, err);
        }
      }
    };

    const chip = getJobChip(job);

    let optionMeta: {
      copies?: number;
      color?: boolean;
      duplex?: boolean;
      page_range?: string | null;
    } | null = null;

    if (job.options) {
      try {
        const parsed = JSON.parse(job.options);
        if (parsed && typeof parsed === 'object') {
          optionMeta = {
            copies: typeof parsed.copies === 'number' ? parsed.copies : undefined,
            color: typeof parsed.color === 'boolean' ? parsed.color : undefined,
            duplex: typeof parsed.duplex === 'boolean' ? parsed.duplex : undefined,
            page_range: typeof parsed.page_range === 'string' ? parsed.page_range : null,
          };
        }
      } catch {
        optionMeta = null;
      }
    }

    const optionPills: string[] = [];
    if (optionMeta?.copies != null && optionMeta.copies > 1) optionPills.push(`${optionMeta.copies} copies`);
    if (optionMeta?.color != null) optionPills.push(optionMeta.color ? 'Color' : 'B/W');
    if (optionMeta?.duplex != null) optionPills.push(optionMeta.duplex ? 'Duplex' : 'Single-sided');
    if (optionMeta?.page_range) optionPills.push(`Pages ${optionMeta.page_range}`);

    return (
      <React.Fragment key={job.id}>
        <div
          className="job-row stagger-item"
          role="button"
          tabIndex={isInteractive ? 0 : -1}
          aria-disabled={!isInteractive}
          onClick={() => isInteractive && handleSelectJob(job)}
          onKeyDown={(e) => {
            if (!isInteractive) return;
            if (e.key === 'Enter' || e.key === ' ') handleSelectJob(job);
          }}
          style={{ cursor: isInteractive ? 'pointer' : 'default' }}
        >
          <div className="job-main">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {isPreparedSelectable && (
                <input
                  type="checkbox"
                  checked={isSelected}
                  onClick={(e) => { e.stopPropagation(); }}
                  onChange={(e) => { e.stopPropagation(); toggleSelectPreparedJob(job.id); }}
                />
              )}
              <div className="job-filename">{job.original_filename}</div>
            </div>
            <div className="job-meta">{idAndDate}</div>
            <div className="job-meta">{meta}</div>
            {isInteractive && created && (
              <div style={{ marginTop: 6 }}>
                <JobCountdown createdAt={created as string} jobId={job.id} onExpire={handleJobExpire} />
              </div>
            )}
            {optionPills.length > 0 && (
              <div className="job-meta" style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {optionPills.slice(0, 4).map((t) => (
                  <span key={t} className="mini-pill">{t}</span>
                ))}
              </div>
            )}
            {/* Icon action buttons — bottom-left inside card */}
            {job.display_state === 'PREPARED_UNPAID' && (
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <button
                  type="button"
                  aria-label="Delete job"
                  onClick={(e) => { e.stopPropagation(); void handleDeleteJob(job); }}
                  style={{
                    width: 30, height: 30, borderRadius: '50%',
                    border: '1px solid rgba(239,68,68,0.30)',
                    background: 'rgba(239,68,68,0.08)',
                    color: '#ef4444',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', flexShrink: 0,
                    transition: 'background 0.15s ease, transform 0.1s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(239,68,68,0.18)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(239,68,68,0.08)')}
                >
                  <Trash2 size={13} strokeWidth={2.4} />
                </button>
                <button
                  type="button"
                  aria-label="Preview job"
                  onClick={(e) => { e.stopPropagation(); handlePreviewJob(job); }}
                  style={{
                    width: 30, height: 30, borderRadius: '50%',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-muted)',
                    color: 'var(--text-muted)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', flexShrink: 0,
                    transition: 'background 0.15s ease, color 0.15s ease',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface)'; e.currentTarget.style.color = 'var(--text)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--bg-muted)'; e.currentTarget.style.color = 'var(--text-muted)'; }}
                >
                  <Eye size={13} strokeWidth={2.4} />
                </button>
              </div>
            )}
          </div>
          <div className="job-side">
            <span className={`status-chip status-chip-${chip.variant}`}>{chip.label}</span>
            {job.display_state === 'PRINTING' && (
              <span className="status-dot"><span className="status-dot-indicator pulse-green" />Live</span>
            )}
            {(job.display_state === 'NEW' || job.display_state === 'PREPARED_UNPAID' || job.display_state === 'QUEUED' || job.display_state === 'READY_TO_PRINT') && (
              <span className="status-dot"><span className="status-dot-indicator pulse-orange" />Queued</span>
            )}
            {job.display_state === 'PRINTED' && (
              <span className="status-dot"><span className="status-dot-indicator solid-green" />Done</span>
            )}
            {job.display_state === 'FAILED' && (
              <span className="status-dot"><span className="status-dot-indicator solid-red" />Failed</span>
            )}
            {priceText && <div className="job-price">{priceText}</div>}
          </div>
        </div>
      </React.Fragment>
    );
  };


  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">
          <span className="accent-dot" />
          PRINTIT
        </div>
        <div className="top-bar-right">
          {isAdmin && (
            <button
              className="icon-button"
              aria-label="Notifications"
              type="button"
              onClick={() => router.push('/notifications').catch(() => { })}
              style={{ position: 'relative' }}
            >
              <Bell size={16} strokeWidth={2.4} />
              {notificationCount > 0 && (
                <span className="notif-badge">
                  {notificationCount > 9 ? '9+' : notificationCount}
                </span>
              )}
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Theme toggle"
            type="button"
            onClick={() => {
              const current = (window as any).__printitGetTheme?.() || 'dark';
              const next = current === 'dark' ? 'light' : 'dark';
              (window as any).__printitSetTheme?.(next);
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
            </svg>
          </button>
          <button
            className="icon-button"
            aria-label="Profile"
            type="button"
            onClick={() => router.push('/profile').catch(() => { })}
            style={{ fontWeight: 900, fontSize: 12, letterSpacing: '-0.01em', color: 'var(--text)' }}
          >
            {initial}
          </button>
        </div>
      </header>

      <main className="main-scroll">
        {/* ── GREETING + CTAs ── */}
        <section className="greeting-section">
          <div className="greeting-label">
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', display: 'inline-block', animation: 'pulse-dot 2s ease-in-out infinite', flexShrink: 0 }} />
            Ready to print
          </div>
          <div className="greeting-name" style={{ marginBottom: 6 }}>
            {fullName ? fullName.split(' ')[0] : 'Hey'}<span className="accent">.</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500, lineHeight: 1.5, margin: '0 0 16px' }}>
            Upload · Configure · Pay &amp; Collect — under 2 min.
          </p>
          <div style={{ overflow: 'hidden', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', padding: '7px 0', marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 20, whiteSpace: 'nowrap', animation: 'marquee-scroll 22s linear infinite' }}>
              {['UPLOAD','SET OPTIONS','PAY & PRINT','COLLECT','FAST','SECURE','KIOSK-READY','PDF & IMAGES','UPLOAD','SET OPTIONS','PAY & PRINT','COLLECT','FAST','SECURE','KIOSK-READY','PDF & IMAGES'].map((t, i) => (
                <span key={i} style={{ fontSize: 10, fontWeight: i % 2 === 0 ? 900 : 600, letterSpacing: '0.12em', color: i % 2 === 0 ? 'var(--text)' : 'var(--text-muted)' }}>{t}</span>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
            {[{ icon: <Zap size={10} strokeWidth={2.5} />, label: 'Fast' }, { icon: <Lock size={10} strokeWidth={2.5} />, label: 'Secure' }, { icon: <Monitor size={10} strokeWidth={2.5} />, label: 'Kiosk-Ready' }].map(p => (
              <span key={p.label} className="mini-pill">
                <span style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center' }}>{p.icon}</span>{p.label}
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button type="button" className="btn-select-files" onClick={handleNewJob} style={{ flex: 1, position: 'relative' }}>
              <Zap size={13} strokeWidth={2.5} /> New Print
              <span style={{
                position: 'absolute', top: -6, right: -6,
                display: 'flex', alignItems: 'center', gap: 3, padding: '3px 8px',
                background: 'var(--bg)', color: 'var(--accent)', border: '1px solid var(--accent-border)',
                borderRadius: 2, fontSize: 8, fontWeight: 900, letterSpacing: '0.06em', 
                textTransform: 'uppercase', zIndex: 1, boxShadow: 'var(--shadow-sm)'
              }}>
                <Zap size={7} strokeWidth={2.5} /> Instant
              </span>
            </button>
            <button type="button" className="btn" onClick={() => router.push('/canvas').catch(() => {})} style={{ flex: 1 }}>
              <Camera size={13} strokeWidth={2.4} /> Images
            </button>
          </div>
          <button type="button" className="btn" onClick={openPaperShop} style={{ width: '100%', marginBottom: 4 }}>
            <ShoppingBag size={13} strokeWidth={2.4} /> Paper Shop
          </button>
          <p style={{ textAlign: 'center', fontSize: 10, color: 'var(--text-subtle)', letterSpacing: '0.06em', margin: '6px 0 0' }}>
            PDF and image files · Max 50 MB
          </p>
        </section>


        {/* ── WALLET CARD ── */}
        <section>
          <button type="button" style={{ all: 'unset', width: '100%', cursor: 'pointer', display: 'block' }} onClick={() => router.push('/wallet').catch(() => {})}>
            <div className="wallet-hero">
              <div className="wallet-label">Available Balance</div>
              {walletBalance == null ? (
                <div style={{ height: 48, width: 170, background: 'var(--surface-elevated)', borderRadius: 2, marginBottom: 4, animation: 'shimmer 1.6s ease-in-out infinite', position: 'relative', overflow: 'hidden' }} />
              ) : (
                <div className="wallet-balance">
                  <span className="wallet-currency">₹</span>
                  <span className={`balance-animate${walletBalanceKey ? ' balance-pop' : ''}`} key={walletBalanceKey}>
                    {walletDisplayBalance.toFixed(2)}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>No gateway fees</span>
                <span className="chip chip-primary" style={{ padding: '5px 14px', fontSize: 10 }}>
                  Add Money
                </span>
              </div>
            </div>
          </button>
        </section>

        {/* ── LIVE STATUS ── */}
        <section style={{ padding: '18px 18px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="section-title" style={{ margin: 0, flex: 1 }}>Live status</div>
            <button type="button" className="icon-button" aria-label="Refresh" onClick={() => void fetchJobs()}>
              <RefreshCw size={14} strokeWidth={2.4} />
            </button>
          </div>
          {liveJob ? (
            <div
              className={`live-card${['QUEUED','PRINTING'].includes(liveJob.display_state) ? ' active-job scanline-wrap' : ' active-job'}`}
              style={{ cursor: ['NEW','PREPARED_UNPAID','READY_TO_PRINT'].includes(liveJob.display_state as DisplayState) ? 'pointer' : 'default' }}
              role="button"
              tabIndex={0}
              onClick={() => { if (['NEW','PREPARED_UNPAID','READY_TO_PRINT'].includes(liveJob.display_state as DisplayState)) handleSelectJob(liveJob); }}
              onKeyDown={(e) => { if (e.key !== 'Enter' && e.key !== ' ') return; if (['NEW','PREPARED_UNPAID','READY_TO_PRINT'].includes(liveJob.display_state as DisplayState)) handleSelectJob(liveJob); }}
            >
              <div className="live-main">
                <div className="file-icon">PDF</div>
                <div className="live-text">
                  <div className="live-filename">{liveJob.original_filename}</div>
                  <div className="live-meta">{formatStateLabel(liveJob)}</div>
                  <div className="live-progress">
                    <div className="live-progress-bar"><div className="live-progress-fill" /></div>
                    <span className="live-progress-label">{formatActionText(liveJob)}</span>
                  </div>
                </div>
                {liveJob.price_rupees != null && (
                  <div className="live-price">₹{liveJob.price_rupees.toFixed(2)}</div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                {primaryCta && (
                  <button
                    className={primaryCta.kind === 'primary' ? 'btn-select-files' : 'chip'}
                    type="button"
                    style={{ flex: primaryCta.kind === 'primary' ? 1 : undefined, minWidth: 0 }}
                    onClick={(e) => { e.stopPropagation(); primaryCta.action(); }}
                  >
                    {primaryCta.label}
                  </button>
                )}
                {liveJob.display_state === 'PRINTING' && (
                  <button type="button" className="chip" onClick={(e) => { e.stopPropagation(); handleMoveLiveToHistory(liveJob); }}>
                    Move to history
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="live-card">
              <div className="live-main">
                <div className="file-icon" style={{ color: 'var(--text-muted)' }}>–</div>
                <div className="live-text">
                  <div className="live-filename">No active jobs</div>
                  <div className="live-meta">Upload a file to get started</div>
                </div>
              </div>
              {primaryCta && (
                <button
                  className={primaryCta.kind === 'primary' ? 'btn-select-files' : 'chip'}
                  type="button"
                  style={{ marginTop: 12, width: primaryCta.kind === 'primary' ? '100%' : undefined }}
                  onClick={primaryCta.action}
                >
                  {primaryCta.label}
                </button>
              )}
            </div>
          )}
        </section>


        <section className="activity-section">
          <div className="tabs">
            <button
              className={activeTab === 'active' ? 'tab tab-active' : 'tab'}
              type="button"
              onClick={() => setActiveTab('active')}
            >
              Active
            </button>
            <button
              className={activeTab === 'all' ? 'tab tab-active' : 'tab'}
              type="button"
              onClick={() => setActiveTab('all')}
            >
              All
            </button>
            <button
              className={activeTab === 'history' ? 'tab tab-active' : 'tab'}
              type="button"
              onClick={() => setActiveTab('history')}
            >
              History
            </button>
          </div>

          {activeTab === 'history' && hiddenJobIds.length > 0 && (
            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="chip"
                style={{ fontSize: 12 }}
                onClick={() => {
                  openModal({
                    title: 'Restore hidden jobs?',
                    body: 'This will bring back any jobs you previously moved to History on this device.',
                    primaryLabel: 'Restore',
                    secondaryLabel: 'Cancel',
                    secondaryAction: () => setModalOpen(false),
                    primaryAction: () => {
                      setModalOpen(false);
                      setHiddenJobIds([]);
                      if (typeof window !== 'undefined') {
                        try {
                          window.localStorage.removeItem('printit_hidden_job_ids');
                        } catch { }
                      }
                    },
                  });
                }}
              >
                Restore hidden jobs
              </button>
            </div>
          )}

          {error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.18)', borderRadius: 'var(--radius-md)', padding: '12px 14px', margin: '4px 0 8px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <span style={{ fontSize: 13, color: '#f87171', fontWeight: 600 }}>{error}</span>
            </div>
          )}
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 0' }}>
              {[1,2,3].map(i => (
                <div key={i} style={{ background: 'var(--surface)', borderRadius: 'var(--radius-sm)', padding: '14px', display: 'flex', gap: 12, alignItems: 'center', border: '1px solid var(--border)', overflow: 'hidden', position: 'relative' }}>
                  <div style={{ width: 38, height: 46, background: 'var(--bg-muted)', borderRadius: 4, flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, var(--surface-elevated) 50%, transparent)', animation: 'shimmer 1.6s ease-in-out infinite' }} />
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ height: 11, width: `${55 + i*10}%`, background: 'var(--bg-muted)', borderRadius: 2, position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, var(--surface-elevated) 50%, transparent)', animation: `shimmer 1.6s ease-in-out ${i*0.15}s infinite` }} />
                    </div>
                    <div style={{ height: 9, width: '40%', background: 'var(--bg-muted)', borderRadius: 2, position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, var(--surface-elevated) 50%, transparent)', animation: `shimmer 1.6s ease-in-out ${i*0.2}s infinite` }} />
                    </div>
                  </div>
                  <div style={{ width: 60, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <div style={{ height: 20, width: 52, background: 'var(--bg-muted)', borderRadius: 2, position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, var(--surface-elevated) 50%, transparent)', animation: 'shimmer 1.6s ease-in-out infinite' }} />
                    </div>
                    <div style={{ height: 10, width: 40, background: 'var(--bg-muted)', borderRadius: 2, position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, var(--surface-elevated) 50%, transparent)', animation: 'shimmer 1.6s ease-in-out 0.3s infinite' }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {preparedJobs.length > 0 && (
            <div
              style={{
                marginTop: 12,
                marginBottom: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Prepared jobs: {preparedJobs.length}
                {selectedPreparedJobIds.length > 0
                  ? ` · ${selectedPreparedJobIds.length} selected`
                  : ''}
              </span>
              {selectedPreparedJobIds.length > 0 && (
                <button
                  type="button"
                  className="chip chip-primary"
                  onClick={handleMultiPaySelected}
                >
                  Pay for selected
                </button>
              )}
            </div>
          )}

          <div className="job-list">
            {loading && (
              <>
                {renderJobSkeletonRow('skel-1')}
                {renderJobSkeletonRow('skel-2')}
                {renderJobSkeletonRow('skel-3')}
              </>
            )}

            {filteredJobs.length === 0 && !loading && (
              <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                padding: '36px 20px', textAlign: 'center', gap: 12,
              }}>
                {/* Illustrated empty state */}
                <div style={{
                  width: 72, height: 72, borderRadius: '50%',
                  background: 'var(--bg-muted)', border: '1px solid var(--border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4,
                }}>
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="12" y1="18" x2="12" y2="12"/>
                    <line x1="9" y1="15" x2="15" y2="15"/>
                  </svg>
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em' }}>
                  {activeTab === 'history' ? 'No print history' : activeTab === 'active' ? 'Nothing active right now' : 'No jobs yet'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, lineHeight: 1.5, maxWidth: 220 }}>
                  {activeTab === 'history'
                    ? 'Completed print jobs will show up here'
                    : 'Upload a file to start your first print job — it takes under 2 minutes'}
                </div>
              </div>
            )}
            {!loading && filteredJobs.map((job) => renderJobRow(job))}
          </div>
        </section>

        {paperShopOpen && (
          <section ref={paperShopRef} className="activity-section">
            <h2 className="section-title">Paper shop</h2>
            <div className="live-card" style={{ marginTop: 8 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Select stock to buy or print
                </div>
                <button
                  type="button"
                  className="chip"
                  style={{ fontSize: 12 }}
                  onClick={closePaperShop}
                >
                  Close
                </button>
              </div>
              <div className="grid-2-col">
                {paperProducts.map((p) => {
                  const qty = paperQuantities[p.code] || '';
                  const qtyNum = parseInt(qty || '0', 10);
                  const total =
                    !qty || Number.isNaN(qtyNum) || qtyNum <= 0 ? null : qtyNum * p.price_rupees;
                  return (
                    <div
                      key={p.code}
                      className="card"
                      style={{
                        padding: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        aspectRatio: '1 / 1',
                        alignItems: 'stretch',
                        overflow: 'hidden',
                        position: 'relative'
                      }}
                    >
                      {/* Price Tag — theme-aware */}
                      <div style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        background: 'var(--surface-elevated)',
                        border: '1px solid var(--border-medium)',
                        backdropFilter: 'blur(4px)',
                        padding: '2px 7px',
                        borderRadius: 'var(--radius-sm)',
                        fontWeight: 800,
                        fontSize: 10,
                        color: 'var(--accent)',
                        zIndex: 2,
                        boxShadow: 'var(--shadow-sm)'
                      }}>
                        ₹{p.price_rupees}
                      </div>

                      {/* Preview Area (Top Heavy 75%) */}
                      <div style={{
                        flex: 1, // Automatically takes remaining 3/4ths of space
                        background: 'repeating-linear-gradient(45deg, var(--bg) 0, var(--bg) 2px, var(--surface) 2px, var(--surface) 4px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--border)',
                        borderBottom: '1px solid var(--border)'
                      }}>
                         <div style={{
                          width: '65%',
                          height: '80%',
                          background: 'white',
                          borderRadius: 4,
                          boxShadow: '0 4px 10px rgba(0,0,0,0.08)',
                          border: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#888'
                        }}>
                          <FileText size={36} strokeWidth={1.5} />
                        </div>
                      </div>

                      {/* Details & Actions (Bottom 1/4th) */}
                      <div style={{ 
                        padding: '10px 12px', 
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        flexShrink: 0 // ensures it never gets crushed, taking just its minimum 1/4th height
                      }}>
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                          <div className="job-filename" style={{ 
                            fontSize: '11px', 
                            lineHeight: 1.1,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }} title={p.name}>{p.name}</div>
                        </div>
                        
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 'auto' }}>
                          <input
                            type="number"
                            min={1}
                            className="auth-input"
                            placeholder="Qty"
                            value={qty}
                            onChange={(e) => handlePaperQuantityChange(p.code, e.target.value)}
                            style={{ flex: 1, padding: '0 4px', minWidth: 0, width: "100%", height: 28, fontSize: '11px', textAlign: 'center' }}
                          />
                          <button
                            type="button"
                            className="btn btn-dark"
                            style={{ borderRadius: 999, padding: '0 8px', height: 28, flexShrink: 0, fontSize: '11px' }}
                            onClick={() => void handleCreatePaperJob(p.code)}
                            disabled={loading || !qty}
                          >
                            Buy
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Powered by footer */}
        <div className="footer-powered-by">
          Powered by <strong>INNVERA</strong>
        </div>


      </main>

      <nav className="bottom-nav">
        <div className="bottom-nav-capsule">
          <button
            className={`nav-item${!paperShopOpen ? ' nav-item-active' : ''}`}
            type="button"
            onClick={() => setPaperShopOpen(false)}
          >
            <span><Home size={18} strokeWidth={2.4} /></span>
            <span>Home</span>
          </button>
          <button
            className={`nav-item${paperShopOpen ? ' nav-item-active' : ''}`}
            type="button"
            onClick={openPaperShop}
          >
            <span><ShoppingBag size={18} strokeWidth={2.4} /></span>
            <span>Shop</span>
          </button>
          <button
            className="nav-item"
            type="button"
            onClick={() => router.push('/wallet').catch(() => { })}
          >
            <span><Wallet size={18} strokeWidth={2.4} /></span>
            <span>Wallet</span>
          </button>
        </div>
      </nav>

      {comingSoon && (
        <div className="toast-coming-soon">
          <span className="toast-dot" />
          <span>{comingSoon}</span>
        </div>
      )}

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)} role="button" tabIndex={-1}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ position: 'relative' }}>
            {modalShowConfetti && (
              <div className="confetti" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, i) => {
                  const left = `${(i / 18) * 100}%`;
                  const delay = `${(i % 6) * 30}ms`;
                  const colors = ['#22c55e', '#E8522A', '#f97316', '#a78bfa', '#facc15'];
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
              {modalSecondaryLabel ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="chip"
                    style={{ flex: 1, justifyContent: 'center', padding: '10px 16px', borderRadius: 'var(--radius-md)' }}
                    onClick={() => {
                      const fn = modalSecondaryActionRef.current;
                      if (fn) fn();
                      else setModalOpen(false);
                    }}
                  >
                    {modalSecondaryLabel}
                  </button>
                  <button
                    type="button"
                    className="btn-select-files"
                    style={{ flex: 1 }}
                    onClick={() => {
                      const fn = modalPrimaryActionRef.current;
                      if (fn) fn();
                      else setModalOpen(false);
                    }}
                  >
                    {modalPrimaryLabel}
                  </button>
                </div>
              ) : (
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
              )}
            </div>
          </div>
        </div>
      )}

      {previewOpen && previewUrl && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setPreviewOpen(false);
            setPreviewRenderError(null);
            setPreviewPageCount(null);
            setPreviewCurrentPage(1);
            if (previewUrl) {
              try {
                URL.revokeObjectURL(previewUrl);
              } catch {
                // ignore
              }
            }
            setPreviewUrl(null);
          }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(720px, 100%)', height: 'min(80vh, 760px)' }}
          >
            <div className="modal-header" style={{ position: 'relative' }}>
              <div className="modal-header-accent" />
              <div className="modal-title" style={{ fontSize: 14, fontWeight: 800 }}>
                {previewTitle}
              </div>
              <div style={{ marginLeft: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                Page {previewCurrentPage}
                {previewPageCount ? ` of ${previewPageCount}` : ''}
              </div>
              <div style={{ flex: 1 }} />
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setPreviewOpen(false);
                  setPreviewRenderError(null);
                  setPreviewPageCount(null);
                  setPreviewCurrentPage(1);
                  if (previewUrl) {
                    try {
                      URL.revokeObjectURL(previewUrl);
                    } catch {
                      // ignore
                    }
                  }
                  setPreviewUrl(null);
                }}
              >
                Close
              </button>
            </div>
            <div className="modal-body" style={{ padding: 0, height: '100%' }}>
              <div
                ref={previewContainerRef}
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 16,
                  overflow: 'auto',
                  background: '#ffffff',
                  position: 'relative',
                }}
              >
                {!previewRenderError ? (
                  <div ref={previewPagesRef} style={{ padding: 12 }} />
                ) : (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexDirection: 'column',
                      gap: 10,
                      padding: 16,
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div style={{ fontSize: 13, textAlign: 'center', color: 'var(--text-muted)' }}>{previewRenderError}</div>
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-select-files"
                      style={{
                        padding: '10px 18px',
                        fontSize: 13,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        width: 'auto',
                      }}
                    >
                      Open PDF
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HomePage;
