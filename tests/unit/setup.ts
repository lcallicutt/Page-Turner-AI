import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Vitest runs without global injection, so Testing Library's automatic
// cleanup is not registered for us — unmount between tests explicitly or
// rendered output leaks into the next test's queries.
afterEach(() => {
  cleanup();
});
