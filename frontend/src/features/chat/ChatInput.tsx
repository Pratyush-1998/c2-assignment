import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Icon } from "../../components/ui/Icon";
import { Textarea } from "../../components/ui/Textarea";

// Text box + Send button. Enter sends, Shift+Enter adds a new line.

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSend, disabled = false }: ChatInputProps) {
  const [text, setText] = useState("");

  const submit = () => {
    if (disabled || text.trim() === "") return;
    onSend(text);
    setText("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <Textarea
        aria-label="Your question"
        rows={1}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Ask a question about your documents..."
        maxLength={1000}
        className="max-h-32 resize-none"
      />
      <Button type="submit" disabled={disabled || text.trim() === ""} aria-label="Send message">
        <Icon name="send" />
        <span className="hidden sm:inline">Send</span>
      </Button>
    </form>
  );
}
