import { AiAvatar } from "./AiAvatar";

// Three bouncing dots shown while waiting for the AI.

export function TypingIndicator() {
  return (
    <div className="flex items-start gap-3" role="status" aria-label="The assistant is searching documents">
      <AiAvatar />
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-4 shadow-sm">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-2 w-2 animate-bounce rounded-full bg-slate-400"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}
