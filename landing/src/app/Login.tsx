import { useState } from "react";
import { ArrowRight, LogOut, Sparkles } from "lucide-react";
import { AuthFrame } from "./AuthFrame";
import { navigate } from "./router";
import { useApp } from "./store";

const emailLooksReal = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

export function Login() {
  const { state, signIn, signOut, startWorkspace } = useApp();
  const [mode, setMode] = useState<"signin" | "create">("signin");
  const [email, setEmail] = useState("lena@northwind.studio");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [replaceOk, setReplaceOk] = useState(false);

  // Warn only when this browser already holds something the person made or opened.
  const [savedBefore] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem("bonko.app.v2"));
    } catch {
      return false;
    }
  });
  const existing = savedBefore
    ? (state.workspace?.name ?? "a saved workspace")
    : "";
  const needsReplace = mode === "create" && Boolean(existing);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (needsReplace && !replaceOk) {
      setError("Tick the box to confirm the saved workspace will be replaced.");
      return;
    }
    if (mode === "create" && name.trim().length < 2) {
      setError("Tell us who we're setting this up for.");
      return;
    }
    if (!emailLooksReal(email)) {
      setError("That email doesn't look complete.");
      return;
    }
    if (password.length < 6) {
      setError("Use at least 6 characters. Any password works in this preview.");
      return;
    }

    if (mode === "create") {
      signIn(email, name);
      // A new account starts empty, then walks through setup.
      startWorkspace({ name: `${name.trim().split(/\s+/)[0]}'s workspace`, mode: "fresh" });
      navigate("/setup");
      return;
    }

    signIn(email, name || undefined);
    navigate(state.workspace?.setupComplete ? "/app" : "/setup");
  };

  const demo = () => {
    startWorkspace({ name: "Northwind Studio", mode: "sample" });
    signIn("lena@northwind.studio", "Lena Vogt");
    navigate("/app");
  };

  const creating = mode === "create";
  const signedIn = Boolean(state.session);

  return (
    <AuthFrame
      footer={
        <p className="text-center text-[11px] leading-[1.6] text-ink/50">
          Preview build. Credentials aren&apos;t sent anywhere and never leave this browser.
        </p>
      }
    >
      <div>
        {signedIn && (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-line bg-paper-soft px-3 py-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white">
              {(state.session?.name ?? "You")
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() ?? "")
                .join("")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11.5px] font-semibold text-ink">
                Signed in as {state.session?.name}
              </span>
              <span className="block truncate text-[10.5px] text-ink/55">
                {state.workspace?.name ?? "No workspace yet"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => navigate(state.workspace?.setupComplete ? "/app" : "/setup")}
              className="shrink-0 rounded-md bg-brand px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-brand-deep"
            >
              Continue
            </button>
            <button
              type="button"
              onClick={() => {
                signOut();
                setMode("signin");
                setError("");
                setReplaceOk(false);
              }}
              aria-label="Use a different account"
              title="Use a different account"
              className="shrink-0 rounded-md p-1 text-ink/50 hover:bg-ink/5 hover:text-ink"
            >
              <LogOut size={12} />
            </button>
          </div>
        )}

        <p className="text-[11.5px] font-medium text-ink/55">
          {creating ? "New workspace" : "Workspace sign-in"}
        </p>
        <h2 className="font-display mt-1.5 text-[30px] leading-[1.05] font-semibold tracking-[-0.035em] text-ink">
          {creating ? "Start with a clean slate." : "Welcome back."}
        </h2>
        <p className="mt-2 text-[12.5px] leading-[1.6] text-ink/58">
          {creating
            ? "One short setup: name your workspace, add your team, connect funding."
            : "Sign in to your payment workspace. Everything you prepared is where you left it."}
        </p>

        <form className="mt-6 space-y-3.5" onSubmit={submit} noValidate>
          {creating && (
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-ink/60">Your name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Lena Vogt"
                autoComplete="name"
                className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-ink/60">Work email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 flex items-baseline justify-between text-[12px] font-medium text-ink/60">
              Password
              <span className="text-[10.5px] font-normal text-ink/50">6+ characters</span>
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={creating ? "new-password" : "current-password"}
              className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
            />
          </label>

          {needsReplace && (
            <label className="flex items-start gap-2.5 rounded-lg border border-[#8a6420]/30 bg-[#8a6420]/[0.06] px-3 py-2.5">
              <input
                type="checkbox"
                checked={replaceOk}
                onChange={(e) => {
                  setReplaceOk(e.target.checked);
                  if (e.target.checked) setError("");
                }}
                className="mt-0.5 size-3.5 shrink-0 accent-[#0d3b2c]"
              />
              <span className="text-[11px] leading-[1.55] text-[#6b4e19]">
                This browser still holds <strong className="font-semibold">{existing}</strong>.
                Creating a workspace replaces it here. Sign in instead to keep it.
              </span>
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-[#9a3b2f]/25 bg-[#9a3b2f]/5 px-3 py-2 text-[11.5px] text-[#8a3427]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-brand bg-brand text-[13px] font-semibold text-white shadow-[0_10px_22px_-14px_rgba(13,59,44,0.8)] transition-colors hover:border-brand-deep hover:bg-brand-deep focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
          >
            {creating ? "Create workspace" : "Sign in"}
            <ArrowRight size={14} />
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="text-[10.5px] font-medium tracking-wide text-ink/30 uppercase">or</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <button
          type="button"
          onClick={demo}
          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-white text-[13px] font-semibold text-ink transition-colors hover:border-ink/20 hover:bg-paper-soft focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:outline-none"
        >
          <Sparkles size={13} className="text-accent" />
          Explore the demo workspace
        </button>
        <p className="mt-2 text-center text-[11px] text-ink/50">
          Northwind Studio, with sample people, runs and history.
        </p>

        <p className="mt-7 text-center text-[12px] text-ink/58">
          {creating ? "Already have a workspace?" : "New to Bonko?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(creating ? "signin" : "create");
              setError("");
              setReplaceOk(false);
            }}
            className="font-semibold text-brand hover:underline"
          >
            {creating ? "Sign in" : "Create one"}
          </button>
        </p>
      </div>
    </AuthFrame>
  );
}
