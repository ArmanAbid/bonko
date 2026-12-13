import { useEffect } from "react";
import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { RunStage } from "./components/RunStage";
import { Identity } from "./components/Identity";
import { Chain } from "./components/Chain";
import { Footer } from "./components/Footer";
import { AppRoute } from "./app/AppRoute";
import { useHashPath } from "./app/router";

export default function App() {
  const path = useHashPath();
  const inApp = path.startsWith("/app") || path === "/login" || path === "/setup";

  useEffect(() => {
    if (inApp) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    document.title =
      path === "/login"
        ? "Bonko — sign in"
        : path === "/setup"
          ? "Bonko — set up your workspace"
          : inApp
            ? "Bonko — workspace"
            : "Bonko — payment operations on Cardano";
  }, [inApp, path]);

  useEffect(() => {
    if (inApp) return;
    const elements = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));
    if (!("IntersectionObserver" in window)) {
      elements.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [inApp]);

  if (inApp) return <AppRoute path={path} />;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-sm focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>
      <Nav />
      <main id="main-content">
        <Hero />
        <RunStage />
        <Identity />
        <Chain />
      </main>
      <Footer />
    </>
  );
}
