import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "./ui";

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

export function useInView<T extends HTMLElement>(threshold = 0.18) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);

  return { ref, inView };
}

/** Headline that rises out of a clipping mask once it scrolls into view. */
export function Mask({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const { ref, inView } = useInView<HTMLSpanElement>(0.3);
  return (
    <span
      ref={ref}
      className={cx("mask", inView && "is-in", className)}
      style={{ "--mask-delay": `${delay}ms` } as CSSProperties}
    >
      <span className="mask-inner">{children}</span>
    </span>
  );
}

/** Hairline that draws itself in, replacing the static eyebrow rule. */
export function Hairline({ tone = "accent", className }: { tone?: "accent" | "mint"; className?: string }) {
  const { ref, inView } = useInView<HTMLSpanElement>(0.4);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cx("hairline", tone === "mint" && "hairline-mint", inView && "is-in", className)}
    />
  );
}

/**
 * Scroll-linked drift. Moves slowly against the page so engraved art feels
 * layered, not pinned. Static when reduced motion is requested.
 */
export function Parallax({
  children,
  className,
  distance = 26,
  rotate = 0,
  base = "",
}: {
  children: ReactNode;
  className?: string;
  distance?: number;
  rotate?: number;
  base?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const progress = Math.max(
        -1,
        Math.min(1, (rect.top + rect.height / 2 - window.innerHeight / 2) / Math.max(window.innerHeight, 1)),
      );
      const shift = (-progress * distance).toFixed(2);
      const spin = rotate ? ` rotate(${(progress * rotate).toFixed(2)}deg)` : "";
      el.style.transform = `translate3d(0, ${shift}px, 0) ${base}${spin}`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [distance, rotate, base, reduced]);

  return (
    <div ref={ref} className={className} style={{ willChange: "transform" }}>
      {children}
    </div>
  );
}

/**
 * Progress of an element through the viewport, 0 → 1, sampled on scroll.
 * Used to drive pinned sections without a scroll library.
 */
export function useSectionProgress<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [progress, setProgress] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      if (travel <= 0) {
        setProgress(rect.top < 0 ? 1 : 0);
        return;
      }
      setProgress(Math.min(1, Math.max(0, -rect.top / travel)));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return { ref, progress: reduced ? 0.5 : progress };
}

/** Maps a section progress range to a 0 → 1 value for one step. */
export function stage(progress: number, index: number, total: number) {
  const span = 1 / total;
  const start = index * span;
  return Math.min(1, Math.max(0, (progress - start) / span - 0.12));
}
