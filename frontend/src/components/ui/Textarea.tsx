import type { TextareaHTMLAttributes } from "react";
import { controlClasses } from "./formStyles";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({ hasError = false, className = "", ...props }: TextareaProps) {
  return <textarea className={`${controlClasses(hasError)} ${className}`} aria-invalid={hasError} {...props} />;
}
