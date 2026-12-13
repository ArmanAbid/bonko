import { useEffect, useState } from "react";

/** Reads the current hash route, e.g. "#/app/runs/r-oct" → "/app/runs/r-oct". */
function read() {
  const raw = window.location.hash.replace(/^#/, "");
  return raw.length ? raw : "/";
}

export function useHashPath() {
  const [path, setPath] = useState(read);

  useEffect(() => {
    const onChange = () => setPath(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return path;
}

export function navigate(to: string) {
  if (window.location.hash === `#${to}`) return;
  window.location.hash = to;
}

export function appHref(path = "/app") {
  return `#${path}`;
}

/** "/app/runs/r-oct" → { section: "runs", id: "r-oct" } */
export function parseAppRoute(path: string) {
  const rest = path.replace(/^\/app\/?/, "");
  if (!rest) return { section: "home" as const, id: "" };
  const [section, id = ""] = rest.split("/");
  return { section, id };
}
