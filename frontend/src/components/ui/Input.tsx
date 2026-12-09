import type { InputHTMLAttributes } from "react";
import { controlClasses } from "./formStyles";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ hasError = false, className = "", ...props }: InputProps) {
  return <input className={`${controlClasses(hasError)} ${className}`} aria-invalid={hasError} {...props} />;
}
