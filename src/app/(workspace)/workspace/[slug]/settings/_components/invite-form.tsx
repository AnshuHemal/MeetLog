"use client";

import { useId, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { WorkspaceRole } from "@/generated/prisma/enums";
import { readAddresses } from "@/lib/email-address";
import { inviteAction } from "@/lib/team/actions";
import { getInviteRoles } from "@/lib/team/roles";
import { MAX_INVITES_AT_ONCE } from "@/lib/team/types";
import { pluralize } from "@/lib/utils";
import { RoleMenu } from "./role-menu";

/** Invites one person or several. Whoever could not be invited stays in the field, with the reason. */
export function InviteForm({ slug, ownRole }: { slug: string; ownRole: WorkspaceRole }) {
  const id = useId();
  const [text, setText] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("MEMBER");
  const [problem, setProblem] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function invite() {
    const { emails, unreadable } = readAddresses(text);
    if (unreadable.length > 0) return setProblem(`Please check this address: ${unreadable[0]}`);
    if (emails.length > MAX_INVITES_AT_ONCE) return setProblem(`You can invite ${MAX_INVITES_AT_ONCE} people at once.`);

    setIsSending(true);
    setProblem(null);
    const result = await inviteAction(slug, emails, role).catch(() => null);
    setIsSending(false);
    if (!result?.success) return setProblem(result?.error ?? "The invitation could not be sent. Please check your connection and try again.");

    const { invited, problems } = result;
    if (invited.length > 0) toast.success(invited.length === 1 ? `${invited[0]} was invited` : `${pluralize(invited.length, "person", "people")} were invited`);
    setText(problems.map(({ email }) => email).join(", "));
    setProblem(problems.length > 0 ? problems.map(({ email, problem }) => `${email}: ${problem}`).join("\n") : null);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() && !isSending) void invite();
      }}
      className="border-b border-border p-5 sm:p-6"
    >
      <label htmlFor={`${id}-emails`} className="text-sm font-medium text-foreground">Invite people by email</label>
      <div className="mt-2 flex flex-col gap-2 @xl/card:flex-row @xl/card:items-start">
        <Textarea
          id={`${id}-emails`}
          value={text}
          onChange={({ target }) => {
            setText(target.value);
            setProblem(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          disabled={isSending}
          rows={1}
          inputMode="email"
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="name@company.com, …"
          aria-invalid={problem !== null}
          aria-describedby={problem ? `${id}-problem` : undefined}
          className="min-h-11 flex-1 resize-none text-base md:min-h-9 md:text-sm"
        />
        <div className="flex gap-2 *:flex-1 @xl/card:*:flex-none">
          <RoleMenu label="Role of the new people" value={role} choices={getInviteRoles(ownRole)} onChange={setRole} isDisabled={isSending} />
          <Button type="submit" disabled={!text.trim() || isSending} className="h-11 md:h-9">
            {isSending ? <Loader2 className="animate-spin" /> : <Send />} Invite
          </Button>
        </div>
      </div>
      {problem && <p id={`${id}-problem`} role="alert" className="mt-2 text-sm leading-6 whitespace-pre-line text-destructive wrap-anywhere">{problem}</p>}
    </form>
  );
}
