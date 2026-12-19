import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, useLocation } from "react-router";
import { setSessionExpiredHandler } from "./api/axiosInstance";
import { queryClient } from "./api/queryClient";
import AppRoutes from "./AppRoutes";
import Footer from "./components/Footer";
import NavBar from "./components/navigationBar/NavBar";
import { Toaster } from "./components/ui/Toaster";
import Loading from "./pages/Loading";
import { button } from "./components/ui/styles";
import { toast } from "./toastStore";
import { useUIStore } from "./uiStore";
import { useUserStore } from "./userStore";

/**
 * What a full page load does for free and client-side navigation does not:
 * start at the top of the new page (or at its #anchor) and close the mobile
 * menu, also when the move came from a footer link or the Back button.
 */
function OnNavigate() {
  const { pathname, hash } = useLocation();
  const closeMainNav = useUIStore((state) => state.closeMainNav);

  useEffect(() => {
    closeMainNav();
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash, closeMainNav]);

  return null;
}

function SessionUnreachable({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      {/* The message is announced; the Retry button is not part of it. */}
      <div role="alert">
        <h1 className="text-2xl font-semibold">{t("session.unreachable")}</h1>
        <p className="mt-4 text-gray-600 dark:text-gray-300">
          {t("session.unreachableHint")}
        </p>
      </div>
      <button type="button" onClick={onRetry} className={button.primary}>
        {t("common.retry")}
      </button>
    </main>
  );
}

function App() {
  const user = useUserStore((state) => state.user);
  const sessionCheckFailed = useUserStore((state) => state.sessionCheckFailed);
  const fetchUser = useUserStore((state) => state.fetchUser);

  useEffect(() => {
    // The session cannot continue: drop it everywhere. The route guards then
    // send the user to the login page.
    setSessionExpiredHandler((reason) => {
      const wasLoggedIn = Boolean(useUserStore.getState().user);
      queryClient.clear();
      useUserStore.setState({ user: null });
      if (wasLoggedIn) toast.info(reason);
    });
    fetchUser();
    return () => setSessionExpiredHandler(null);
  }, [fetchUser]);

  if (user === undefined) {
    return sessionCheckFailed ? (
      <SessionUnreachable onRetry={fetchUser} />
    ) : (
      <Loading />
    );
  }

  return (
    <BrowserRouter>
      <OnNavigate />
      <div className="flex min-h-screen flex-col bg-gray-50 text-gray-900 dark:bg-custom-dark dark:text-gray-100">
        <NavBar />
        <main className="flex-1">
          <AppRoutes />
        </main>
        <Footer />
        <Toaster />
      </div>
    </BrowserRouter>
  );
}

export default App;
