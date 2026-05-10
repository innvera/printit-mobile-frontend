import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowLeft, RefreshCw, Star, MapPin } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { apiJson, addFavoritePrinter, removeFavoritePrinter } from '../lib/api';
import type { Job, Printer, PaymentOrder, MultiPaymentOrder } from '../lib/types';

type PrinterPricing = {
  printer_id: string;
  printer_name: string;
  centralized_pricing: {
    bw_single_sided: number;
    bw_double_sided: number | null;
    color_single_sided: number;
    color_double_sided: number | null;
  };
  printer_pricing: {
    bw_single_sided: number | null;
    bw_double_sided: number | null;
    color_single_sided: number | null;
    color_double_sided: number | null;
  };
  has_custom_pricing: boolean;
};

type WalletHoldResponse = {
  payment_id: number;
  job_id: number;
  printer_id: number;
  printer_public_id: string;
  amount: number;
  currency: string;
  payment_method: string;
};

type PrinterJobRead = {
  id: number;
  job_id: number;
  printer_id: number;
  status: string;
};

const inferCollegeKey = (printer: Printer): string => {
  const raw = `${printer.printer_id ?? ''}`.toLowerCase();
  const compact = raw.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = compact.split(' ').filter(Boolean);
  if (tokens.length === 0) return 'OTHER';
  return tokens[0].toUpperCase();
};

const printerSearchText = (printer: Printer, collegeKey: string): string => {
  return `${printer.name ?? ''} ${printer.printer_id ?? ''} ${printer.status ?? ''} ${collegeKey}`
    .toLowerCase()
    .trim();
};

