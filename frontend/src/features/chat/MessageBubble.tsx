import { Avatar } from "../../components/ui/Avatar";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import type { ChatMessage } from "../../types/chat";
import { AiAvatar } from "./AiAvatar";
import { CitationCard } from "./CitationCard";
import { UnknownAnswer } from "./UnknownAnswer";

// Draws one message. User messages go right; AI messages go left with citations.

export function MessageBubble({ message }: { message: ChatMessage }) {
  const user = useCurrentUser();

  if (message.role === "user") {
    return (
      <div className="flex items-start justify-end gap-3">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-3 text-sm text-white sm:max-w-[75%]">
          {message.content}
        </p>
        {user.status === "success" && <Avatar name={user.data.name} size="sm" />}
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <AiAvatar />
      <div className="min-w-0 max-w-[85%] space-y-3 sm:max-w-[75%]">
        {message.outcome === "unknown" ? (
          <UnknownAnswer message={message.content} />
        ) : (
          <>
            <p className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-sm">
              {message.content}
            </p>
            {message.citations.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Sources</p>
                <ul className="space-y-2">
                  {message.citations.map((citation, i) => (
                    <CitationCard key={`${citation.documentId}-${citation.section}`} citation={citation} index={i + 1} />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}