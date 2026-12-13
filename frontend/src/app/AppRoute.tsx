import { useEffect } from "react";
import { navigate, parseAppRoute } from "./router";
import { ChainProvider } from "./chain";
import { AppProvider, useApp } from "./store";
import { AppShell } from "./Shell";
import { Login } from "./Login";
import { Setup } from "./Setup";
import { Home } from "./pages/Home";
import { Runs } from "./pages/Runs";
import { RunDetail } from "./pages/RunDetail";
import { People } from "./pages/People";
import { Teams } from "./pages/Teams";
import { QuickPay } from "./pages/QuickPay";
import { Wallets } from "./pages/Wallets";
import { Schedules } from "./pages/Schedules";
import { Settings } from "./pages/Settings";

function pageFor(path: string) {
  const { section, id } = parseAppRoute(path);
  if (section === "runs") return id ? <RunDetail id={id} /> : <Runs />;
  if (section === "schedules") return <Schedules />;
  if (section === "people") return <People />;
  if (section === "teams") return <Teams />;
  if (section === "pay") return <QuickPay />;
  if (section === "wallets") return <Wallets />;
  if (section === "settings") return <Settings />;
  return <Home />;
}

function Redirect({ to }: { to: string }) {
  useEffect(() => {
    navigate(to);
  }, [to]);
  return null;
}

/**
 * Signed out → sign in. Signed in but unconfigured → setup. Otherwise the app.
 * `/login` always renders the form, so a preview that already holds a session
 * can still be signed out of or switched to another account.
 */
function Gate({ path }: { path: string }) {
  const { state } = useApp();

  if (path === "/login") return <Login />;

  if (!state.session) return <Login />;

  if (path === "/setup" && state.workspace?.setupComplete) return <Redirect to="/app" />;

  if (!state.workspace?.setupComplete) return <Setup />;

  return <AppShell>{pageFor(path)}</AppShell>;
}

export function AppRoute({ path }: { path: string }) {
  return (
    <ChainProvider>
      <AppProvider>
        <Gate path={path} />
      </AppProvider>
    </ChainProvider>
  );
}
