import { Icon } from "../../components/ui/Icon";

// Shown when the assistant cannot find an answer. It must never invent one.

export function UnknownAnswer({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <Icon name="question" className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
      <div>
        <p className="font-semibold text-amber-900">I don&apos;t know</p>
        <p className="mt-1 text-sm text-amber-800">{message}</p>
      </div>
    </div>
  );
}
