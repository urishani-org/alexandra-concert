import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";

const mocks = vi.hoisted(() => ({
  oauth: vi.fn(),
  session: vi.fn(),
  navigate: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => ({ denied: false, id: undefined }) }),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/integrations/lovable/index", () => ({ lovable: { auth: { signInWithOAuth: mocks.oauth } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: mocks.session } } }));
vi.mock("@/lib/concert.functions", () => ({ redeemAccessCode: vi.fn() }));
vi.mock("@/components/concert/LanguageToggle", () => ({ LanguageToggle: () => null }));
vi.mock("sonner", () => ({ toast: { error: mocks.toast } }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

import { Route } from "@/routes/auth";
const AuthPage = Route.options.component as ComponentType;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ data: { session: null }, error: null });
});
afterEach(cleanup);

describe("sign-in recovery", () => {
  it("shows a thrown provider error and re-enables sign-in instead of staying stuck", async () => {
    mocks.oauth.mockRejectedValue(new Error("Popup was blocked"));
    render(<AuthPage />);
    fireEvent.click(screen.getByRole("button", { name: "continueGoogle" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Popup was blocked");
    await waitFor(() => expect(screen.getByRole("button", { name: "continueGoogle" })).toBeEnabled());
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("shows errors returned by the provider and allows retry", async () => {
    mocks.oauth.mockResolvedValue({ error: new Error("Sign-in was cancelled") });
    render(<AuthPage />);
    fireEvent.click(screen.getByRole("button", { name: "continueMicrosoft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-in was cancelled");
    await waitFor(() => expect(screen.getByRole("button", { name: "continueMicrosoft" })).toBeEnabled());
  });

  it("does not enter the board when the provider resolves without establishing a session", async () => {
    mocks.oauth.mockResolvedValue({ error: null, redirected: false });
    render(<AuthPage />);
    fireEvent.click(screen.getByRole("button", { name: "continueApple" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("signInFailed");
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("enters the board after a successful provider session", async () => {
    mocks.oauth.mockImplementation(async () => {
      mocks.session.mockResolvedValue({ data: { session: { access_token: "test-session" } }, error: null });
      return { error: null, redirected: false };
    });
    render(<AuthPage />);
    fireEvent.click(screen.getByRole("button", { name: "continueGoogle" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/concert", replace: true }));
  });
});