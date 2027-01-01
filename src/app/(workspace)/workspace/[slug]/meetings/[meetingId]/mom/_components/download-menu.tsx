"use client";

import { useState } from "react";
import { Download, FileText, FileType2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { downloadMinutes, type MinutesFormat } from "@/lib/minutes/export/download";
import type { MinutesRecord } from "@/lib/minutes/record";
import type { MinutesVersionInfo } from "@/lib/minutes/types";

interface DownloadMenuProps {
  /** What to download. Asked for at the last moment, so that it is up to date. */
  getRecord: () => MinutesRecord;
  /** Null for a draft. The document says so. */
  version: MinutesVersionInfo | null;
}

export function DownloadMenu({ getRecord, version }: DownloadMenuProps) {
  const [isCreating, setIsCreating] = useState(false);

  async function download(format: MinutesFormat) {
    setIsCreating(true);
    try {
      await downloadMinutes(format, getRecord(), version);
    } catch (error) {
      console.error("MOM download failed:", error);
      toast.error("The document could not be created. Please check your connection and try again.");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={isCreating} className="h-10 md:h-9">
          {isCreating ? <Loader2 className="animate-spin" /> : <Download />} Download
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 pointer-coarse:[&_[role=menuitem]]:min-h-12">
        <DropdownMenuItem onSelect={() => void download("docx")}>
          <FileText /> <Format name="Word" about="To change it or use your own layout" />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void download("pdf")}>
          <FileType2 /> <Format name="PDF" about="To read, print or pass on" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Format({ name, about }: { name: string; about: string }) {
  return (
    <span className="min-w-0">
      <span className="block font-medium">{name}</span>
      <span className="block text-xs text-muted-foreground">{about}</span>
    </span>
  );
}
