"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/lib/auth-client";
import { formatMeetingDay } from "@/lib/meeting-details/format";
import { loadAddressBookAction } from "@/lib/minutes/email/actions";
import {
  isEmailAddress,
  MAX_MESSAGE_LENGTH,
  MAX_PDF_BYTES,
  MAX_RECIPIENTS,
  MAX_SUBJECT_LENGTH,
  readAddresses,
  type AddressBook,
  type MinutesEmailInput,
  type Recipient,
} from "@/lib/minutes/email/types";
import { createMinutesFile } from "@/lib/minutes/export/download";
import type { MinutesRecord } from "@/lib/minutes/record";
import type { MinutesVersionInfo } from "@/lib/minutes/types";
import { pluralize } from "@/lib/utils";

interface SendDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  meetingId: string;
  version: MinutesVersionInfo;
  record: MinutesRecord;
}

/** Sends the final MOM by email: who gets it, what it says and which files come along. */
export function SendDialog({ isOpen, onOpenChange, ...form }: SendDialogProps) {
  const [isSending, setIsSending] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isSending && onOpenChange(open)}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // The keyboard of a phone would cover half of the window right away
          if (!(event.currentTarget instanceof HTMLElement)) return;
          event.preventDefault();
          event.currentTarget.focus();
        }}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-2xl sm:p-6"
      >
        <DialogHeader>
          <DialogTitle>Send the MOM by email</DialogTitle>
          <DialogDescription>Everybody gets the same email and sees who else got it. Answers go to your own address.</DialogDescription>
        </DialogHeader>
        {/* Only there while it is open, so it always starts anew */}
        <SendForm {...form} isSending={isSending} setIsSending={setIsSending} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

interface SendFormProps extends Omit<SendDialogProps, "isOpen" | "onOpenChange"> {
  isSending: boolean;
  setIsSending: (isSending: boolean) => void;
  onClose: () => void;
}

const CONNECTION_PROBLEM = "This did not work. Please check your connection and try again. It will not be sent twice.";

