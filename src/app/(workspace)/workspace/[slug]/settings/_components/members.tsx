"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, Copy, LogOut, Mail, MoreHorizontal, RotateCw, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/shared/local-time";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { WorkspaceRole } from "@/generated/prisma/enums";
import type { AccessDenied } from "@/lib/access";
import { cancelInvitationAction, changeRoleAction, leaveWorkspaceAction, removeMemberAction, resendInvitationAction } from "@/lib/team/actions";
import { canInvite, canManage, getRole, ROLES } from "@/lib/team/roles";
import type { SentInvitation, TeamMember } from "@/lib/team/types";
import { cn, getInitials } from "@/lib/utils";
import { ConfirmDialog, type Confirmation } from "./confirm-dialog";
import { InviteForm } from "./invite-form";
import { RoleMenu } from "./role-menu";

interface MembersProps {
  slug: string;
  workspaceName: string;
  ownRole: WorkspaceRole;
  members: TeamMember[];
  /** Empty for people who may not invite. */
  invitations: SentInvitation[];
}

const ROW = "flex items-center gap-3 px-5 py-3 sm:px-6";
const FAILED = "This did not work. Please check your connection and try again.";

/** Who is in the workspace and who was invited. What can be changed depends on the reader's own role. */
export function Members({ slug, workspaceName, ownRole, members, invitations }: MembersProps) {
  const router = useRouter();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [isBusy, startChange] = useTransition();
  const choices = ROLES.filter(({ role }) => canManage(ownRole, role));
  const isOnlyOwner = ownRole === "OWNER" && members.filter(({ role }) => role === "OWNER").length === 1;

  function run(change: () => Promise<{ success: true } | AccessDenied>, message: string, onDone?: () => void) {
    startChange(async () => {
      const result = await change().catch(() => null);
      setConfirmation(null);
      if (!result?.success) toast.error(result?.error ?? FAILED);
      else {
        toast.success(message);
        onDone?.();
      }
    });
  }

  function changeRole({ id, name }: TeamMember, role: WorkspaceRole) {
    const save = () => run(() => changeRoleAction(slug, id, role), `${name} is now ${role === "OWNER" || role === "ADMIN" ? "an" : "a"} ${getRole(role).label.toLowerCase()}`);
    if (role !== "OWNER") return save();
    setConfirmation({
      title: `Make ${name} an owner?`,
      text: "Owners can do everything that you can: remove people, including you, and delete the whole workspace.",
      button: "Make owner",
      onConfirm: save,
    });
  }

  const remove = ({ id, name }: TeamMember) =>
    setConfirmation({
      title: `Remove ${name}?`,
      text: `They cannot open “${workspaceName}” anymore. Their meetings and tasks stay here.`,
      button: "Remove",
      isDangerous: true,
      onConfirm: () => run(() => removeMemberAction(slug, id), `${name} was removed`),
    });

  const leave = () =>
    setConfirmation({
      title: `Leave “${workspaceName}”?`,
      text: "You cannot open its meetings anymore. To come back, you need a new invitation.",
      button: "Leave",
      isDangerous: true,
      onConfirm: () => run(() => leaveWorkspaceAction(slug), `You left ${workspaceName}`, () => router.push("/dashboard")),
    });

  return (
    <>
      {canInvite(ownRole) ? <InviteForm slug={slug} ownRole={ownRole} /> : <div className="mt-5 border-t border-border sm:mt-6" />}

      <ul aria-label="Members" className="divide-y divide-border">
        {members.map((member) => {
          const { id, name, email, image, role, joinedAt, isYou } = member;
          const isManaged = !isYou && canManage(ownRole, role);
          return (
            <li key={id} className={cn(ROW, "@max-md/card:flex-wrap @max-md/card:gap-y-2")}>
              <Avatar className="size-10">
                <AvatarImage src={image ?? undefined} alt="" />
                <AvatarFallback className="text-sm font-semibold">{getInitials(name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground" title={name}>
                  {name}
                  {isYou && <span className="font-normal text-muted-foreground"> (you)</span>}
                </p>
                <p className="truncate text-sm text-muted-foreground" title={email}>{email}</p>
              </div>
              <p className="hidden shrink-0 text-sm text-muted-foreground @3xl/card:block @3xl/card:w-44">
                Joined <LocalTime>{formatDay(joinedAt)}</LocalTime>
              </p>
              {/* Below the name where there is little space, next to the picture */}
              <div className="shrink-0 @max-md/card:order-last @max-md/card:basis-full @max-md/card:pl-13 @md/card:w-28">
                {isManaged ? (
                  <RoleMenu label={`Role of ${name}`} value={role} choices={choices} onChange={(newRole) => changeRole(member, newRole)} isDisabled={isBusy} />
                ) : (
                  <p title={getRole(role).about} className="text-sm font-medium text-muted-foreground @md/card:px-3">{getRole(role).label}</p>
                )}
              </div>
              {isManaged ? (
                <Button type="button" variant="ghost" size="icon" disabled={isBusy} onClick={() => remove(member)} aria-label={`Remove ${name}`} title="Remove" className="size-11 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:size-9">
                  <UserMinus />
                </Button>
              ) : isYou && !isOnlyOwner ? (
                <Button type="button" variant="ghost" size="icon" disabled={isBusy} onClick={leave} aria-label={`Leave ${workspaceName}`} title="Leave the workspace" className="size-11 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:size-9">
                  <LogOut />
                </Button>
              ) : (
                <span className={members.length > 1 ? "size-11 shrink-0 @max-md/card:hidden md:size-9" : "hidden"} />
              )}
            </li>
          );
        })}
      </ul>

      {invitations.length > 0 && (
        <div className="border-t border-border">
          <h3 className="px-5 pt-5 text-sm font-semibold text-foreground sm:px-6">Invited</h3>
          <ul aria-label="Open invitations" className="divide-y divide-border pb-2">
            {invitations.map(({ id, email, role, expiresAt, isExpired, path }) => (
              <li key={id} className={ROW}>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-muted-foreground">
                  {isExpired ? <Clock className="size-4" /> : <Mail className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground" title={email}>{email}</p>
                  <p className="text-sm text-muted-foreground">
                    {getRole(role).label}, {isExpired ? <span className="text-amber-700 dark:text-amber-400">too old, please send it again</span> : <>open until <LocalTime>{formatDay(expiresAt)}</LocalTime></>}
                  </p>
                </div>
                {canManage(ownRole, role) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" disabled={isBusy} aria-label={`Invitation for ${email}`} className="size-11 shrink-0 text-muted-foreground md:size-9">
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52 pointer-coarse:[&_[role=menuitem]]:min-h-11">
                      <DropdownMenuItem onSelect={() => run(() => resendInvitationAction(slug, id), `The invitation was sent to ${email} again`)}>
                        <RotateCw /> Send again
                      </DropdownMenuItem>
                      {!isExpired && (
                        <DropdownMenuItem onSelect={() => void copyLink(path)}>
                          <Copy /> Copy link
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem variant="destructive" onSelect={() => run(() => cancelInvitationAction(slug, id), `The invitation for ${email} was cancelled`)}>
                        <X /> Cancel invitation
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog confirmation={confirmation} isBusy={isBusy} onClose={() => setConfirmation(null)} />
    </>
  );
}

const formatDay = (date: string) => new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });

async function copyLink(path: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(window.location.origin + path);
    toast.success("The link was copied. It only works for the invited address.");
  } catch {
    toast.error("The link could not be copied. Please send the invitation again instead.");
  }
}
