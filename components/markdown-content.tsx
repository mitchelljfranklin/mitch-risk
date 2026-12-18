import { renderSafeMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";

type MarkdownContentProps = {
  markdown: string;
  className?: string;
  id?: string;
};

export function MarkdownContent({
  markdown,
  className,
  id,
}: MarkdownContentProps) {
  return (
    <div
      id={id}
      dir="auto"
      className={cn(
        "text-foreground text-sm leading-relaxed break-words",
        "[&_a]:text-primary-text [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:no-underline",
        "[&_blockquote]:border-border [&_blockquote]:text-muted-foreground [&_blockquote]:my-3 [&_blockquote]:border-s-2 [&_blockquote]:ps-4",
        "[&_code]:bg-muted [&_code]:rounded [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs",
        "[&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h1:first-child]:mt-0",
        "[&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2:first-child]:mt-0",
        "[&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-base [&_h3]:font-semibold [&_h3:first-child]:mt-0",
        "[&_h4]:mt-3 [&_h4]:mb-1 [&_h4]:text-sm [&_h4]:font-semibold [&_h4:first-child]:mt-0",
        "[&_hr]:border-border [&_hr]:my-4",
        "[&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
        "[&_pre]:bg-muted [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
        "[&_strong]:text-foreground [&_strong]:font-semibold",
        "[&_td]:border-border [&_th]:border-border [&_th]:bg-muted/50 [&_table]:my-3 [&_table]:w-full [&_table]:text-xs [&_td]:border [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-start",
        "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-5",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(markdown) }}
    />
  );
}
