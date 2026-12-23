import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
/** 16 random hex characters (64 bits) for local record ids. `crypto.getRandomValues` works over
 *  plain http too; `crypto.randomUUID` exists only in secure contexts (HTTPS, localhost). */
export function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
}
