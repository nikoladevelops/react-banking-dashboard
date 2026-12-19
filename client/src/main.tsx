import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
// Served from our own origin: no request to a font CDN, nothing to allow in the CSP.
import "@fontsource-variable/noto-serif";
import "./index.css";
import "./utility/i18n";
import App from "./App";
import { queryClient } from "./api/queryClient";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
