"use server";

import { authorizeMeeting, type AccessDenied } from "@/lib/access";
import { loadVersion } from "../server";
import { loadAddressBook } from "./server";
import type { AddressBook } from "./types";

/** Who was there, and which addresses are known. Only for people who may send the MOM. */
export async function loadAddressBookAction(meetingId: string, version: number): Promise<{ success: true; addressBook: AddressBook } | AccessDenied> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  const record = await loadVersion(String(meetingId), Number(version) || 0);
  if (!record) return { success: false, error: "This version of the MOM was not found." };
  return { success: true, addressBook: await loadAddressBook(access.workspaceId, record, access.user.email) };
}
