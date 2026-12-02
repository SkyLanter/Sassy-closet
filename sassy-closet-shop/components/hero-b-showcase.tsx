"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from "react";
import { HeroBCta } from "@/components/hero-b-cta";
import {
  HERO_B_HEADLINE_EN,
  HERO_B_HEADLINE_VN,
  HERO_B_INTERVAL_MS,
  heroBAutoRotates,
  heroBIndexLabel,
  heroBLiveMode,
  heroBNextLive,
  type HeroBCover,
} from "@/components/hero-b-motion";
import { shouldOptimizeImage } from "@/lib/image-hosts";

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const readReducedMotion = () => window.matchMedia(REDUCE_QUERY).matches;

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const readTabHidden = () => document.visibilityState === "hidden";
const serverFalse = () => false;

/** Phone: full width (capped 36rem). Tablet: 22rem column. Desktop: 30rem column. */
const FRAME_SIZES = "(max-width: 767px) 100vw, (max-width: 1023px) 352px, 480px";

function PauseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
      <rect x="3.5" y="2.5" width="3" height="11" rx="0.75" />
      <rect x="9.5" y="2.5" width="3" height="11" rx="0.75" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
      <path d="M4.5 2.75v10.5a.75.75 0 0 0 1.14.64l8.4-5.25a.75.75 0 0 0 0-1.28l-8.4-5.25a.75.75 0 0 0-1.14.64Z" />
    </svg>
  );
}

/**
 * Home hero B: one reserved 4:5 showcase frame that cross-fades through live covers,
 * a slim index rail under it, and one headline + one CTA.
 */
