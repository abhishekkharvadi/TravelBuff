import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

function hashEntityId(str) {
  const s = String(str || 'cover');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function preloadAndDecode(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(false);
    const img = new Image();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(true)).catch(() => finish(true));
      } else {
        finish(true);
      }
    };
    img.onerror = () => finish(false);
    img.src = url;
  });
}

/**
 * TravelBuff v8.0.0 — Option 1 Locked Cover Slideshow
 * Dual-Layer GPU Crossfade (900ms) + Subtle Ken Burns Drift (scale 1.0 -> 1.05).
 *
 * Features:
 * - Zero DOM remounting: 2 persistent <img> slots with opaque base layer underneath (1.00 combined alpha, zero dark dip or scale snap-back)
 * - Preloads + decodes incoming photo via img.decode() + double-rAF frame staging before crossfading
 * - Content-stable image list memoization so unrelated parent re-renders never reset timers
 * - Card-level hover/focus pause (binds to enclosing card so crossing badge/text overlays never flaps hover state)
 * - Deterministic per-card stagger (4.8s–6.8s cycle + 0–2.2s initial offset)
 * - Automatically pauses off-screen (IntersectionObserver), background tab (visibilitychange), and respects prefers-reduced-motion
 */
export default function AnimatedCoverSlideshow({
  entityId = 'cover',
  images = [],
  fallbackSrc = null,
  fallbackGradient = null,
  alt = 'Cover',
  disabled = false,
  controlsPosition = 'top-left',
  onBrokenUrl = null,
  onAllBroken = null
}) {
  const containerRef = useRef(null);
  const onBrokenUrlRef = useRef(onBrokenUrl);
  const onAllBrokenRef = useRef(onAllBroken);
  onBrokenUrlRef.current = onBrokenUrl;
  onAllBrokenRef.current = onAllBroken;

  const [failedSet, setFailedSet] = useState(() => new Set());
  const [isVisible, setIsVisible] = useState(true);
  const [isTabVisible, setIsTabVisible] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true
  );
  const [isHovered, setIsHovered] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.dataset.modalOpen === 'true' : false
  );
  const [userPaused, setUserPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  // Stabilize images by content value so new array references from parent re-renders never reset timers
  const rawImagesKey = Array.isArray(images)
    ? images.filter((u) => typeof u === 'string' && u.trim()).join('\n')
    : '';

  const normalizedImages = useMemo(() => {
    const clean = [];
    const seen = new Set();
    if (rawImagesKey) {
      for (const url of rawImagesKey.split('\n')) {
        if (!seen.has(url)) {
          seen.add(url);
          clean.push(url);
        }
      }
    }
    return clean;
  }, [rawImagesKey]);

  const validImages = useMemo(
    () => normalizedImages.filter((url) => !failedSet.has(url)),
    [normalizedImages, failedSet]
  );

  // Dual persistent layer state:
  // Each slot has phase: 'active' (top, opacity 1, z-index 2) | 'base' (underneath, opacity 1, z-index 1) | 'staging' (top, opacity 0, z-index 2, transition: none)
  const [activeSlot, setActiveSlot] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [slotUrls, setSlotUrls] = useState(() => [validImages[0] || fallbackSrc || '', '']);
  const [slotPhases, setSlotPhases] = useState(['active', 'staging']);
  const indexRef = useRef(0);
  const activeSlotRef = useRef(0);
  const notifiedAllBrokenKeyRef = useRef('');

  // Sync active image when validImages initializes or current active URL disappears/fails
  useEffect(() => {
    const first = validImages[0] || fallbackSrc || '';
    if (!first) {
      if (validImages.length === 0 && normalizedImages.length > 0 && notifiedAllBrokenKeyRef.current !== rawImagesKey) {
        notifiedAllBrokenKeyRef.current = rawImagesKey;
        if (onAllBrokenRef.current) onAllBrokenRef.current();
      }
      setSlotUrls(['', '']);
      return;
    }

    setSlotUrls((prev) => {
      const curSlot = activeSlotRef.current;
      const curUrl = prev[curSlot];
      if (curUrl && (validImages.includes(curUrl) || curUrl === fallbackSrc)) {
        return prev;
      }
      indexRef.current = 0;
      setActiveIndex(0);
      const next = [...prev];
      next[curSlot] = first;
      return next;
    });
  }, [validImages, normalizedImages.length, rawImagesKey, fallbackSrc]);

  // Listen to prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  // Track viewport visibility via IntersectionObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setIsVisible(entries[0].isIntersecting);
      },
      { threshold: 0.05, rootMargin: '40px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Bind hover/focus pause to the enclosing card (prevents hover flapping when crossing sibling badge/text overlays)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const host = el.closest('.trip-poster-card, .trip-spotlight-media, .tb-spotlight-card, .card') || el;
    const onEnter = () => setIsHovered(true);
    const onLeave = () => setIsHovered(false);
    const onFocusIn = () => setIsHovered(true);
    const onFocusOut = (e) => {
      if (!host.contains(e.relatedTarget)) {
        setIsHovered(false);
      }
    };
    host.addEventListener('mouseenter', onEnter);
    host.addEventListener('mouseleave', onLeave);
    host.addEventListener('focusin', onFocusIn);
    host.addEventListener('focusout', onFocusOut);
    return () => {
      host.removeEventListener('mouseenter', onEnter);
      host.removeEventListener('mouseleave', onLeave);
      host.removeEventListener('focusin', onFocusIn);
      host.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // Track browser tab visibility & global open modals (pause background animations while modals are open)
  useEffect(() => {
    const onVis = () => setIsTabVisible(document.visibilityState !== 'hidden');
    const onModalToggle = (e) => {
      const open = e?.detail?.open ?? (document.documentElement.dataset.modalOpen === 'true');
      setIsModalOpen(Boolean(open));
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('tb_modal_open_changed', onModalToggle);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('tb_modal_open_changed', onModalToggle);
    };
  }, []);

  const canAnimate =
    !disabled &&
    !prefersReducedMotion &&
    !userPaused &&
    !isHovered &&
    !isModalOpen &&
    isVisible &&
    isTabVisible &&
    validImages.length > 1;

  // Deterministic per-card cycle interval (4.8s – 6.8s) and initial stagger (0 – 2.2s)
  const { cycleMs, initialDelayMs } = useMemo(() => {
    const h = hashEntityId(entityId);
    return {
      cycleMs: 4800 + (h % 2001),
      initialDelayMs: (h >>> 4) % 2201
    };
  }, [entityId]);

  useEffect(() => {
    if (!canAnimate) return undefined;
    let cancelled = false;
    let timerId = null;
    let raf1 = null;
    let raf2 = null;

    const scheduleNext = (delay) => {
      timerId = setTimeout(async () => {
        if (cancelled) return;
        const len = validImages.length;
        if (len <= 1) return;

        // Try advancing up to len times to skip any broken URL silently
        let targetIdx = (indexRef.current + 1) % len;
        let loadedUrl = null;
        for (let attempt = 0; attempt < len; attempt++) {
          const candUrl = validImages[targetIdx];
          const ok = await preloadAndDecode(candUrl);
          if (cancelled) return;
          if (ok) {
            loadedUrl = candUrl;
            break;
          }
          // Mark broken silently
          if (onBrokenUrlRef.current) onBrokenUrlRef.current(candUrl);
          setFailedSet((prev) => {
            if (prev.has(candUrl)) return prev;
            const next = new Set(prev);
            next.add(candUrl);
            return next;
          });
          targetIdx = (targetIdx + 1) % len;
        }

        if (loadedUrl && !cancelled) {
          const curSlot = activeSlotRef.current;
          const nextSlot = curSlot === 0 ? 1 : 0;

          // Step 1: Move outgoing slot to solid opaque 'base' layer (retains its Ken Burns transform!)
          // and stage incoming slot at opacity 0 on top (z-index 2, transition: none) without remounting DOM
          setSlotUrls((prev) => {
            const copy = [...prev];
            copy[nextSlot] = loadedUrl;
            return copy;
          });
          setSlotPhases(() => {
            const nextPhases = ['staging', 'staging'];
            nextPhases[curSlot] = 'base';
            nextPhases[nextSlot] = 'staging';
            return nextPhases;
          });

          // Step 2: Double-rAF guarantees browser paints the staged opacity:0 starting frame before crossfading
          raf1 = requestAnimationFrame(() => {
            if (cancelled) return;
            raf2 = requestAnimationFrame(() => {
              if (cancelled) return;
              activeSlotRef.current = nextSlot;
              indexRef.current = targetIdx;
              setActiveSlot(nextSlot);
              setActiveIndex(targetIdx);
              setSlotPhases(() => {
                const nextPhases = ['base', 'base'];
                nextPhases[curSlot] = 'base';
                nextPhases[nextSlot] = 'active';
                return nextPhases;
              });
            });
          });
        }

        if (!cancelled) scheduleNext(cycleMs);
      }, delay);
    };

    scheduleNext(cycleMs + initialDelayMs);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [canAnimate, validImages, cycleMs, initialDelayMs]);

  const handleImgError = (url) => {
    if (!url || (fallbackSrc && url === fallbackSrc)) return;
    if (onBrokenUrlRef.current) onBrokenUrlRef.current(url);
    setFailedSet((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const hasAnyImage = Boolean(slotUrls[0] || slotUrls[1]);
  const showMultiDots = !disabled && validImages.length > 1;
  const dotCount = Math.min(5, validImages.length);
  const activeDot = validImages.length > 0 ? activeIndex % dotCount : 0;
  const kbEnabled = validImages.length > 1 && !disabled && !prefersReducedMotion;
  const posClass = controlsPosition === 'bottom-right'
    ? 'is-bottom-right'
    : controlsPosition === 'top-right-inset'
      ? 'is-top-right-inset'
      : 'is-top-left';

  return (
    <div
      ref={containerRef}
      className={`tb-cover-slideshow ${canAnimate ? 'is-animating' : ''} ${prefersReducedMotion ? 'is-reduced-motion' : ''}`}
      style={fallbackGradient ? { background: fallbackGradient } : undefined}
    >
      {hasAnyImage ? (
        [0, 1].map((slot) => {
          const src = slotUrls[slot];
          if (!src) return null;
          const phase = slotPhases[slot];
          const isCurrent = activeSlot === slot;
          return (
            <img
              key={slot}
              src={src}
              alt={isCurrent ? alt : ''}
              aria-hidden={!isCurrent}
              loading="eager"
              decoding="async"
              className={`tb-cover-slide-img is-${phase} ${kbEnabled ? 'has-ken-burns' : ''}`}
              style={{ '--kb-duration': `${Math.round((cycleMs + 1400) / 100) / 10}s` }}
              onError={() => handleImgError(src)}
            />
          );
        })
      ) : fallbackGradient ? (
        <div className="tb-cover-slide-fallback" style={{ background: fallbackGradient }} aria-hidden="true" />
      ) : null}

      {/* Subtle multi-photo indicator dots + WCAG 2.2.2 Pause/Play control */}
      {showMultiDots && (
        <div className={`tb-cover-dots-wrap ${posClass}`}>
          <div className="tb-cover-dots" aria-hidden="true">
            {Array.from({ length: dotCount }).map((_, i) => (
              <span key={i} className={`tb-cover-dot ${i === activeDot ? 'is-active' : ''}`} />
            ))}
          </div>
          {!prefersReducedMotion && (
            <button
              type="button"
              className="tb-cover-pause-btn"
              onClick={(e) => {
                e.stopPropagation();
                setUserPaused((p) => !p);
              }}
              aria-label={userPaused ? 'Play cover photo slideshow' : 'Pause cover photo slideshow'}
              title={userPaused ? 'Play slideshow' : 'Pause slideshow'}
            >
              {userPaused ? <Play size={10} /> : <Pause size={10} />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