const PrintersPage: React.FC = () => {
  const { token } = useAuth();
  const router = useRouter();
  const { jobId: jobIdParam, jobIds: jobIdsParam } = router.query;

  let rawJobId =
    typeof jobIdParam === 'string' && jobIdParam
      ? parseInt(jobIdParam, 10)
      : undefined;

  const jobIds: number[] | undefined =
    typeof jobIdsParam === 'string' && jobIdsParam
      ? jobIdsParam
        .split(',')
        .map((v) => parseInt(v.trim(), 10))
        .filter((v) => !Number.isNaN(v))
      : undefined;

  if (Array.isArray(jobIds) && jobIds.length === 1 && !rawJobId) {
    rawJobId = jobIds[0];
  }

  const jobId = rawJobId != null && !Number.isNaN(rawJobId) ? rawJobId : undefined;

  const isMulti = Array.isArray(jobIds) && jobIds.length > 1;
  const hasJobContext = jobId != null || (Array.isArray(jobIds) && jobIds.length > 0);

  const [printers, setPrinters] = useState<Printer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [kioskConfirmOpen, setKioskConfirmOpen] = useState(false);
  const [pendingPrinter, setPendingPrinter] = useState<Printer | null>(null);
  const [paymentChoiceOpen, setPaymentChoiceOpen] = useState(false);
  const [fetchedJobs, setFetchedJobs] = useState<Job[]>([]);
  const [printerPricing, setPrinterPricing] = useState<PrinterPricing | null>(null);
  const [loadingPricing, setLoadingPricing] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/').catch(() => { });
    }
  };

  const fetchPrinters = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<Printer[]>('/printers/', { method: 'GET' }, token);
      setPrinters(data);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load printers');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const fetchPrinterPricing = useCallback(async (printerId: string) => {
    if (!token) return;
    setLoadingPricing(true);
    try {
      const data = await apiJson<PrinterPricing>(`/printers/${printerId}/pricing`, { method: 'GET' }, token);
      setPrinterPricing(data);
    } catch (err: any) {
      console.error('Failed to fetch printer pricing:', err);
      setPrinterPricing(null);
    } finally {
      setLoadingPricing(false);
    }
  }, [token]);

  // ── Fetch selected job details for the summary panel ──
  useEffect(() => {
    if (!token || !router.isReady) return;
    const ids = jobIds ?? (jobId != null ? [jobId] : []);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    apiJson<Job[]>('/jobs/', { method: 'GET' }, token)
      .then((all) => setFetchedJobs(all.filter((j) => idSet.has(j.id))))
      .catch(() => {});
  }, [router.isReady, token]);

  useEffect(() => {
    if (!router.isReady) return;
    void fetchPrinters();
  }, [router.isReady, fetchPrinters]);

  // Get user's geolocation automatically on page load
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => {
          console.log('Geolocation error:', error);
          // Don't show alert on load to avoid annoying users
          // They can click the location button manually if they want distance sorting
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
      );
    }
  }, []);

  // ── Page count helpers ──
  const parsePageRange = (rangeStr: string, totalPages: number): number => {
    if (!rangeStr || rangeStr === 'all' || rangeStr === '') return totalPages;
    let count = 0;
    for (const part of rangeStr.split(',')) {
      const t = part.trim();
      if (t.includes('-')) {
        const [a, b] = t.split('-').map((n) => parseInt(n, 10));
        if (!isNaN(a) && !isNaN(b) && a <= b) count += Math.min(b, totalPages) - Math.max(a, 1) + 1;
      } else {
        const p = parseInt(t, 10);
        if (!isNaN(p) && p >= 1 && p <= totalPages) count += 1;
      }
    }
    return Math.max(0, count);
  };

  const calcSheetsForJob = (job: Job): number => {
    const pageCount = job.page_count ?? 0;
    if (pageCount === 0) return 0;
    let opts: Record<string, any> = {};
    try { if (job.options) opts = typeof job.options === 'string' ? JSON.parse(job.options) : (job.options as any); } catch {}
    const copies = Math.max(1, parseInt(String(opts.copies ?? '1'), 10) || 1);
    const duplex = !!opts.duplex;
    const pages = String(opts.page_range || opts.pages || 'all');
    const effectivePages = parsePageRange(pages, pageCount);
    return Math.ceil(effectivePages / (duplex ? 2 : 1)) * copies;
  };

  // Calculate distance between two coordinates in kilometers
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const toggleFavorite = async (printer: Printer) => {
    if (!token) return;
    try {
      if (printer.is_favorite) {
        await removeFavoritePrinter(printer.id, token);
      } else {
        await addFavoritePrinter(printer.id, token);
      }
      // Refresh printers to update favorite status
      await fetchPrinters();
    } catch (error) {
      console.error('Failed to toggle favorite:', error);
    }
  };

  const requestLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => {
          console.error('Geolocation error:', error);
          let errorMessage = 'Unable to get your location.';
          if (error.code === error.PERMISSION_DENIED) {
            errorMessage = 'Location permission denied. Please allow location access in your browser settings.';
          } else if (error.code === error.POSITION_UNAVAILABLE) {
            errorMessage = 'Location information is unavailable. Please check your device settings.';
          } else if (error.code === error.TIMEOUT) {
            errorMessage = 'Location request timed out. Please try again.';
          }
          // For testing on localhost, offer to set a test location
          if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            const useTestLocation = confirm(
              `${errorMessage}\n\nYou're on localhost. Would you like to set a test location (e.g., Delhi coordinates) for testing?`
            );
            if (useTestLocation) {
              setUserLocation({ lat: 28.6139, lng: 77.2090 }); // Delhi coordinates
            }
          } else {
            alert(errorMessage);
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
      );
    } else {
      alert('Geolocation is not supported by your browser.');
    }
  };

  const calculatePriceForJob = (job: Job, pricing: PrinterPricing | null): number => {
    let opts: Record<string, any> = {};
    try { if (job.options) opts = typeof job.options === 'string' ? JSON.parse(job.options) : (job.options as any); } catch {}

    // Check if this is a paper shop purchase (has fixed price)
    const isPaperShop = 'paper_product' in opts;
    if (isPaperShop) {
      // Paper shop items have fixed prices, use the already-set price_cents
      return job.price_cents || 0;
    }

    // Regular print jobs: calculate price using printer-specific or centralized pricing
    const pageCount = job.page_count ?? 0;
    if (pageCount === 0) return 0;

    const copies = Math.max(1, parseInt(String(opts.copies ?? '1'), 10) || 1);
    const duplex = !!opts.duplex;
    const color = !!opts.color;
    const pages = String(opts.page_range || opts.pages || 'all');
    const effectivePages = parsePageRange(pages, pageCount);

    // Backend pricing logic: charges per PAGE, not per sheet
    let pricePerCopy: number;

    if (pricing && pricing.printer_pricing) {
      // Use printer-specific pricing
      if (color) {
        // Color: use the printer-specific color price (per page)
        const colorPrice = pricing.printer_pricing.color_double_sided || pricing.printer_pricing.color_single_sided || pricing.centralized_pricing.color_single_sided;
        pricePerCopy = effectivePages * colorPrice;
      } else {
        // B/W
        if (pricing.printer_pricing.bw_double_sided && duplex) {
          // Use printer-specific duplex price (per sheet, applied to pages)
          pricePerCopy = effectivePages * pricing.printer_pricing.bw_double_sided;
        } else if (pricing.printer_pricing.bw_single_sided) {
          // Use printer-specific single-sided price
          pricePerCopy = effectivePages * pricing.printer_pricing.bw_single_sided;
        } else {
          // Fall back to centralized B/W pricing
          if (duplex) {
            if (effectivePages === 1) {
              pricePerCopy = 2;
            } else {
              pricePerCopy = (effectivePages - 1) * 1.5 + 2;
            }
          } else {
            pricePerCopy = effectivePages * 2;
          }
        }
      }
    } else {
      // Centralized pricing
      if (color) {
        // Color: flat ₹10 per page
        pricePerCopy = effectivePages * 10;
      } else {
        // B/W
        if (duplex) {
          // Duplex B/W: pages 1..N-1 at ₹1.5 each, last page at ₹2
          if (effectivePages === 1) {
            pricePerCopy = 2;
          } else {
            pricePerCopy = (effectivePages - 1) * 1.5 + 2;
          }
        } else {
          // Single-sided B/W: ₹2 per page
          pricePerCopy = effectivePages * 2;
        }
      }
    }

    return pricePerCopy * copies;
  };

  const totalSheetsNeeded = useMemo(
    () => fetchedJobs.reduce((sum, j) => sum + calcSheetsForJob(j), 0),
    [fetchedJobs]
  );

  const totalPriceNeeded = useMemo(
    () => fetchedJobs.reduce((sum, j) => sum + calculatePriceForJob(j, printerPricing), 0),
    [fetchedJobs, printerPricing]
  );

  const groupedPrinters = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups = new Map<string, Printer[]>();
    const collegeByPrinterId = new Map<number, string>();
    let visibleCount = 0;
    let unavailableCount = 0;
    let printingCount = 0;

    // Separate favorites from non-favorites
    const favorites: Printer[] = [];
    const nonFavorites: Printer[] = [];

    for (const p of printers) {
      const collegeKey = inferCollegeKey(p);
      collegeByPrinterId.set(p.id, collegeKey);

      const capacity = p.paper_capacity ?? 250;
      const usedRaw = p.paper_used ?? 0;
      const used = Math.max(0, Math.min(usedRaw, capacity));
      const isOutOfPaper = used >= capacity && capacity > 0;
      const statusUpper = p.status?.toUpperCase();
      const isOffline = statusUpper === 'OFFLINE';
      const isErrorLike = statusUpper === 'ERROR';
      const isBusy = statusUpper === 'PRINTING' || statusUpper === 'BUSY';
      const isUnavailable = isOutOfPaper || isOffline || isErrorLike;

      if (q) {
        const haystack = printerSearchText(p, collegeKey);
        if (!haystack.includes(q)) {
          continue;
        }
      }

      visibleCount += 1;
      if (isUnavailable) unavailableCount += 1;
      if (isBusy) printingCount += 1;

      if (p.is_favorite) {
        favorites.push(p);
      } else {
        nonFavorites.push(p);
      }
    }

    // Sort favorites by distance, then alphabetically
    favorites.sort((a, b) => {
      if (userLocation && a.latitude && a.longitude && b.latitude && b.longitude) {
        const distA = calculateDistance(userLocation.lat, userLocation.lng, a.latitude, a.longitude);
        const distB = calculateDistance(userLocation.lat, userLocation.lng, b.latitude, b.longitude);
        return distA - distB;
      }
      return a.name.localeCompare(b.name);
    });

    // Group non-favorites by college and sort by distance within groups
    for (const p of nonFavorites) {
      const collegeKey = inferCollegeKey(p);
      const arr = groups.get(collegeKey) ?? [];
      arr.push(p);
      groups.set(collegeKey, arr);
    }

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => a.localeCompare(b));
    const sortedGroups = sortedKeys.map((key) => {
      const list = (groups.get(key) ?? []).slice().sort((a, b) => {
        // Sort by distance if user location is available
        if (userLocation && a.latitude && a.longitude && b.latitude && b.longitude) {
          const distA = calculateDistance(userLocation.lat, userLocation.lng, a.latitude, a.longitude);
          const distB = calculateDistance(userLocation.lat, userLocation.lng, b.latitude, b.longitude);
          return distA - distB;
        }
        // Finally alphabetically
        return a.name.localeCompare(b.name);
      });
      return { key, printers: list };
    });

    return {
      favorites,
      groups: sortedGroups,
      collegeByPrinterId,
      visibleCount,
      unavailableCount,
      printingCount,
    };
  }, [printers, search, userLocation]);

  const handleSelectPrinter = async (printer: Printer) => {
    if (!token || !hasJobContext) return;

    const capacity = printer.paper_capacity ?? 250;
    const used = printer.paper_used ?? 0;
    if (used >= capacity) {
      setError(
        'This printer is out of paper. Please choose a different printer or ask the admin to refill.',
      );
      return;
    }

    setPendingPrinter(printer);
    await fetchPrinterPricing(printer.printer_id);
    setKioskConfirmOpen(true);
  };

  const handleOpenPaymentChoice = () => {
    setKioskConfirmOpen(false);
    setPaymentChoiceOpen(true);
  };

  const handlePayWithWallet = async () => {
    if (!token || !pendingPrinter || !hasJobContext) return;

    setError(null);
    setLoading(true);
    try {
      if (isMulti && jobIds && jobIds.length > 1) {
        await apiJson(
          '/wallet/hold/multi',
          {
            method: 'POST',
            body: JSON.stringify({ job_ids: jobIds, printer_id: pendingPrinter.printer_id }),
          },
          token,
        );
        
        router.push('/').catch(() => { });
        
      } else if (jobId != null) {
        await apiJson<WalletHoldResponse>(
          '/wallet/hold',
          {
            method: 'POST',
            body: JSON.stringify({ job_id: jobId, printer_id: pendingPrinter.printer_id }),
          },
          token,
        );

        // Wallet payment marks Payment as PAID, but we still need to queue the printer job.
        await apiJson<PrinterJobRead>(
          `/printers/${encodeURIComponent(pendingPrinter.printer_id)}/print`,
          {
            method: 'POST',
            body: JSON.stringify({ job_id: jobId }),
          },
          token,
        );

        router.push('/').catch(() => { });
      }
    } catch (walletErr: any) {
      const msg = String(walletErr?.message || '');
      if (msg.toLowerCase().includes('insufficient')) {
        router.push('/wallet').catch(() => { });
        return;
      }
      setError(msg || 'Wallet payment failed');
    } finally {
      setLoading(false);
      setPaymentChoiceOpen(false);
      setPendingPrinter(null);
    }
  };

  const handlePayWithRazorpay = async () => {
    if (!token || !pendingPrinter || !hasJobContext) return;

    setError(null);
    setLoading(true);
    try {
      const printer = pendingPrinter;

      if (isMulti && jobIds && jobIds.length > 1) {
        const order = await apiJson<MultiPaymentOrder>(
          '/payments/jobs/order',
          {
            method: 'POST',
            body: JSON.stringify({ job_ids: jobIds, printer_id: printer.printer_id }),
          },
          token,
        );

        router
          .push({
            pathname: '/payment',
            query: {
              mode: 'multi',
              jobIds: jobIds.join(','),
              printerName: printer.name,
              printerPublicId: printer.printer_id,
              paymentId: String(order.payment_id),
              amount: String(order.amount),
              baseAmount: String(order.base_amount),
              platformFee: String(order.platform_fee),
              currency: order.currency,
              razorpayOrderId: order.razorpay_order_id,
              razorpayKeyId: order.razorpay_key_id,
            },
          })
          .catch(() => { });
      } else if (jobId != null) {
        const order = await apiJson<PaymentOrder>(
          `/payments/job/${jobId}/printer/${encodeURIComponent(printer.printer_id)}/order`,
          { method: 'POST' },
          token,
        );

        router
          .push({
            pathname: '/payment',
            query: {
              mode: 'single',
              jobId: String(jobId),
              printerName: printer.name,
              printerPublicId: printer.printer_id,
              paymentId: String(order.payment_id),
              amount: String(order.amount),
              baseAmount: String(order.base_amount),
              platformFee: String(order.platform_fee),
              currency: order.currency,
              razorpayOrderId: order.razorpay_order_id,
              razorpayKeyId: order.razorpay_key_id,
            },
          })
          .catch(() => { });
      }
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create payment order');
    } finally {
      setLoading(false);
      setPaymentChoiceOpen(false);
      setPendingPrinter(null);
    }
  };

  const handleConfirmKiosk = async () => {
    if (!token || !pendingPrinter || !hasJobContext) return;

    handleOpenPaymentChoice();
  };

  if (!hasJobContext) {
    return (
      <div className="app-root">
        <header className="top-bar">
          <div className="top-bar-logo">CHOOSE PRINTER</div>
          <div className="top-bar-right">
            <button type="button" className="chip" onClick={handleBack}>
              Back
            </button>
          </div>
        </header>
        <main className="main-scroll">
          <section className="activity-section">
            <div className="live-card">
              <p className="hero-subtitle">No job selected.</p>
              <button
                type="button"
                className="btn btn-dark"
                onClick={() => {
                  router.push('/').catch(() => { });
                }}
              >
                Back to jobs
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">CHOOSE PRINTER</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack} style={{ marginRight: 8 }}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
          <button
            className="icon-button"
            aria-label="Refresh printers"
            type="button"
            onClick={() => void fetchPrinters()}
          >
            <RefreshCw size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="activity-section">

          {/* Hero heading */}
          <div style={{ marginBottom: 20, paddingTop: 4 }}>
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 4 }}>Step 2 of 2</p>
            <h1 style={{ fontSize: 22, fontWeight: 950, letterSpacing: '-0.02em', color: 'var(--text)', margin: 0 }}>Pick a kiosk</h1>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>Select the printer you&apos;re physically standing at. Make sure it shows <span style={{ color: 'var(--accent)', fontWeight: 700 }}>ONLINE</span> before proceeding.</p>
          </div>

          {/* ── Job Summary Panel ── */}
          {fetchedJobs.length > 0 && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '14px 16px', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)' }}>Selected for printing</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-muted)', borderRadius: 2, padding: '2px 10px' }}>{totalSheetsNeeded} sheet{totalSheetsNeeded !== 1 ? 's' : ''} total</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {fetchedJobs.map((job) => {
                  let opts: Record<string, any> = {};
                  try { if (job.options) opts = typeof job.options === 'string' ? JSON.parse(job.options) : (job.options as any); } catch {}
                  const copies = parseInt(String(opts.copies ?? '1'), 10) || 1;
                  const duplex = !!opts.duplex;
                  const color = !!opts.color;
                  const pages = String(opts.page_range || opts.pages || 'all');
                  const effectivePages = parsePageRange(pages, job.page_count ?? 0);
                  const sheets = calcSheetsForJob(job);
                  return (
                    <div key={job.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', background: 'var(--bg)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.original_filename}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 5 }}>
                          {[`${effectivePages} page${effectivePages !== 1 ? 's' : ''}`, `${copies} copy${copies !== 1 ? 'ies' : ''}`, duplex ? 'Double-sided' : 'Single-sided', color ? 'Color' : 'B&W', pages !== 'all' ? `Range: ${pages}` : 'All pages'].map((tag) => (
                            <span key={tag} style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-muted)', borderRadius: 2, padding: '2px 8px' }}>{tag}</span>
                          ))}
                        </div>
                      </div>
                      <div style={{ flexShrink: 0, textAlign: 'right' }}>
                        <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--text)' }}>{sheets}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>sheets</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Search */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, alignItems: 'stretch' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none', display: 'flex' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by college, name or ID…"
                className="auth-input"
                style={{ width: '100%', borderRadius: 2, paddingLeft: 38 }}
              />
            </div>
            <button
              type="button"
              onClick={requestLocation}
              title={userLocation ? 'Location enabled' : 'Enable location for distance sorting'}
              style={{
                height: 44, width: 44, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                borderRadius: 2, border: '1px solid var(--border)',
                background: userLocation ? 'var(--accent)' : 'var(--bg-muted)',
                color: userLocation ? '#fff' : 'var(--text)',
                cursor: 'pointer', transition: 'all 0.16s',
              }}
            >
              <MapPin size={18} />
            </button>
          </div>

          {error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.18)', borderRadius: 'var(--radius-md)', padding: '12px 14px', marginBottom: 12 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <span style={{ fontSize: 13, color: '#f87171', fontWeight: 600 }}>{error}</span>
            </div>
          )}
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="page-loading" style={{ minHeight: 'unset', padding: '20px 0 12px' }}>
                <div className="page-loading-spinner" />
                <span className="page-loading-text">Finding printers near you…</span>
              </div>
              {[1,2,3].map(i => (
                <div key={i} className="printer-pill" style={{ display: 'flex', gap: 14, pointerEvents: 'none' }}>
                  <div style={{ width: 70, height: 70, background: 'var(--bg-muted)', borderRadius: 4, flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg,transparent,var(--surface-elevated)50%,transparent)', animation: `shimmer 1.6s ease-in-out ${i*0.12}s infinite` }} />
                  </div>
                  <div className="skel-lines" style={{ flex: 1, justifyContent: 'center' }}>
                    <div className="skel-line long" />
                    <div className="skel-line med" />
                    <div className="skel-line short" style={{ marginTop: 4 }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {/* Favorites Section */}
            {groupedPrinters.favorites.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: '#fbbf24' }}>⭐ Favorites</span>
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                </div>
                {groupedPrinters.favorites.map((printer) => {
                  const capacity = printer.paper_capacity ?? 250;
                  const usedRaw = printer.paper_used ?? 0;
                  const used = Math.max(0, Math.min(usedRaw, capacity));
                  const left = Math.max(0, capacity - used);
                  const ratio = capacity > 0 ? used / capacity : 0;
                  const isOutOfPaper = used >= capacity && capacity > 0;
                  const statusUpper = printer.status?.toUpperCase();
                  const isBusy = statusUpper === 'PRINTING' || statusUpper === 'BUSY';
                  const isOffline = statusUpper === 'OFFLINE';
                  const isErrorLike = statusUpper === 'ERROR';
                  const isUnavailable = isOutOfPaper || isOffline || isErrorLike || isBusy;
                  const statusColor = isOutOfPaper
                    ? '#f97316'
                    : isOffline || isErrorLike
                      ? '#ef4444'
                      : '#22c55e';
                  const statusLabel = isOutOfPaper ? 'OUT OF PAPER' : isOffline ? 'OFFLINE' : isErrorLike ? 'ERROR' : isBusy ? 'BUSY' : 'ONLINE';

                  const isLowPaper = !isOutOfPaper && !isOffline && !isErrorLike && totalSheetsNeeded > 0 && left < totalSheetsNeeded;
                  return (
                    <div
                      key={printer.id}
                      role="button"
                      tabIndex={isUnavailable || isLowPaper ? -1 : 0}
                      className={`printer-pill${isBusy ? ' scanline-wrap' : ''}${isUnavailable || isLowPaper ? ' printer-pill-disabled' : ''}`}
                      onClick={() => {
                        if (isUnavailable || isLowPaper) return;
                        void handleSelectPrinter(printer);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (!isUnavailable && !isLowPaper) void handleSelectPrinter(printer);
                        }
                      }}
                      aria-disabled={isUnavailable || isLowPaper}
                      style={{ cursor: isUnavailable || isLowPaper ? 'not-allowed' : 'pointer', opacity: isUnavailable || isLowPaper ? 0.7 : 1 }}
                    >
                      <div className="printer-pill-left">
                        <div className="printer-pill-icon">
                          <img
                            src="/printit_2-removebg-preview.png"
                            alt="Kiosk"
                            style={{ width: 100, height: 100, objectFit: 'contain', display: 'block' }}
                          />
                        </div>
                        <div className="printer-pill-main">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div className="printer-pill-name">{printer.name}</div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleFavorite(printer);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 4,
                                display: 'flex',
                                alignItems: 'center',
                              }}
                              title={printer.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                            >
                              <Star
                                size={20}
                                fill={printer.is_favorite ? '#fbbf24' : 'none'}
                                color={printer.is_favorite ? '#fbbf24' : '#9ca3af'}
                              />
                            </button>
                          </div>
                          <div className="printer-pill-meta">ID: {printer.printer_id}</div>
                          {userLocation && printer.latitude && printer.longitude && (
                            <div className="printer-pill-meta">
                              {calculateDistance(userLocation.lat, userLocation.lng, printer.latitude, printer.longitude).toFixed(1)} km away
                            </div>
                          )}
                          <div className="printer-paper-bar">
                            <div className="printer-paper-bar-track">
                              <div
                                className={`printer-paper-bar-fill${isOutOfPaper ? ' critical' : ratio > 0.7 ? ' warning' : ''}`}
                                style={{ width: `${Math.min(Math.max((1 - ratio) * 100, 0), 100)}%` }}
                              />
                            </div>
                            <span className="printer-paper-bar-label">
                              <span>Paper</span>
                              <span style={{ color: isOutOfPaper ? '#ef4444' : ratio > 0.7 ? '#f59e0b' : '#22c55e', fontWeight: 800 }}>
                                {isOutOfPaper ? 'Out!' : `${left} sheets left`}
                              </span>
                            </span>
                          </div>
                          {isBusy && (
                            <div className="printer-pill-activity">
                              <div className="printer-printing-dots"><span /><span /><span /></div>
                              <span className="printer-pill-activity-text">Printing a user&apos;s job…</span>
                            </div>
                          )}
                          {isBusy && (
                            <p className="printer-pill-warning">This printer is busy. Please wait and try again.</p>
                          )}
                          {isOutOfPaper && (
                            <p className="printer-pill-warning">Out of paper — admin has been notified. Please try again later.</p>
                          )}
                          {!isOutOfPaper && !isOffline && !isErrorLike && totalSheetsNeeded > 0 && left < totalSheetsNeeded && (
                            <p className="printer-pill-warning" style={{ color: '#f59e0b', borderColor: 'rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.08)' }}>
                              ⚠ Only {left} sheet{left !== 1 ? 's' : ''} available — your job needs {totalSheetsNeeded}. Please reduce pages/copies, or the operator has been intimated and it will be refilled in 10–15 mins.
                            </p>
                          )}
                          {(isOffline || isErrorLike) && !isOutOfPaper && (
                            <p className="printer-pill-warning">Temporarily unavailable. Try a different printer.</p>
                          )}
                        </div>
                      </div>
                      <div className="printer-pill-right">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5,
                          background: statusLabel !== 'ONLINE' ? `${statusColor}18` : 'transparent',
                          border: statusLabel !== 'ONLINE' ? `1px solid ${statusColor}40` : 'none',
                          borderRadius: 4, padding: statusLabel !== 'ONLINE' ? '4px 8px' : '0',
                        }}>
                          <div
                            className={`printer-pill-status-dot${statusLabel === 'ONLINE' ? ' pulse-ring' : ''}`}
                            style={{ background: statusColor }}
                          />
                          <span style={{ fontSize: 11, fontWeight: 800, color: statusColor, letterSpacing: '0.05em' }}>{statusLabel}</span>
                        </div>
                        {!isUnavailable && <span className="badge">✓ Select</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* College Groups Section */}
            {groupedPrinters.groups.map((group) => (
              <div key={group.key} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--accent)' }}>{group.key}</span>
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                </div>

                {group.printers.map((printer) => {
                  const capacity = printer.paper_capacity ?? 250;
                  const usedRaw = printer.paper_used ?? 0;
                  const used = Math.max(0, Math.min(usedRaw, capacity));
                  const left = Math.max(0, capacity - used);
                  const ratio = capacity > 0 ? used / capacity : 0;
                  const isOutOfPaper = used >= capacity && capacity > 0;
                  const statusUpper = printer.status?.toUpperCase();
                  const isBusy = statusUpper === 'PRINTING' || statusUpper === 'BUSY';
                  const isOffline = statusUpper === 'OFFLINE';
                  const isErrorLike = statusUpper === 'ERROR';
                  const isUnavailable = isOutOfPaper || isOffline || isErrorLike || isBusy;
                  const statusColor = isOutOfPaper
                    ? '#f97316'
                    : isOffline || isErrorLike
                      ? '#ef4444'
                      : '#22c55e';
                  const statusLabel = isOutOfPaper ? 'OUT OF PAPER' : isOffline ? 'OFFLINE' : isErrorLike ? 'ERROR' : isBusy ? 'BUSY' : 'ONLINE';

                  const isLowPaper = !isOutOfPaper && !isOffline && !isErrorLike && totalSheetsNeeded > 0 && left < totalSheetsNeeded;
                  return (
                    <div
                      key={printer.id}
                      role="button"
                      tabIndex={isUnavailable || isLowPaper ? -1 : 0}
                      className={`printer-pill${isBusy ? ' scanline-wrap' : ''}${isUnavailable || isLowPaper ? ' printer-pill-disabled' : ''}`}
                      onClick={() => {
                        if (isUnavailable || isLowPaper) return;
                        void handleSelectPrinter(printer);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (!isUnavailable && !isLowPaper) void handleSelectPrinter(printer);
                        }
                      }}
                      aria-disabled={isUnavailable || isLowPaper}
                      style={{ cursor: isUnavailable || isLowPaper ? 'not-allowed' : 'pointer', opacity: isUnavailable || isLowPaper ? 0.7 : 1 }}
                    >
                      <div className="printer-pill-left">
                        <div className="printer-pill-icon">
                          <img
                            src="/printit_2-removebg-preview.png"
                            alt="Kiosk"
                            style={{ width: 100, height: 100, objectFit: 'contain', display: 'block' }}
                          />
                        </div>
                        <div className="printer-pill-main">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div className="printer-pill-name">{printer.name}</div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleFavorite(printer);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 4,
                                display: 'flex',
                                alignItems: 'center',
                              }}
                              title={printer.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                            >
                              <Star
                                size={20}
                                fill={printer.is_favorite ? '#fbbf24' : 'none'}
                                color={printer.is_favorite ? '#fbbf24' : '#9ca3af'}
                              />
                            </button>
                          </div>
                          <div className="printer-pill-meta">ID: {printer.printer_id}</div>
                          {userLocation && printer.latitude && printer.longitude && (
                            <div className="printer-pill-meta">
                              {calculateDistance(userLocation.lat, userLocation.lng, printer.latitude, printer.longitude).toFixed(1)} km away
                            </div>
                          )}
                          <div className="printer-paper-bar">
                            <div className="printer-paper-bar-track">
                              <div
                                className={`printer-paper-bar-fill${isOutOfPaper ? ' critical' : ratio > 0.7 ? ' warning' : ''}`}
                                style={{ width: `${Math.min(Math.max((1 - ratio) * 100, 0), 100)}%` }}
                              />
                            </div>
                            <span className="printer-paper-bar-label">
                              <span>Paper</span>
                              <span style={{ color: isOutOfPaper ? '#ef4444' : ratio > 0.7 ? '#f59e0b' : '#22c55e', fontWeight: 800 }}>
                                {isOutOfPaper ? 'Out!' : `${left} sheets left`}
                              </span>
                            </span>
                          </div>
                          {isBusy && (
                            <div className="printer-pill-activity">
                              <div className="printer-printing-dots"><span /><span /><span /></div>
                              <span className="printer-pill-activity-text">Printing a user&apos;s job…</span>
                            </div>
                          )}
                          {isBusy && (
                            <p className="printer-pill-warning">This printer is busy. Please wait and try again.</p>
                          )}
                          {isOutOfPaper && (
                            <p className="printer-pill-warning">Out of paper — admin has been notified. Please try again later.</p>
                          )}
                          {!isOutOfPaper && !isOffline && !isErrorLike && totalSheetsNeeded > 0 && left < totalSheetsNeeded && (
                            <p className="printer-pill-warning" style={{ color: '#f59e0b', borderColor: 'rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.08)' }}>
                              ⚠ Only {left} sheet{left !== 1 ? 's' : ''} available — your job needs {totalSheetsNeeded}. Please reduce pages/copies, or the operator has been intimated and it will be refilled in 10–15 mins.
                            </p>
                          )}
                          {(isOffline || isErrorLike) && !isOutOfPaper && (
                            <p className="printer-pill-warning">Temporarily unavailable. Try a different printer.</p>
                          )}
                        </div>
                      </div>
                        <div className="printer-pill-right">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5,
                            background: statusLabel !== 'ONLINE' ? `${statusColor}18` : 'transparent',
                            border: statusLabel !== 'ONLINE' ? `1px solid ${statusColor}40` : 'none',
                            borderRadius: 4, padding: statusLabel !== 'ONLINE' ? '4px 8px' : '0',
                          }}>
                            <div
                              className={`printer-pill-status-dot${statusLabel === 'ONLINE' ? ' pulse-ring' : ''}`}
                              style={{ background: statusColor }}
                            />
                            <span style={{ fontSize: 11, fontWeight: 800, color: statusColor, letterSpacing: '0.05em' }}>{statusLabel}</span>
                          </div>
                          {!isUnavailable && <span className="badge">✓ Select</span>}
                        </div>
                    </div>
                  );
                })}
              </div>
            ))}

            {groupedPrinters.groups.length === 0 && groupedPrinters.favorites.length === 0 && !loading && (
              <div className="printer-pill printer-pill-empty" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <div className="printer-pill-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 16 }}>🖨️</span>
                  {search.trim().length > 0 ? 'No printers found' :
                    printers.length === 0 ? 'No printers available' : 'All printers unavailable'}
                </div>
                <div className="printer-pill-meta">
                  {search.trim().length > 0
                    ? `No printers match "${search.trim()}". Try a different keyword.`
                    : printers.length === 0
                      ? 'No printers are registered at this moment. Try again later.'
                      : 'All printers are offline, busy, or out of paper. Please try again later.'}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {kioskConfirmOpen && pendingPrinter && (
        <div className="modal-backdrop" onClick={() => setKioskConfirmOpen(false)} role="button" tabIndex={-1}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ position: 'relative' }}>
            <div className="modal-header" style={{ position: 'relative' }}>
              <div className="modal-header-accent" />
              <div style={{ fontWeight: 800 }}>Confirm kiosk</div>
              <div style={{ marginLeft: 'auto' }}>
                <button type="button" className="chip" style={{ fontSize: 12 }} onClick={() => setKioskConfirmOpen(false)}>Close</button>
              </div>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
                Please confirm you are physically at this printer kiosk before proceeding to payment.
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 14, color: 'var(--text)' }}>
                {pendingPrinter.name} ({pendingPrinter.printer_id})
              </div>

              {/* Pricing Comparison */}
              {printerPricing && printerPricing.has_custom_pricing && (
                <div style={{ background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)', borderRadius: 'var(--radius-md)', padding: '12px 14px', marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: '#16a34a', marginBottom: 8 }}>Special Offer - Custom Pricing</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>B/W Single-sided</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', textDecoration: 'line-through' }}>₹{printerPricing.centralized_pricing.bw_single_sided.toFixed(2)}</span>
                        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--accent)' }}>₹{(printerPricing.printer_pricing.bw_single_sided || printerPricing.centralized_pricing.bw_single_sided).toFixed(2)}</span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>B/W Double-sided</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', textDecoration: 'line-through' }}>₹3.50</span>
                        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--accent)' }}>₹{(printerPricing.printer_pricing.bw_double_sided || 3.5).toFixed(2)}</span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>Color Single-sided</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', textDecoration: 'line-through' }}>₹{printerPricing.centralized_pricing.color_single_sided.toFixed(2)}</span>
                        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--accent)' }}>₹{(printerPricing.printer_pricing.color_single_sided || printerPricing.centralized_pricing.color_single_sided).toFixed(2)}</span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>Color Double-sided</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', textDecoration: 'line-through' }}>₹10.00</span>
                        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--accent)' }}>₹{(printerPricing.printer_pricing.color_double_sided || 10).toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Price Summary */}
              <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px 14px', marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>Price Summary</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, color: 'var(--text)' }}>Total sheets: {totalSheetsNeeded}</span>
                  <span style={{ fontSize: 16, fontWeight: 900, color: 'var(--accent)' }}>₹{totalPriceNeeded.toFixed(2)}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="chip"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => { setKioskConfirmOpen(false); setPendingPrinter(null); }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-select-files"
                  style={{ flex: 1, opacity: loading ? 0.7 : 1 }}
                  onClick={() => void handleConfirmKiosk()}
                  disabled={loading}
                >
                  Proceed
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {paymentChoiceOpen && pendingPrinter && (
        <div className="modal-backdrop" onClick={() => setPaymentChoiceOpen(false)} role="button" tabIndex={-1}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ position: 'relative' }}>
            <div className="modal-header" style={{ position: 'relative' }}>
              <div className="modal-header-accent" />
              <div style={{ fontWeight: 800 }}>Choose payment method</div>
              <div style={{ marginLeft: 'auto' }}>
                <button type="button" className="chip" style={{ fontSize: 12 }} onClick={() => setPaymentChoiceOpen(false)}>Close</button>
              </div>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
                {pendingPrinter.name} ({pendingPrinter.printer_id})
              </div>
              {error && (
                <div style={{ fontSize: 13, color: '#ef4444', fontWeight: 600, marginBottom: 10 }}>{error}</div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  className="btn-select-files"
                  style={{ width: '100%', opacity: loading ? 0.7 : 1 }}
                  onClick={() => void handlePayWithRazorpay()}
                  disabled={loading}
                >
                  Pay with Razorpay
                </button>
                <button
                  type="button"
                  className="chip"
                  style={{ width: '100%', justifyContent: 'center', opacity: loading ? 0.7 : 1, padding: '12px 16px', borderRadius: 'var(--radius-md)' }}
                  onClick={() => void handlePayWithWallet()}
                  disabled={loading}
                >
                  Pay with Wallet
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PrintersPage;
