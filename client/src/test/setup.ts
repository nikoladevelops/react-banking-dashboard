import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import "./i18n";
import { queryClient } from "../api/queryClient";
import { useToastStore } from "../toastStore";
import { useUserStore } from "../userStore";
import { server } from "./server";

queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 0 } });
// jsdom has no layout, so it does not implement scrolling.
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  queryClient.clear();
  useUserStore.setState({ user: undefined, sessionCheckFailed: false });
  useToastStore.setState({ toasts: [] });
});
afterAll(() => server.close());
