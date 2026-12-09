import { useLocation } from "react-router-dom";
import { navItems } from "../../config/navigation";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

// Top bar: menu button (mobile), current page title, and the signed-in user.

export function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const { pathname } = useLocation();
  const user = useCurrentUser();
  const pageTitle = navItems.find((item) => item.path === pathname)?.label ?? "Secure Knowledge Assistant";

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded p-1 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Open menu"
        >
          <Icon name="menu" className="h-6 w-6" />
        </button>
        <p className="font-semibold text-slate-800">{pageTitle}</p>
      </div>

      {user.status === "success" && (
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium text-slate-800">{user.data.name}</p>
            <p className="text-xs text-slate-500">{user.data.team}</p>
          </div>
          <Avatar name={user.data.name} />
        </div>
      )}
    </header>
  );
}
