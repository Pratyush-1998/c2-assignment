import { useCallback, useRef, useState } from "react";
import { askQuestion } from "../services/chatService";
import type { ChatMessage } from "../types/chat";

// All chat logic lives here, so the chat components only worry about how things look.

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextId = useRef(0);

  const createId = () => `msg-${nextId.current++}`;

  const sendMessage = useCallback(async (text: string) => {
    const question = text.trim();
    if (!question) return;

    setError(null);
    setMessages((prev) => [...prev, { id: createId(), role: "user", content: question }]);
    setIsLoading(true);

    try {
      const answer = await askQuestion(question);
      setMessages((prev) => [...prev, { id: createId(), role: "assistant", ...answer }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong while getting an answer.";
      setError(
        message.toLowerCase().includes("sign in") || message.includes("session expired")
          ? message
          : "Something went wrong while getting an answer. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { messages, isLoading, error, sendMessage };
}
