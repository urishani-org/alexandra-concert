import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";

const mocks = vi.hoisted(() => ({
  listener: null as null | ((event: string) => void),
  unsubscribe: vi.fn(),
  router: { state: { location: { pathname: "/auth", searchStr: "" } }, navigate: vi.fn(), invalidate: vi.fn() },
  queryClient: { invalidateQueries: vi.fn() },
}));
vi.mock("@tanstack/react-router", () => ({
  createRootRouteWithContext: () => (options: unknown) => ({ options, useRouteContext: () => ({ queryClient: mocks.queryClient }) }),
  useRouter: () => mocks.router,
  Outlet: () => null, Link: () => null, HeadContent: () => null, Scripts: () => null,
}));
vi.mock("@tanstack/react-query", () => ({ QueryClientProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {
  onAuthStateChange: (listener: (event: string) => void) => {
    mocks.listener = listener;
    return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
  },
} } }));
vi.mock("@/lib/i18n", () => ({ LanguageProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
import { Route } from "@/routes/__root";
const Root = Route.options.component as ComponentType;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.router.state.location = { pathname: "/auth", searchStr: "" };
});
afterEach(cleanup);
describe("OAuth return", () => {
  it("enters the concert when a session arrives after the sign-in page mounted", async () => {
    render(<Root />);
    act(() => mocks.listener?.("SIGNED_IN"));
    expect(mocks.router.navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.router.navigate).toHaveBeenCalledWith({ to: "/concert", replace: true }));
  });
  it("does not interrupt access-code redemption", async () => {
    mocks.router.state.location.searchStr = "?id=ABCDEFGH";
    render(<Root />);
    act(() => mocks.listener?.("SIGNED_IN"));
    await waitFor(() => expect(mocks.router.invalidate).toHaveBeenCalled());
    expect(mocks.router.navigate).not.toHaveBeenCalled();
  });
  it("keeps signed-in people on the page they are using", async () => {
    mocks.router.state.location.pathname = "/admin";
    render(<Root />);
    act(() => mocks.listener?.("SIGNED_IN"));
    await waitFor(() => expect(mocks.router.invalidate).toHaveBeenCalled());
    expect(mocks.router.navigate).not.toHaveBeenCalled();
  });
  it("does not refetch private data after sign-out", async () => {
    render(<Root />);
    act(() => mocks.listener?.("SIGNED_OUT"));
    await waitFor(() => expect(mocks.router.invalidate).toHaveBeenCalled());
    expect(mocks.queryClient.invalidateQueries).not.toHaveBeenCalled();
    expect(mocks.router.navigate).not.toHaveBeenCalled();
  });
});