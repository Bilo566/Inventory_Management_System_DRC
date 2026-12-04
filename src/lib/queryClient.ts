import { QueryClient } from "@tanstack/react-query";
import { AppError } from "../services";

// One cache for the whole app, refetches when the tab comes back into focus
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Permission and missing-row errors won't fix themselves, so don't retry those
      retry: (count, err) =>
        count < 2 && !(err instanceof AppError && ["forbidden", "not_found", "not_signed_in", "account_inactive"].includes(err.code)),
    },
  },
});
