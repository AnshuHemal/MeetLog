import type { Task } from "@/lib/tasks/types";
import { escapeHtml } from "./html";

/** The tasks of a meeting as the last section of an exported document. */

const isDone = ({ status }: Task) => status === "COMPLETED";

/** Open tasks first, and what is due first at the top. */
function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort(
    (a, b) =>
      Number(isDone(a)) - Number(isDone(b)) ||
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
      a.createdAt.localeCompare(b.createdAt),
  );
}

/** Always the full date: nobody knows when the document is read, so "tomorrow" would be wrong. */
function formatDueDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** "Asha, due January 5, 2027, in progress" */
function describe({ assigneeName, dueDate, dueText, status, priority }: Task): string {
  return [
    assigneeName,
    (dueDate || dueText) && `due ${[dueDate && formatDueDate(dueDate), dueText].filter(Boolean).join(", ")}`,
    status === "IN_PROGRESS" && "in progress",
    priority === "HIGH" && "high priority",
  ]
    .filter(Boolean)
    .join(", ");
}

export function buildTasksMarkdown(tasks: Task[]): string {
  return sortTasks(tasks)
    .map((task) => {
      const details = describe(task);
      return `- [${isDone(task) ? "x" : " "}] ${task.taskDescription.replace(/\s*\n\s*/g, " ")}${details && ` (${details})`}\n`;
    })
    .join("");
}

/** With styles on each element, because Word and html2canvas understand little else. */
export function buildTasksHtml(tasks: Task[]): string {
  // The box hangs to the left of the text, so that all its lines are aligned
  return sortTasks(tasks)
    .map((task) => {
      const details = describe(task);
      // The last character keeps phones from drawing the box as a colorful emoji
      const box = `${isDone(task) ? "&#9745;" : "&#9744;"}&#65038;`;
      return `
        <div class="pdf-slice-item" style="margin: 0 0 10px 20px; text-indent: -20px; font-size: 10.5pt; line-height: 1.6; color: ${isDone(task) ? "#64748b" : "#1e293b"}; font-family: 'Poppins', sans-serif;">
          <span style="font-family: 'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols 2', sans-serif; margin-right: 6px;">${box}</span>${escapeHtml(task.taskDescription).replace(/\n/g, "<br>")}
          ${details && `<br><span style="color: #64748b; font-size: 9pt;">${escapeHtml(details)}</span>`}
        </div>`;
    })
    .join("\n");
}
