"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Scroll-driven hero: the section is taller than the screen and its panel sticks under the header,
 * so scrolling through it scrubs the video from start to end (and back when scrolling up).
 * Smooth seeking needs frequent keyframes (the current file has one every 4 frames).
 * Reduced motion: normal-height hero with the still photo (children) and no video.
 */
export function ScrollHero({ video, poster, children }: { video: string; poster?: string; children: ReactNode }) {
  const trackRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    const v = videoRef.current;
    if (!track || !v) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    v.muted = true;
    v.pause();
    // iOS Safari only seeks reliably after the element has been played once.
    v.play()
      .then(() => v.pause())
      .catch(() => {});

    let raf = 0;
    let visible = false;
    let shown = 0;

    const progress = () => {
      const rect = track.getBoundingClientRect();
      const distance = rect.height - window.innerHeight;
      if (distance <= 0) return 0;
      return Math.min(1, Math.max(0, -rect.top / distance));
    };

    const tick = () => {
      raf = 0;
      const duration = v.duration;
      if (Number.isFinite(duration) && duration > 0) {
        const target = progress() * (duration - 0.05);
        // Ease toward the target so wheel steps don't look jumpy.
        shown += (target - shown) * 0.18;
        if (Math.abs(target - shown) < 0.002) shown = target;
        if (!v.seeking && Math.abs(v.currentTime - shown) > 0.01) v.currentTime = shown;
        if (shown !== target) raf = requestAnimationFrame(tick);
      }
    };
    const schedule = () => {
      if (visible && !raf) raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      schedule();
    });
    io.observe(track);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    v.addEventListener("loadedmetadata", schedule);
    v.addEventListener("seeked", schedule);

    return () => {
      io.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      v.removeEventListener("loadedmetadata", schedule);
      v.removeEventListener("seeked", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section ref={trackRef} className="relative h-[240svh] bg-muted motion-reduce:h-auto">
      <div className="sticky top-24 isolate h-[calc(100svh-6rem)] min-h-[32rem] overflow-hidden">
        {/* next/image fill needs a relative/absolute parent; sticky alone triggers a warning. */}
        <div className="relative flex h-full items-end">
          <video
            ref={videoRef}
            src={video}
            poster={poster}
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            className="absolute inset-0 -z-10 h-full w-full object-cover object-[70%_center] motion-reduce:hidden"
          />
          {children}
        </div>
      </div>
    </section>
  );
}
