"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  heroTileHref,
  heroTileName,
  shownHeroTile,
  type HeroLaneTile,
  type HeroTile,
} from "@/components/hero-covers";

const HERO_ROTATE_MS = 5000;
const TILE_ORDER = [1, 2, 0] as const;
const LARGE_SIZES = "(max-width: 1023px) 56vw, 400px";
const SMALL_SIZES = "(max-width: 1023px) 38vw, 300px";

type Overlay = HeroLaneTile;
type Lanes = readonly [readonly Overlay[], readonly Overlay[], readonly Overlay[]];

const EMPTY_LANES: Lanes = [[], [], []];

function PauseGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <rect x="2" y="1" width="2.5" height="10" fill="currentColor" />
      <rect x="7.5" y="1" width="2.5" height="10" fill="currentColor" />
    </svg>
  );
}

function PlayGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 1.5v9l7-4.5-7-4.5z" fill="currentColor" />
    </svg>
  );
}

export function HeroCollage({
  starters,
  pool,
}: {
  starters: readonly [HeroTile, HeroTile, HeroTile];
  pool: readonly HeroTile[];
}) {
  const [lanes, setLanes] = useState<Lanes>(EMPTY_LANES);
  const [ready, setReady] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hover, setHover] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const shown = starters.map((starter, index) => shownHeroTile(starter, lanes[index])) as [
    HeroTile,
    HeroTile,
    HeroTile,
  ];
  const shownRef = useRef(shown);
  const lanesRef = useRef(lanes);
  const queueRef = useRef<HeroTile[] | null>(null);
  const stepRef = useRef(0);
  const canSpin = pool.some((tile) => !starters.some((starter) => starter.ma === tile.ma));
  const paused = userPaused || hover || focusWithin || hidden;
  const rotating = ready && !reduce && canSpin && !paused;

  useEffect(() => {
    shownRef.current = shown;
    lanesRef.current = lanes;
  });

  if (queueRef.current === null) {
    const visible = new Set(starters.map((tile) => tile.ma));
    queueRef.current = pool.filter((tile) => !visible.has(tile.ma));
  }

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setTimeout(() => {
      setReduce(media.matches);
      setReady(true);
      setHidden(document.hidden);
    }, 0);
    const onReduce = () => setReduce(media.matches);
    const onVisibility = () => setHidden(document.hidden);
    media.addEventListener("change", onReduce);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      media.removeEventListener("change", onReduce);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!ready || reduce || paused || !canSpin) {
      return;
    }
    let timer = 0;
    let cancelled = false;
    const targetIndex = () => TILE_ORDER[stepRef.current % TILE_ORDER.length];

    const preload = () => {
      const next = queueRef.current?.[0];
      if (!next) {
        return;
      }
      const tileIndex = targetIndex();
      setLanes((current) => {
        if (current[tileIndex].some((overlay) => overlay.ma === next.ma)) {
          return current;
        }
        const copy: [Overlay[], Overlay[], Overlay[]] = [[...current[0]], [...current[1]], [...current[2]]];
        copy[tileIndex] = [...copy[tileIndex], { ...next, armed: false, loaded: false }].slice(-2);
        return copy;
      });
    };

    const arm = () => {
      if (cancelled) {
        return;
      }
      const queue = queueRef.current;
      const next = queue?.[0];
      if (!queue || !next) {
        return;
      }
      const tileIndex = targetIndex();
      if (!lanesRef.current[tileIndex].some((overlay) => overlay.ma === next.ma && overlay.loaded)) {
        timer = window.setTimeout(arm, 250);
        return;
      }
      if (shownRef.current.some((tile, index) => tile.ma === next.ma && index !== tileIndex)) {
        queue.shift();
        queue.push(next);
        timer = window.setTimeout(arm, HERO_ROTATE_MS);
        return;
      }
      queue.shift();
      queue.push(shownRef.current[tileIndex]);
      stepRef.current += 1;
      setLanes((current) => {
        const copy: [Overlay[], Overlay[], Overlay[]] = [[...current[0]], [...current[1]], [...current[2]]];
        const list = copy[tileIndex].map((overlay) =>
          overlay.ma === next.ma ? { ...overlay, armed: true } : overlay,
        );
        copy[tileIndex] = list.some((overlay) => overlay.ma === next.ma)
          ? list
          : [...list, { ...next, armed: true, loaded: false }].slice(-2);
        return copy;
      });
      timer = window.setTimeout(() => {
        preload();
        timer = window.setTimeout(arm, HERO_ROTATE_MS);
      }, 0);
    };

    timer = window.setTimeout(() => {
      preload();
      timer = window.setTimeout(arm, HERO_ROTATE_MS);
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, reduce, paused, canSpin]);

  return (
    <div
      className="hero-collage relative grid h-[300px] grid-cols-[1.35fr_1fr] grid-rows-2 gap-2 lg:col-span-7 lg:h-[540px] lg:gap-4"
      data-hero-collage
      data-hero-rotating={rotating ? "true" : "false"}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") {
          setHover(true);
        }
      }}
      onPointerLeave={() => setHover(false)}
      onFocusCapture={(event) => {
        const target = event.target;
        setFocusWithin(target instanceof Element && target.closest("[data-hero-tile]") !== null);
      }}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
          setFocusWithin(false);
        }
      }}
    >
      {starters.map((starter, index) => {
        const current = shown[index];
        const large = index === 0;
        return (
          <Link
            key={starter.ma}
            href={heroTileHref(current)}
            aria-label={heroTileName(current)}
            data-hero-tile={index}
            data-hero-ma={current.ma}
            className={`group relative block overflow-hidden rounded-[var(--sc-photo-radius)] bg-blush touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--gold-deep)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--paper)]${large ? " row-span-2" : ""}`}
          >
            <span className="absolute inset-0">
              <Image
                src={starter.src}
                alt=""
                fill
                draggable={false}
                sizes={large ? LARGE_SIZES : SMALL_SIZES}
                priority={index === 0}
                fetchPriority={index === 0 ? "high" : "auto"}
                className="select-none object-cover object-center motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[var(--sc-ease)] motion-safe:pointer-fine:group-hover:scale-[1.03]"
              />
            </span>
            {lanes[index].map((overlay) => (
              <span
                key={overlay.ma}
                className={`pointer-events-none absolute inset-0 transition-opacity duration-[600ms] ease-[var(--sc-ease)] ${overlay.armed && overlay.loaded ? "opacity-100" : "opacity-0"}`}
                onTransitionEnd={(event) => {
                  if (
                    event.propertyName !== "opacity" ||
                    event.target !== event.currentTarget ||
                    !overlay.armed ||
                    !overlay.loaded
                  ) {
                    return;
                  }
                  setLanes((current) => {
                    const list = current[index];
                    const at = list.findIndex((item) => item.ma === overlay.ma);
                    if (at <= 0) {
                      return current;
                    }
                    const copy: [readonly Overlay[], readonly Overlay[], readonly Overlay[]] = [
                      current[0],
                      current[1],
                      current[2],
                    ];
                    copy[index] = list.slice(at);
                    return copy;
                  });
                }}
              >
                <Image
                  src={overlay.src}
                  alt=""
                  fill
                  draggable={false}
                  sizes={large ? LARGE_SIZES : SMALL_SIZES}
                  onLoad={() => {
                    setLanes((current) => {
                      const list = current[index];
                      if (!list.some((item) => item.ma === overlay.ma && !item.loaded)) {
                        return current;
                      }
                      const copy: [readonly Overlay[], readonly Overlay[], readonly Overlay[]] = [
                        current[0],
                        current[1],
                        current[2],
                      ];
                      copy[index] = list.map((item) => (item.ma === overlay.ma ? { ...item, loaded: true } : item));
                      return copy;
                    });
                  }}
                  className="select-none object-cover object-center motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[var(--sc-ease)] motion-safe:pointer-fine:group-hover:scale-[1.03]"
                />
              </span>
            ))}
            <span
              aria-hidden="true"
              data-hero-ma-label
              className="pointer-events-none absolute left-2 top-2 z-[1] rounded-full bg-paper/95 px-2 py-0.5 font-sans text-[0.6875rem] font-medium leading-4 tracking-[0.06em] text-ink ring-1 ring-inset ring-ink/10"
            >
              {current.ma}
            </span>
          </Link>
        );
      })}
      {ready && !reduce && canSpin ? (
        <button
          type="button"
          className="absolute bottom-2 right-2 z-10 inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-full bg-paper/95 text-ink ring-1 ring-inset ring-ink/10 before:absolute before:-inset-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--gold-deep)] focus-visible:ring-offset-1 focus-visible:ring-offset-[color:var(--paper)] motion-safe:transition-colors motion-safe:duration-200 motion-safe:ease-[var(--sc-ease)] hover:bg-paper"
          aria-label="Tạm dừng ảnh · Pause photos"
          aria-pressed={userPaused}
          onClick={() => {
            if (userPaused) {
              setHover(false);
            }
            setUserPaused(!userPaused);
          }}
        >
          {userPaused ? <PlayGlyph /> : <PauseGlyph />}
        </button>
      ) : null}
    </div>
  );
}