export function HeroShowcaseClient({ covers }: { covers: HeroBCover[] }) {
  const count = covers.length;
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, serverFalse);
  const tabHidden = useSyncExternalStore(subscribeVisibility, readTabHidden, serverFalse);
  const [index, setIndex] = useState(0);
  const [pending, setPending] = useState<number | null>(null);
  // Layers only ever get added, so the first (LCP) image is never unmounted.
  const [mounted, setMounted] = useState<number[]>([0]);
  const [ready, setReady] = useState<number[]>([]);
  // Covers that failed to load are skipped, so one broken photo never stalls the rotation.
  const [failed, setFailed] = useState<number[]>([]);
  const [userPaused, setUserPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);

  const rotating = heroBAutoRotates({ count, reducedMotion, userPaused, hovering, focusWithin, tabHidden });

  const mount = useCallback((slide: number) => {
    setMounted((list) => (list.includes(slide) ? list : [...list, slide]));
  }, []);

  // Warm only the cover after the one on screen, once that one has loaded (never all at once).
  const warmAfter = useCallback(
    (slide: number) => {
      if (!reducedMotion && count > 1) {
        mount(heroBNextLive(slide, count, failed));
      }
    },
    [count, failed, mount, reducedMotion],
  );

  const goTo = useCallback(
    (slide: number) => {
      if (slide === index || failed.includes(slide)) {
        setPending(null);
        return;
      }
      mount(slide);
      if (ready.includes(slide)) {
        setPending(null);
        setIndex(slide);
        warmAfter(slide);
      } else {
        // Hold the current photo until the next one has decoded, so the frame never blanks.
        setPending(slide);
      }
    },
    [failed, index, mount, ready, warmAfter],
  );

  // A timer-driven slide that finishes loading after hover/focus/pause must not swap in.
  const rotatingRef = useRef(rotating);
  const autoPendingRef = useRef(false);
  useEffect(() => {
    rotatingRef.current = rotating;
  }, [rotating]);

  const onLayerLoad = (slide: number) => {
    setReady((list) => (list.includes(slide) ? list : [...list, slide]));
    if (pending === slide && autoPendingRef.current && !rotatingRef.current) {
      setPending(null);
    } else if (pending === slide) {
      setPending(null);
      setIndex(slide);
      warmAfter(slide);
    } else if (slide === index) {
      warmAfter(slide);
    }
  };

  const onLayerError = (slide: number) => {
    setFailed((list) => (list.includes(slide) ? list : [...list, slide]));
    if (pending === slide) {
      setPending(null);
    }
  };

  // The timer restarts when the slide, the hold state, or the failed set changes, not on each load.
  const goToRef = useRef(goTo);
  useEffect(() => {
    goToRef.current = goTo;
  }, [goTo]);

  useEffect(() => {
    if (!rotating) {
      return;
    }
    const next = heroBNextLive(index, count, failed);
    if (next === index) {
      return;
    }
    const timer = window.setTimeout(() => {
      autoPendingRef.current = true;
      goToRef.current(next);
    }, HERO_B_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [count, failed, index, rotating]);

  // Keyboard focus on the frame or the index hairlines holds the slide. Focus on the
  // pause/play toggle does not, so pressing Play actually resumes.
  const holdsFocus = (node: EventTarget | null) =>
    node instanceof Element && !node.closest(".hero-b-pause");
  const onStageFocus = (event: FocusEvent<HTMLElement>) => {
    setFocusWithin(holdsFocus(event.target));
  };
  const onStageBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget as Node | null;
    if (!next || !event.currentTarget.contains(next) || !holdsFocus(next)) {
      setFocusWithin(false);
    }
  };

  const current = covers[index];
  const showControls = count > 1;

  return (
    <section aria-labelledby="hero-b-title" className="hero-b ky-gutter">
      <div className="hero-b-inner">
        <div className="hero-b-copy">
          <h2 id="hero-b-title" className="hero-b-title font-display">
            <span lang="vi" className="hero-b-title-vi">
              {HERO_B_HEADLINE_VN}
            </span>
            <span lang="en" className="hero-b-title-en">
              {HERO_B_HEADLINE_EN}
            </span>
          </h2>
          <HeroBCta />
        </div>

        {current ? (
          <div className="hero-b-stage" onFocus={onStageFocus} onBlur={onStageBlur}>
            <Link
              href={`/m/${current.ma}`}
              prefetch={false}
              aria-label={current.alt}
              className="hero-b-frame touch-manipulation"
              onMouseEnter={() => setHovering(true)}
              onMouseLeave={() => setHovering(false)}
            >
              <span className="hero-b-slides" aria-live={heroBLiveMode(rotating)} aria-atomic="true">
                {mounted.map((slide) => {
                  const cover = covers[slide];
                  if (!cover) {
                    return null;
                  }
                  const active = slide === index;
                  return (
                    <span key={cover.src} className="hero-b-slide" data-active={active} aria-hidden={!active}>
                      <Image
                        src={cover.src}
                        alt={active ? cover.alt : ""}
                        fill
                        sizes={FRAME_SIZES}
                        preload={slide === 0}
                        fetchPriority={slide === 0 ? "high" : "low"}
                        loading={slide === 0 ? undefined : "lazy"}
                        unoptimized={!shouldOptimizeImage(cover.src)}
                        draggable={false}
                        className="hero-b-photo select-none"
                        onLoad={() => onLayerLoad(slide)}
                        onError={() => onLayerError(slide)}
                      />
                    </span>
                  );
                })}
                {showControls ? (
                  <span className="sr-only">{heroBIndexLabel(index, count)}</span>
                ) : null}
              </span>
            </Link>

            {showControls ? (
              <div className="hero-b-rail">
                <span className="hero-b-index" aria-hidden="true">
                  {heroBIndexLabel(index, count)}
                </span>
                <div className="hero-b-steps" role="group" aria-label="Chọn ảnh · Choose photo">
                  {covers.map((cover, slide) => (
                    <button
                      key={cover.src}
                      type="button"
                      className="hero-b-step"
                      data-active={slide === index}
                      aria-current={slide === index ? "true" : undefined}
                      aria-label={`Ảnh ${slide + 1} · Photo ${slide + 1}`}
                      onClick={() => {
                        autoPendingRef.current = false;
                        goTo(slide);
                      }}
                    >
                      <span aria-hidden="true" className="hero-b-step-line" />
                    </button>
                  ))}
                </div>
                {reducedMotion ? null : (
                  <button
                    type="button"
                    className="hero-b-pause"
                    aria-pressed={userPaused}
                    aria-label="Tạm dừng ảnh · Pause photos"
                    onClick={() => setUserPaused((paused) => !paused)}
                  >
                    {userPaused ? <PlayIcon /> : <PauseIcon />}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
