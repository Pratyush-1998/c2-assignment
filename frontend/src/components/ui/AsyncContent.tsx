import type { ReactNode } from "react";
import type { AsyncState } from "../../hooks/useAsyncData";
import { Alert } from "./Alert";
import { Spinner } from "./Spinner";

// Shows a spinner while loading, an error box on failure, and your content on success.
// Usage: <AsyncContent state={state}>{(data) => <MyView data={data} />}</AsyncContent>

interface AsyncContentProps<T> {
  state: AsyncState<T>;
  loadingLabel?: string;
  children: (data: T) => ReactNode;
}

export function AsyncContent<T>({ state, loadingLabel, children }: AsyncContentProps<T>) {
  if (state.status === "loading") {
    return (
      <div className="flex justify-center py-12">
        <Spinner label={loadingLabel} />
      </div>
    );
  }

  if (state.status === "error") {
    return <Alert variant="error">{state.message}</Alert>;
  }

  return <>{children(state.data)}</>;
}
