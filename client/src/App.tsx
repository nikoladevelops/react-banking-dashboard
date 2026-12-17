import { useEffect } from "react";
import { BrowserRouter } from "react-router";
import { setSessionExpiredHandler } from "./api/axiosInstance";
import { queryClient } from "./api/queryClient";
import AppRoutes from "./AppRoutes";
import Footer from "./components/Footer";
import NavBar from "./components/navigationBar/NavBar";
import { Toaster } from "./components/ui/Toaster";
import Loading from "./pages/Loading";
import { toast } from "./toastStore";
import { useUserStore } from "./userStore";

function App() {
  const user = useUserStore((state) => state.user);
  const fetchUser = useUserStore((state) => state.fetchUser);

  useEffect(() => {
    // The refresh token was rejected too: drop the session everywhere. The
    // route guards then send the user to the login page.
    setSessionExpiredHandler(() => {
      const wasLoggedIn = Boolean(useUserStore.getState().user);
      queryClient.clear();
      useUserStore.setState({ user: null });
      if (wasLoggedIn) toast.info("toasts.sessionExpired");
    });
    fetchUser();
    return () => setSessionExpiredHandler(null);
  }, [fetchUser]);

  if (user === undefined) return <Loading />;

  return (
    <BrowserRouter>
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
