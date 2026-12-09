import { Icon } from "../../components/ui/Icon";

export function AiAvatar() {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-indigo-300"
    >
      <Icon name="shield" className="h-5 w-5" />
    </span>
  );
}
