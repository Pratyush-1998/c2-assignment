import { useEffect, useState } from "react";

// Loads data once when a component appears and tracks loading / success / error.
// Pass a function that lives outside the component (like a service function),
// so it stays the same between renders.

export type AsyncState<T> =
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; message: string };

export function useAsyncData<T>(fetcher: () => Promise<T>): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false; // ignore the result if the component was removed

    fetcher()
      .then((data) => {
        if (!cancelled) setState({ status: "success", data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error", message: "Could not load data. Please try again." });
      });

    return () => {
      cancelled = true;
    };
  }, [fetcher]);

  return state;
}
