import React, { useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '../lib/AuthContext';
import { BASE_URL } from '../lib/config';
import { ArrowLeft } from 'lucide-react';

const fetchWithTimeout = async (
  input: RequestInfo,
  init: RequestInit,
  timeoutMs = 60000,
): Promise<Response> => {
  const AC: typeof AbortController | undefined =
    typeof AbortController !== 'undefined' ? AbortController : undefined;

  if (!AC) {
    return fetch(input, init);
  }

  const controller = new AC();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
};

type LocalImage = {
  file: File;
  name: string;
  size: number;
  type: string;
  url: string;
};

type CanvasElement = {
  imageIndex: number;
  x: number; // 0..1 center X
  y: number; // 0..1 center Y
  width: number; // 0..1 relative width
  height: number; // 0..1 relative height
  rotation: number; // degrees
  crop: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

type CanvasPage = {
  id: string;
  elements: CanvasElement[];
};

type DragInfo = {
  imageIndex: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

const CanvasPage: React.FC = () => {
  const router = useRouter();
  const { token, logout } = useAuth();

  const [images, setImages] = useState<LocalImage[]>([]);
  const [pages, setPages] = useState<CanvasPage[]>([{ id: 'page-1', elements: [] }]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const [copies, setCopies] = useState('1');
  const [color, setColor] = useState(false);
  const [duplex, setDuplex] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobCreatedOpen, setJobCreatedOpen] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragInfoRef = useRef<DragInfo | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/').catch(() => { });
    }
  };

  const buildInitialPages = (imgs: LocalImage[]): CanvasPage[] => {
    if (imgs.length === 0) {
      return [{ id: 'page-1', elements: [] }];
    }

    const page: CanvasPage = { id: 'page-1', elements: [] };
    const cols = 2;
    const rows = Math.max(1, Math.ceil(imgs.length / cols));

    imgs.forEach((_, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const width = 0.45;
      const height = 0.45;
      const x = (col + 0.5) / cols;
      const y = (row + 0.5) / rows;

      page.elements.push({
        imageIndex: index,
        x,
        y,
        width,
        height,
        rotation: 0,
        crop: {
          x: 0,
          y: 0,
          width: 1,
          height: 1,
        },
      });
    });

    return [page];
  };

  const handleFileChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      setImages((prev) => {
        prev.forEach((img) => URL.revokeObjectURL(img.url));
        return [];
      });
      return;
    }

    const next: LocalImage[] = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (!file) continue;
      next.push({
        file,
        name: file.name,
        size: file.size,
        type: file.type || 'image/jpeg',
        url: URL.createObjectURL(file),
      });
    }

    setImages((prev) => {
      prev.forEach((img) => URL.revokeObjectURL(img.url));
      return next;
    });

    const initialPages = buildInitialPages(next);
    setPages(initialPages);
    setActivePageIndex(0);
    setSelectedImageIndex(next.length ? 0 : null);
  };

  const activePage = pages[activePageIndex] || pages[0];

  const updateActiveElement = (updater: (el: CanvasElement) => CanvasElement) => {
    if (selectedImageIndex == null) return;
    setPages((prev) =>
      prev.map((page, pageIndex) => {
        if (pageIndex !== activePageIndex) return page;
        return {
          ...page,
          elements: page.elements.map((el) =>
            el.imageIndex === selectedImageIndex ? updater(el) : el,
          ),
        };
      }),
    );
  };

  const nudgePosition = (dx: number, dy: number) => {
    updateActiveElement((el) => {
      const nx = Math.max(0, Math.min(1, el.x + dx));
      const ny = Math.max(0, Math.min(1, el.y + dy));
      return { ...el, x: nx, y: ny };
    });
  };

  const changeSize = (delta: number) => {
    updateActiveElement((el) => {
      const newWidth = Math.max(0.1, Math.min(1, el.width + delta));
      const newHeight = Math.max(0.1, Math.min(1, el.height + delta));
      return { ...el, width: newWidth, height: newHeight };
    });
  };

  const rotate = (deltaDeg: number) => {
    updateActiveElement((el) => {
      let rot = el.rotation + deltaDeg;
      if (rot > 360) rot -= 360;
      if (rot < -360) rot += 360;
      return { ...el, rotation: rot };
    });
  };

  const handleAddPage = () => {
    let newIndex = 0;
    setPages((prev) => {
      const newPage: CanvasPage = {
        id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        elements: [],
      };
      const next = [...prev, newPage];
      newIndex = next.length - 1;
      return next;
    });
    setActivePageIndex(newIndex);
    setSelectedImageIndex(null);
  };

  const handleDeletePage = () => {
    setPages((prevPages) => {
      if (prevPages.length <= 1) {
        return prevPages;
      }
      const newPages = prevPages.filter((_, index) => index !== activePageIndex);
      const newIndex = Math.max(0, activePageIndex - 1);
      setActivePageIndex(newIndex);
      setSelectedImageIndex(null);
      return newPages;
    });
  };

  const handleToggleImageOnPage = (imageIndex: number, pageIndex: number) => {
    setPages((prev) => {
      const next = prev.map((p) => ({ ...p, elements: [...p.elements] }));
      const page = next[pageIndex];
      if (!page) return next;

      const existsOnPage = page.elements.some((el) => el.imageIndex === imageIndex);
      if (existsOnPage) {
        page.elements = page.elements.filter((el) => el.imageIndex !== imageIndex);
      } else {
        page.elements.push({
          imageIndex,
          x: 0.5,
          y: 0.5,
          width: 0.6,
          height: 0.6,
          rotation: 0,
          crop: {
            x: 0,
            y: 0,
            width: 1,
            height: 1,
          },
        });
      }

      return next;
    });
    setSelectedImageIndex(imageIndex);
  };

  const handleElementMouseDown = (
    event: React.MouseEvent<HTMLDivElement>,
    imageIndex: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const page = pages[activePageIndex];
    if (!page || !canvasRef.current) return;
    const el = page.elements.find((e) => e.imageIndex === imageIndex);
    if (!el) return;

    dragInfoRef.current = {
      imageIndex,
      startX: event.clientX,
      startY: event.clientY,
      originX: el.x,
      originY: el.y,
    };
    setSelectedImageIndex(imageIndex);
  };

  const handleCanvasMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const info = dragInfoRef.current;
    if (!info || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = (event.clientX - info.startX) / rect.width;
    const dy = (event.clientY - info.startY) / rect.height;
    const newX = Math.max(0, Math.min(1, info.originX + dx));
    const newY = Math.max(0, Math.min(1, info.originY + dy));

    setPages((prev) =>
      prev.map((page, pageIndex) => {
        if (pageIndex !== activePageIndex) return page;
        return {
          ...page,
          elements: page.elements.map((el) =>
            el.imageIndex === info.imageIndex ? { ...el, x: newX, y: newY } : el,
          ),
        };
      }),
    );
  };

  const stopDragging = () => {
    dragInfoRef.current = null;
  };

  const handleCreateJob = async () => {
    if (!token || images.length === 0 || submitting) return;
    setError(null);

    let intCopies = parseInt(copies || '1', 10);
    if (Number.isNaN(intCopies) || intCopies < 1) {
      intCopies = 1;
    }

    try {
      const formData = new FormData();
      images.forEach((img) => {
        formData.append('files', img.file);
      });

      const layoutPages = pages.map((page) => ({
        elements: page.elements.map((el) => ({
          imageIndex: el.imageIndex,
          x: el.x,
          y: el.y,
          width: el.width,
          height: el.height,
          rotation: el.rotation,
          crop: el.crop,
        })),
      }));

      const layout = {
        filename: images[0]?.name || 'image_canvas_job.pdf',
        pages: layoutPages,
      };

      formData.append('layout', JSON.stringify(layout));

      const options = {
        copies: intCopies,
        color,
        duplex,
        page_range: null as string | null,
      };

      formData.append('options', JSON.stringify(options));

      setSubmitting(true);

      const response = await fetchWithTimeout(
        `${BASE_URL}/jobs/image-layout`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        },
        60000,
      );

      if (!response.ok) {
        const text = await response.text();
        try {
          const json = JSON.parse(text);
          const detail = json && typeof json.detail === 'string' ? json.detail : text;
          throw new Error(detail || `Create job failed with status ${response.status}`);
        } catch {
          throw new Error(text || `Create job failed with status ${response.status}`);
        }
      }

      setJobCreatedOpen(true);

      setImages((prev) => {
        prev.forEach((img) => URL.revokeObjectURL(img.url));
        return [];
      });
      setPages([{ id: 'page-1', elements: [] }]);
      setActivePageIndex(0);
      setSelectedImageIndex(null);
      setCopies('1');
      setColor(false);
      setDuplex(false);

    } catch (err: any) {
      const msg: string = err?.message ?? 'Failed to create image job';
      const lower = msg.toLowerCase();
      if (msg.includes('Could not validate credentials')) {
        await logout();
        setError('Your session has expired. Please log in again.');
      } else if (
        msg.includes('Network request failed') ||
        lower.includes('failed to fetch')
      ) {
        setError(
          'Network error while creating image job. Please check your connection and try again.',
        );
      } else if (lower.includes('aborted') || lower.includes('aborterror') || lower.includes('timeout')) {
        setError(
          'The request took too long and was cancelled. Please check your connection and try again.',
        );
      } else if (msg.includes('File too large') || msg.includes('Maximum allowed size')) {
        setError('One or more files are too large. Maximum allowed size is 64 MB each.');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-logo">IMAGE CANVAS</div>
        <div className="top-bar-right">
          <button type="button" className="back-icon-button" aria-label="Back" onClick={handleBack}>
            <ArrowLeft size={18} strokeWidth={2.4} />
          </button>
        </div>
      </header>

      <main className="main-scroll">
        <section className="hero-section">
          <span className="hero-kicker">Photo Print Job</span>
          <h1 className="hero-title">Arrange images,<br /><span className="hero-title-accent">print perfectly.</span></h1>
          <p className="hero-subtitle">Pick photos, place them on A4 pages, and send to a kiosk.</p>
        </section>

        <section className="activity-section">
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <div style={{ marginBottom: 12 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  display: 'block',
                  marginBottom: 8,
                }}
              >
                Select images
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="btn-select-files"
                style={{ marginBottom: 0 }}
                onClick={() => fileInputRef.current?.click()}
              >
                {images.length > 0 ? 'Change images' : 'Select images'}
              </button>
              {images.length > 0 && (
                <p style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  {images.length} image{images.length === 1 ? '' : 's'} selected
                </p>
              )}
            </div>

            {images.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                {images.map((img) => (
                  <div key={img.url} style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    <div
                      style={{
                        width: '100%',
                        paddingBottom: '100%',
                        position: 'relative',
                        borderRadius: 12,
                        overflow: 'hidden',
                        backgroundColor: 'rgba(107, 114, 128, 0.18)',
                      }}
                    >
                      <img
                        src={img.url}
                        alt={img.name}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {img.name}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <p style={{ marginTop: 4, fontSize: 13, color: '#ef4444', fontWeight: 600 }}>{error}</p>
            )}
          </div>
        </section>

        {images.length > 0 && activePage && (
          <section className="activity-section">
            <div className="live-card" style={{ borderRadius: 'var(--radius-md)' }}>
              <h2 className="section-title">Arrange on A4 page</h2>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginTop: 4,
                  marginBottom: 8,
                }}
              >
                {pages.map((page, index) => (
                  <button
                    key={page.id}
                    type="button"
                    className={
                      index === activePageIndex ? 'chip chip-primary' : 'chip'
                    }
                    onClick={() => {
                      setActivePageIndex(index);
                      setSelectedImageIndex(null);
                    }}
                  >
                    Page {index + 1}
                  </button>
                ))}
                <button
                  type="button"
                  className="chip"
                  onClick={handleAddPage}
                >
                  + Add page
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={handleDeletePage}
                  disabled={pages.length <= 1}
                  style={{
                    opacity: pages.length <= 1 ? 0.5 : 1,
                    cursor: pages.length <= 1 ? 'not-allowed' : 'pointer',
                  }}
                >
                  Delete page
                </button>
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                  marginTop: 8,
                  flexWrap: 'wrap',
                }}
              >
                <div
                  ref={canvasRef}
                  style={{
                    // A4 aspect ratio ~ 1 : 1.414 (width : height)
                    width: '100%',
                    maxWidth: 320,
                    aspectRatio: '2480 / 3508',
                    backgroundColor: 'var(--surface-solid)',
                    borderRadius: 12,
                    border: '1px solid var(--border)',
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseUp={stopDragging}
                  onMouseLeave={stopDragging}
                >
                  {activePage.elements.map((el, idx) => {
                    const img = images[el.imageIndex];
                    if (!img) return null;
                    const wPercent = el.width * 100;
                    const hPercent = el.height * 100;
                    const leftPercent = el.x * 100 - wPercent / 2;
                    const topPercent = el.y * 100 - hPercent / 2;
                    const isSelected = el.imageIndex === selectedImageIndex;
                    return (
                      <div
                        key={`${el.imageIndex}-${idx}`}
                        onMouseDown={(ev) => handleElementMouseDown(ev, el.imageIndex)}
                        style={{
                          position: 'absolute',
                          width: `${wPercent}%`,
                          height: `${hPercent}%`,
                          left: `${leftPercent}%`,
                          top: `${topPercent}%`,
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: isSelected ? `2px solid var(--accent)` : '1px solid transparent',
                          boxShadow: isSelected ? `0 0 0 1px var(--accent)` : undefined,
                          cursor: 'grab',
                          backgroundColor: 'transparent',
                          transform: `rotate(${el.rotation}deg)`,
                          transformOrigin: 'center center',
                        }}
                      >
                        <img
                          src={img.url}
                          alt={img.name}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'contain',
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                {selectedImageIndex != null && (
                  <div className="canvas-control-panel">
                    {/* Move */}
                    <div className="canvas-control-group">
                      <span className="canvas-control-label">Move</span>
                      <div className="canvas-dpad">
                        <div />
                        <button type="button" className="canvas-dpad-btn" onClick={() => nudgePosition(0, -0.05)}>↑</button>
                        <div />
                        <button type="button" className="canvas-dpad-btn" onClick={() => nudgePosition(-0.05, 0)}>←</button>
                        <div className="canvas-dpad-center" />
                        <button type="button" className="canvas-dpad-btn" onClick={() => nudgePosition(0.05, 0)}>→</button>
                        <div />
                        <button type="button" className="canvas-dpad-btn" onClick={() => nudgePosition(0, 0.05)}>↓</button>
                        <div />
                      </div>
                    </div>
                    {/* Zoom */}
                    <div className="canvas-control-group">
                      <span className="canvas-control-label">Zoom</span>
                      <div className="canvas-control-row">
                        <button type="button" className="canvas-ctrl-btn" style={{ fontSize: 18 }} onClick={() => changeSize(-0.05)}>−</button>
                        <button type="button" className="canvas-ctrl-btn" style={{ fontSize: 18 }} onClick={() => changeSize(0.05)}>+</button>
                      </div>
                    </div>
                    {/* Rotate */}
                    <div className="canvas-control-group">
                      <span className="canvas-control-label">Rotate</span>
                      <div className="canvas-control-row">
                        <button type="button" className="canvas-ctrl-btn" style={{ fontSize: 12 }} onClick={() => rotate(-15)}>−15°</button>
                        <button type="button" className="canvas-ctrl-btn" style={{ fontSize: 12 }} onClick={() => rotate(15)}>+15°</button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {images.length > 0 && activePage && (
          <section className="activity-section">
            <div className="live-card" style={{ borderRadius: 'var(--radius-md)' }}>
              <h2 className="section-title">Assign images to pages</h2>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginTop: 8,
                }}
              >
                {images.map((img, index) => {
                  const isOnPage = !!activePage.elements.some(
                    (el) => el.imageIndex === index,
                  );
                  return (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => handleToggleImageOnPage(index, activePageIndex)}
                      style={{
                        border: isOnPage ? `2px solid var(--accent)` : '1px solid var(--border)',
                        borderRadius: 'var(--radius-sm)',
                        padding: 4,
                        backgroundColor: 'var(--surface)',
                        cursor: 'pointer',
                        width: 80,
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          paddingBottom: '100%',
                          position: 'relative',
                          borderRadius: 8,
                          overflow: 'hidden',
                          backgroundColor: 'var(--bg-muted)',
                        }}
                      >
                        <img
                          src={img.url}
                          alt={img.name}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                          }}
                        />
                      </div>
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        Image {index + 1}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        <section className="activity-section">
          <div className="live-card" style={{ borderRadius: 'var(--radius-md)' }}>
            <h2 className="section-title">Print options</h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              <div>
                <label
                  style={{
                    fontSize: 11, fontWeight: 700, letterSpacing: '0.06em',
                    textTransform: 'uppercase', color: 'var(--text-muted)',
                    display: 'block', marginBottom: 6,
                  }}
                >
                  Copies
                </label>
                <input
                  type="number"
                  min={1}
                  value={copies}
                  onChange={(e) => setCopies(e.target.value)}
                  className="auth-input"
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label
                  style={{
                    fontSize: 11, fontWeight: 700, letterSpacing: '0.06em',
                    textTransform: 'uppercase', color: 'var(--text-muted)',
                    display: 'block', marginBottom: 6,
                  }}
                >
                  Color
                </label>
                <button
                  type="button"
                  onClick={() => setColor((v) => !v)}
                  className="chip"
                  style={{
                    width: '100%', justifyContent: 'center',
                    background: color ? 'var(--accent)' : undefined,
                    color: color ? '#ffffff' : undefined,
                    borderColor: color ? 'transparent' : undefined,
                  }}
                >
                  {color ? 'Color ✓' : 'B/W'}
                </button>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    fontSize: 11, fontWeight: 700, letterSpacing: '0.06em',
                    textTransform: 'uppercase', color: 'var(--text-muted)',
                    display: 'block', marginBottom: 6,
                  }}
                >
                  Duplex
                </label>
                <button
                  type="button"
                  onClick={() => setDuplex((v) => !v)}
                  className="chip"
                  style={{
                    justifyContent: 'center',
                    background: duplex ? 'var(--text)' : undefined,
                    color: duplex ? 'var(--surface)' : undefined,
                    borderColor: duplex ? 'transparent' : undefined,
                  }}
                >
                  {duplex ? 'Double-sided ✓' : 'Single-sided'}
                </button>
              </div>
            </div>

            <button
              type="button"
              className="btn-select-files"
              style={{
                width: '100%',
                marginTop: 16,
                background: 'var(--accent)',
                opacity: (submitting || images.length === 0) ? 0.6 : 1,
              }}
              onClick={handleCreateJob}
              disabled={submitting || images.length === 0}
            >
              {submitting ? 'Creating job…' : '✓ Confirm & Create Job'}
            </button>
          </div>
        </section>
      </main>

      {jobCreatedOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setJobCreatedOpen(false)}
          role="button"
          tabIndex={-1}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ position: 'relative' }}
          >
            {/* Confetti */}
            <div className="confetti" aria-hidden="true">
              {Array.from({ length: 18 }).map((_, i) => {
                const left = `${(i / 18) * 100}%`;
                const delay = `${(i % 6) * 30}ms`;
                const colors = ['#22c55e', 'var(--accent)', '#f97316', '#a78bfa', '#facc15'];
                return <span key={i} style={{ left, background: colors[i % colors.length], animationDelay: delay }} />;
              })}
            </div>

            {/* Success card body */}
            <div className="modal-body" style={{ paddingTop: 28 }}>
              <div className="job-success-card" style={{ padding: '28px 20px 20px', marginBottom: 14 }}>
                <div className="job-success-icon">✓</div>
                <p className="job-success-title">Images Queued!</p>
                <p className="job-success-sub">Your photo layout is uploaded and ready to print at any kiosk.</p>
                <div className="job-success-stats">
                  <div className="job-success-stat">
                    <span className="job-success-stat-value">{images.length === 0 ? pages.reduce((s, p) => s + p.elements.length, 0) : images.length}</span>
                    <span className="job-success-stat-label">Photos</span>
                  </div>
                  <div className="job-success-stat">
                    <span className="job-success-stat-value">{pages.length}</span>
                    <span className="job-success-stat-label">Pages</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn-select-files"
                style={{ width: '100%' }}
                onClick={() => { setJobCreatedOpen(false); router.push('/').catch(() => { }); }}
              >
                Go to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default CanvasPage;
