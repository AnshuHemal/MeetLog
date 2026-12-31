import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** First letters of the first two words, or the first two letters of a single one. */
export function getInitials(name: string): string {
  const [first, second] = name.trim().split(/\s+/)
  return (second ? first[0] + second[0] : first.slice(0, 2)).toUpperCase()
}

/** "1 meeting", "3 meetings" */
export function pluralize(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`
}
