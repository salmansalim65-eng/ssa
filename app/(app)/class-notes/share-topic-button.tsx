"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, MailIcon, MessageSquareIcon, Share2Icon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MAILTO_SAFE_LENGTH,
  mailtoHref,
  plainText,
  topicShareText,
  whatsappHref,
} from "@/lib/class-notes/share";

/**
 * Send this topic — or just the part of it somebody highlighted — to WhatsApp
 * or to a mail.
 *
 * A tafsir note is written to be passed on, and until now passing it on meant
 * selecting it by hand and hoping the markdown a reference is written in did
 * not come along for the ride. The whole topic is the default because that is
 * usually what is meant; a selection wins when there is one, because somebody
 * who highlighted three lines did not mean the other thirty.
 *
 * The selection is read at the moment the menu opens, not at the moment the
 * item is clicked: opening a menu clears the page's selection in some browsers,
 * so by the click there would be nothing left to read.
 */
export function ShareTopicButton({
  topicTitle,
  classTitle,
  date,
  bodies,
}: {
  topicTitle: string;
  /** NOT a CSS class — the class (lesson) this topic belongs to. */
  classTitle: string;
  date: string;
  bodies: string[];
}) {
  const [selected, setSelected] = useState("");

  const captureSelection = (open: boolean) => {
    if (!open) return;
    let text = "";
    try {
      text = window.getSelection()?.toString().trim() ?? "";
    } catch {
      text = "";
    }
    setSelected(text);
  };

  const sharingSelection = selected.length > 0;
  const text = sharingSelection
    ? `${plainText(selected)}\n\n— ${topicTitle}`
    : topicShareText({ topicTitle, className: classTitle, date, bodies });
  const subject = topicTitle;

  const open = (href: string) => window.open(href, "_blank", "noopener,noreferrer");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy — select the notes and copy them by hand.");
    }
  };

  const mail = () => {
    if (text.length > MAILTO_SAFE_LENGTH) {
      // Past this some mail clients drop the body without saying so. Better to
      // hand over the clipboard than to open an empty draft.
      void copy();
      toast.info("Too long for a mail draft — copied instead, paste it into the mail.");
      return;
    }
    open(mailtoHref(subject, text));
  };

  return (
    <DropdownMenu onOpenChange={captureSelection}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="Share">
          <Share2Icon /> Share
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal text-muted-foreground">
          {sharingSelection ? (
            <span className="flex items-start gap-1.5">
              <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-success" />
              Sharing what you highlighted
            </span>
          ) : (
            "Sharing this whole topic"
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => open(whatsappHref(text))}>
          <MessageSquareIcon /> WhatsApp
        </DropdownMenuItem>
        <DropdownMenuItem onClick={mail}>
          <MailIcon /> Email
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copy()}>
          <CopyIcon /> Copy text
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
