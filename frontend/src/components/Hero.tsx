import { useEffect, useRef } from "react";
import { AppWindow } from "./AppWindow";
import { Cta } from "./ui";
import { useReducedMotion } from "./motion";

/**
 * A whisper of pointer parallax: the product window leans a degree or two
 * toward the cursor. Bounded, springless, and off under reduced motion.
 */
function usePointerTilt<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let frame = 0;
    let target = { x: 0, y: 0 };
    let current = { x: 0, y: 0 };

    const render = () => {
      frame = 0;
      current.x += (target.x - current.x) * 0.08;
      current.y += (target.y - current.y) * 0.08;
      el.style.transform = `rotateX(${(-current.y * 1.6).toFixed(2)}deg) rotateY(${(
        current.x * 2.2
      ).toFixed(2)}deg)`;
      if (Math.abs(target.x - current.x) > 0.001 || Math.abs(target.y - current.y) > 0.001) {
        frame = window.requestAnimationFrame(render);
      }
    };

    const onMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      target = {
        x: Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1)),
        y: Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1)),
      };
      if (!frame) frame = window.requestAnimationFrame(render);
    };

    const onLeave = () => {
      target = { x: 0, y: 0 };
      if (!frame) frame = window.requestAnimationFrame(render);
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [reduced]);

  return ref;
}

export function Hero() {
  const stage = usePointerTilt<HTMLDivElement>();

  return (
    <section id="top" className="relative overflow-hidden">
      {/* ambient brand wash */}
      <div aria-hidden="true" className="aurora">
        <span
          className="top-[-22%] left-[4%] h-[600px] w-[680px] bg-[#c7efd9] opacity-75"
          style={{ animation: "drift 34s ease-in-out infinite" }}
        />
        <span
          className="top-[2%] right-[-4%] h-[580px] w-[600px] bg-[#d6ecdf] opacity-60"
          style={{ animation: "drift-slow 46s ease-in-out infinite" }}
        />
        <span
          className="top-[-14%] left-[34%] h-[460px] w-[560px] bg-[#e9f7ee] opacity-90"
          style={{ animation: "drift 52s ease-in-out infinite reverse" }}
        />
      </div>

      {/* spotlight behind the product window */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[300px] h-[760px]"
        style={{
          background:
            "radial-gradient(58% 52% at 50% 42%, rgba(199,239,217,0.55) 0%, rgba(199,239,217,0) 70%)",
        }}
      />

      <div className="shell relative">
        <div className="mx-auto max-w-[900px] pt-16 pb-12 text-center md:pt-20 md:pb-14">
          <h1 className="display-hero text-ink">
            <span className="intro-line">
              <span style={{ animationDelay: "120ms" }}>
                Everyone <em className="display-hero-italic">paid.</em>
              </span>
            </span>
            <span className="intro-line">
              <span className="text-brand" style={{ animationDelay: "230ms" }}>
                Nothing to chase.
              </span>
            </span>
          </h1>

          <p
            className="intro mx-auto mt-7 max-w-[480px] text-[16.5px] leading-[1.6] text-ink/55"
            style={{ animationDelay: "380ms" }}
          >
            One payment run for payroll, contractors and contributors — checked, signed and
            reconciled in a single place.
          </p>

          <div
            className="intro mt-8 flex flex-wrap items-center justify-center gap-2.5"
            style={{ animationDelay: "470ms" }}
          >
            <Cta
              href="mailto:hello@bonko.xyz?subject=Payment%20run"
              className="h-[52px] px-6 text-[15px]"
            >
              Request a run
            </Cta>
            <Cta href="#run" variant="ghost" className="h-[52px] px-5 text-[15px]">
              See how it works
            </Cta>
          </div>
        </div>
      </div>

      {/* product surface — wider than the type column, so it reads as a real screen */}
      <div className="relative mx-auto w-full max-w-[1240px] px-5 pb-14 md:px-8 md:pb-20">
        <div
          className="intro relative"
          style={{ animationDelay: "280ms", perspective: "1800px" }}
        >
          <div style={{ animation: "unfold 1500ms cubic-bezier(.16,1,.3,1) 220ms both" }}>
            <div ref={stage} className="relative will-change-transform">
              <AppWindow />
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-12 -bottom-10 h-24 rounded-full bg-brand/12 blur-3xl"
          />
        </div>
      </div>
    </section>
  );
}
