import { useEffect, useRef } from "react";
import { Alert } from "../components/ui/Alert";
import { AiAvatar } from "../features/chat/AiAvatar";
import { ChatInput } from "../features/chat/ChatInput";
import { MessageBubble } from "../features/chat/MessageBubble";
import { SuggestedQuestions } from "../features/chat/SuggestedQuestions";
import { TypingIndicator } from "../features/chat/TypingIndicator";
import { useAsyncData } from "../hooks/useAsyncData";
import { useChat } from "../hooks/useChat";
import { getSuggestedQuestions } from "../services/chatService";

export default function ChatPage() {
  const { messages, isLoading, error, sendMessage } = useChat();
  const suggestions = useAsyncData(getSuggestedQuestions);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const suggestedQuestions = suggestions.status === "success" ? suggestions.data : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div role="log" aria-live="polite" className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && (
            <div className="flex flex-col items-center py-10 text-center">
              <AiAvatar />
              <h2 className="mt-4 text-xl font-semibold text-slate-900">How can I help you today?</h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                I answer using only the documents you have access to, and I always show my sources.
              </p>
              <div className="mt-6 max-w-xl">
                <SuggestedQuestions questions={suggestedQuestions} onSelect={sendMessage} />
              </div>
            </div>
          )}

          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {isLoading && <TypingIndicator />}
          {error && <Alert variant="error">{error}</Alert>}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-3">
          {messages.length > 0 && (
            <SuggestedQuestions questions={suggestedQuestions} onSelect={sendMessage} disabled={isLoading} />
          )}
          <ChatInput onSend={sendMessage} disabled={isLoading} />
        </div>
      </div>
    </div>
  );
}
