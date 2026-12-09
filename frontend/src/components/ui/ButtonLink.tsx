import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { buttonStyles, type ButtonVariant } from "./buttonStyles";

// A router <Link> that looks like a button (for navigation, not actions).

interface ButtonLinkProps {
  to: string;
  variant?: ButtonVariant;
  className?: string;
  children: ReactNode;
}

export function ButtonLink({ to, variant = "primary", className = "", children }: ButtonLinkProps) {
  return (
    <Link to={to} className={buttonStyles(variant, className)}>
      {children}
    </Link>
  );
}
