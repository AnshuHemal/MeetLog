import { siteConfig } from "@/config/site";

export function ContactLink() {
  return (
    <a href={`mailto:${siteConfig.contactEmail}`} className="break-words font-medium text-primary underline-offset-4 hover:underline">
      {siteConfig.contactEmail}
    </a>
  );
}