function SendForm({ meetingId, version, record, isSending, setIsSending, onClose }: SendFormProps) {
  const id = useId();
  const router = useRouter();
  const ownName = useSession().data?.user.name;
  /** The same for every try, so that the server notices when the first one worked after all. */
  const emailId = useRef(crypto.randomUUID());

  const [addressBook, setAddressBook] = useState<AddressBook | null>(null);
  const [attendees, setAttendees] = useState<AddressBook["attendees"]>([]);
  const [more, setMore] = useState("");
  const [subject, setSubject] = useState(() => getSubject(record));
  const [message, setMessage] = useState<string | null>(null);
  const [withPdf, setWithPdf] = useState(true);
  const [withWord, setWithWord] = useState(false);
  const [sendsCopy, setSendsCopy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Half an address is not a mistake yet. */
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    let isOpen = true;
    void loadAddressBookAction(meetingId, version.number)
      .catch(() => null)
      .then((result) => {
        if (!isOpen) return;
        const book = result?.success ? result.addressBook : { attendees: [], others: [] };
        setAddressBook(book);
        setAttendees(book.attendees);
        if (!result?.success) setError("The known addresses could not be loaded. You can still enter them below.");
      });
    return () => {
      isOpen = false;
    };
  }, [meetingId, version.number]);

  const text = message ?? getMessage(record, ownName);
  const typed = readAddresses(more);
  const wrong = [...attendees.map(({ email }) => email.trim()).filter((email) => email && !isEmailAddress(email)), ...typed.unreadable];
  const others = addressBook?.others ?? [];
  const invited: Recipient[] = attendees.map(({ name, email }) => ({ name, email: email.trim().toLowerCase() })).filter(({ email }) => isEmailAddress(email));
  const added: Recipient[] = typed.emails.map((email) => ({ email, name: others.find((person) => person.email.toLowerCase() === email)?.name ?? null }));
  const recipients = [...invited, ...added].filter(({ email }, index, all) => all.findIndex((person) => person.email === email) === index);
  const suggestions = others.filter(({ email }) => !recipients.some((person) => person.email === email.toLowerCase()));

  const problem =
    wrong.length > 0
      ? `Please check: ${wrong.join(", ")}`
      : recipients.length > MAX_RECIPIENTS
        ? `An email can go to up to ${MAX_RECIPIENTS} addresses.`
        : !withPdf && !withWord
          ? "Please choose PDF or Word."
          : null;
  const isReady = !problem && recipients.length > 0 && subject.trim() !== "" && text.trim() !== "";

  const typing = { onFocus: () => setIsTyping(true), onBlur: () => setIsTyping(false) };
  const notice = error ?? (isTyping ? null : problem);

  async function send() {
    setIsSending(true);
    setError(null);
    const problem = await sendEmail({ id: emailId.current, version: version.number, recipients, subject, message: text, withWord, sendsCopy }).catch((cause) => {
      console.error("MOM email failed:", cause);
      return CONNECTION_PROBLEM;
    });
    setIsSending(false);
    if (problem) return setError(problem);
    onClose();
    router.refresh();
  }

  /** Returns what went wrong, or null. */
  async function sendEmail(input: MinutesEmailInput): Promise<string | null> {
    const form = new FormData();
    form.set("email", JSON.stringify(input));
    if (withPdf) {
      const pdf = await createMinutesFile("pdf", record, version);
      if (pdf.size > MAX_PDF_BYTES) return "The PDF is too large for an email. Please choose Word instead.";
      form.set("pdf", pdf);
    }
    const response = await fetch(`/api/meetings/${meetingId}/minutes/email`, { method: "POST", body: form });
    const answer = await response.json().catch(() => null);
    if (!response.ok || !answer) return answer?.error ?? CONNECTION_PROBLEM;

    if (answer.refused.length > 0) toast.warning(`Sent, but not to: ${answer.refused.join(", ")}`, { duration: 10_000 });
    else toast.success(`The MOM was sent to ${pluralize(recipients.length, "person", "people")}.`);
    return null;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (isReady && !isSending) void send();
      }}
      className="min-w-0"
    >
      <fieldset disabled={isSending} className="min-w-0 space-y-6">
        {!addressBook && (
          <div className="space-y-3" aria-label="Loading the attendees">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}

        {attendees.length > 0 && (
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Attendees</h3>
              <p className="text-xs leading-5 text-muted-foreground">Leave the address empty for everybody who should not get it. It is remembered for the next time.</p>
            </div>
            <ul className="grid gap-3 sm:gap-2">
              {attendees.map(({ name, email }, index) => (
                <li key={name} className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-center">
                  <label htmlFor={`${id}-${index}`} className="text-sm text-foreground wrap-anywhere">{name}</label>
                  <Input
                    id={`${id}-${index}`}
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    placeholder="Email address"
                    value={email}
                    aria-invalid={!isTyping && email.trim() !== "" && !isEmailAddress(email.trim())}
                    {...typing}
                    onChange={({ target }) => setAttendees((all) => all.map((person, other) => (other === index ? { ...person, email: target.value } : person)))}
                    className="h-11 md:h-9"
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        {addressBook && (
          <div className="space-y-2">
            <label htmlFor={`${id}-more`} className="text-sm font-semibold text-foreground">{attendees.length > 0 ? "Somebody else" : "To"}</label>
            <Textarea id={`${id}-more`} value={more} onChange={({ target }) => setMore(target.value)} {...typing} inputMode="email" autoComplete="off" spellCheck={false} placeholder="Addresses, with commas between them" className="min-h-11 md:min-h-9" />
            {suggestions.length > 0 && (
              <ul aria-label="Known addresses" className="flex flex-wrap gap-2">
                {suggestions.map(({ name, email }) => (
                  <li key={email} className="max-w-full">
                    <button
                      type="button"
                      title={email}
                      onClick={() => setMore((current) => [current.trim().replace(/[,;]$/, ""), email].filter(Boolean).join(", "))}
                      className="inline-flex h-10 max-w-full items-center gap-1.5 rounded-full border border-border px-3 text-xs text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring md:h-7"
                    >
                      <Plus className="size-3 shrink-0 text-muted-foreground" />
                      <span className="truncate">{name ?? email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor={`${id}-subject`} className="text-sm font-semibold text-foreground">Subject</label>
          <Input id={`${id}-subject`} value={subject} maxLength={MAX_SUBJECT_LENGTH} onChange={({ target }) => setSubject(target.value)} className="h-11 md:h-9" />
        </div>

        <div className="space-y-2">
          <label htmlFor={`${id}-message`} className="text-sm font-semibold text-foreground">Message</label>
          <Textarea id={`${id}-message`} value={text} maxLength={MAX_MESSAGE_LENGTH} onChange={({ target }) => setMessage(target.value)} className="min-h-36" />
          <p className="text-xs leading-5 text-muted-foreground">Below it, the email shows the date, the attendees and who has to do what.</p>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <Choice id={`${id}-pdf`} isChecked={withPdf} onChange={setWithPdf}>Attach PDF</Choice>
          <Choice id={`${id}-word`} isChecked={withWord} onChange={setWithWord}>Attach Word</Choice>
          <Choice id={`${id}-copy`} isChecked={sendsCopy} onChange={setSendsCopy}>Send me a copy</Choice>
        </div>
      </fieldset>

      {notice && <p role="alert" className="mt-5 text-sm text-destructive wrap-anywhere">{notice}</p>}

      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" disabled={isSending} onClick={onClose} className="h-11 md:h-9">Cancel</Button>
        <Button type="submit" disabled={!isReady || isSending} className="h-11 md:h-9">
          {isSending ? <Loader2 className="animate-spin" /> : <Send />}
          {isSending ? "Sending…" : recipients.length > 0 ? `Send to ${pluralize(recipients.length, "person", "people")}` : "Send"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Choice({ id, isChecked, onChange, children }: { id: string; isChecked: boolean; onChange: (isChecked: boolean) => void; children: string }) {
  return (
    <div className="flex items-center">
      <Checkbox id={id} checked={isChecked} onCheckedChange={(checked) => onChange(checked === true)} />
      <label htmlFor={id} className="flex h-11 cursor-pointer items-center pl-2.5 text-sm text-foreground select-none md:h-8">{children}</label>
    </div>
  );
}

const getDay = ({ heldAt, timeZone }: MinutesRecord) => heldAt && formatMeetingDay(heldAt, "en-US", timeZone);

const getSubject = (record: MinutesRecord) => ["Minutes of Meeting: ", record.title, getDay(record) && `, ${getDay(record)}`].filter(Boolean).join("").slice(0, MAX_SUBJECT_LENGTH);

function getMessage(record: MinutesRecord, ownName: string | undefined): string {
  const day = getDay(record);
  return `Hello,\n\nattached are the minutes of our meeting "${record.title}"${day ? ` on ${day}` : ""}.\n\nPlease tell me if something is missing or not right.\n\nKind regards${ownName ? `\n${ownName}` : ""}`.slice(0, MAX_MESSAGE_LENGTH);
}
