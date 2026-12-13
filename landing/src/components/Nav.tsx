import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Logo, cx } from "./ui";

const links = [
  { href: "#run", label: "The run" },
  { href: "#people", label: "Who you pay" },
  { href: "#cardano", label: "Cardano" },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header
      className={cx(
        "sticky top-0 z-50 transition-all duration-300",
        scrolled
          ? "border-b border-line/80 bg-paper/80 backdrop-blur-xl"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="shell flex h-[66px] items-center justify-between gap-6">
        <a href="#top" aria-label="Bonko home" className="flex items-center">
          <Logo />
        </a>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-ink/60 transition-colors hover:bg-white/60 hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="#/app"
            className="hidden items-center gap-1 rounded-full px-3 py-2 text-[13px] font-medium text-ink/55 transition-colors hover:text-ink md:inline-flex"
          >
            Open the app
            <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
          </a>
          <a
            href="#/login"
            className="btn btn-primary hidden h-10 px-4 text-[13px] sm:inline-flex"
          >
            Get started
            <ArrowUpRight size={14} strokeWidth={2.2} aria-hidden="true" />
          </a>
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-white/70 text-ink md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
          >
            {open ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-menu" className="border-t border-line bg-paper/95 backdrop-blur-xl md:hidden">
          <nav aria-label="Mobile" className="shell flex flex-col py-2">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between border-b border-line/70 py-3.5 text-[15px] font-medium text-ink last:border-0"
              >
                {link.label}
                <ArrowUpRight size={15} className="text-ink/30" aria-hidden="true" />
              </a>
            ))}
            <a
              href="#/app"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between border-b border-line/70 py-3.5 text-[15px] font-medium text-ink"
            >
              Open the app
              <ArrowUpRight size={15} className="text-ink/30" aria-hidden="true" />
            </a>
            <a href="#/login" onClick={() => setOpen(false)} className="btn btn-primary mt-3 mb-2">
              Get started
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
