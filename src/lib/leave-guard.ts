/** Remembers whether leaving the current screen would lose something, such as a recording. */
let question: string | null = null;

export function setLeaveQuestion(next: string | null): void {
  question = next;
}

/** Asks the person if needed. True means it is fine to leave. */
export function confirmLeaving(): boolean {
  return question === null || window.confirm(question);
}
