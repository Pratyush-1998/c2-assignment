// Shared look for Input, Select and Textarea.

export function controlClasses(hasError: boolean): string {
  const border = hasError
    ? "border-red-400 focus:border-red-500 focus:ring-red-500"
    : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500";

  return `block w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-1 ${border}`;
}
