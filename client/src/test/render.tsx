import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { queryClient } from "../api/queryClient";
import { Toaster } from "../components/ui/Toaster";
import type { SessionUser } from "../types/api";
import { useUserStore } from "../userStore";

/** Shows the current path so tests can assert on redirects. */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

interface Options {
  route?: string;
  /** null = logged out. */
  user?: SessionUser | null;
  /** Mount the element on this route pattern (to get URL params). */
  path?: string;
}

export function renderWithProviders(
  ui: ReactElement,
  { route = "/", user = null, path }: Options = {},
) {
  useUserStore.setState({ user });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        {path ? (
          <Routes>
            <Route path={path} element={ui} />
          </Routes>
        ) : (
          ui
        )}
        <LocationProbe />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), ...result };
}
