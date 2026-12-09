import type { SelectHTMLAttributes } from "react";
import { controlClasses } from "./formStyles";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export function Select({ hasError = false, className = "", ...props }: SelectProps) {
  return <select className={`${controlClasses(hasError)} ${className}`} aria-invalid={hasError} {...props} />;
}
