export const MAX_RECIPIENTS = 20;
export const MAX_SUBJECT_LENGTH = 200;
export const MAX_MESSAGE_LENGTH = 2000;
/** The hosting service refuses requests of more than 4.5 MB. */
export const MAX_PDF_BYTES = 4 * 1024 * 1024;

export interface Recipient {
  email: string;
  /** Null for an address that was typed in without a name. */
  name: string | null;
}

/** An email that went out. */
export interface SentEmail {
  id: string;
  sentAt: string;
  /** Null when this person has no account anymore. */
  sentBy: string | null;
  recipients: Recipient[];
}

/** What the dialog suggests. */
export interface AddressBook {
  /** Everybody who was at the meeting. The address is empty when nobody has entered it yet. */
  attendees: { name: string; email: string }[];
  /** Members of the workspace, and people who got a MOM before. */
  others: Recipient[];
}

/** Everything but the PDF, which comes along as a file. */
export interface MinutesEmailInput {
  id: string;
  version: number;
  recipients: Recipient[];
  subject: string;
  message: string;
  withWord: boolean;
  sendsCopy: boolean;
}

const ADDRESS = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/;

export const isEmailAddress = (text: string) => text.length <= 254 && ADDRESS.test(text);

/** Reads what people paste from other programs, such as "Asha Rao <asha@example.com>; ben@example.com". */
export function readAddresses(text: string): { emails: string[]; unreadable: string[] } {
  const parts = text.split(/[,;\n]+/).flatMap((part) => part.match(/<([^<>]+)>/)?.[1] ?? part.trim().split(/\s+/));
  const addresses = [...new Set(parts.map((part) => part.trim().toLowerCase()).filter(Boolean))];
  return { emails: addresses.filter(isEmailAddress), unreadable: addresses.filter((address) => !isEmailAddress(address)) };
}
