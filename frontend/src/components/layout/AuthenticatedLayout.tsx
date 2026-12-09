import { CurrentUserProvider } from "../../context/CurrentUserContext";
import { AppLayout } from "./AppLayout";

// Wraps protected pages: load profile once, then render the app chrome.
export function AuthenticatedLayout() {
  return (
    <CurrentUserProvider>
      <AppLayout />
    </CurrentUserProvider>
  );
}