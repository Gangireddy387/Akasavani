"use client";

import { splitLinkedText, openHref } from "@/shared/utils/linkify";

export function LinkedText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const parts = splitLinkedText(text);
  return (
    <p className={className}>
      {parts.map((part, index) =>
        part.type === "link" ? (
          <a
            key={`${part.href}-${index}`}
            className="linked-text-url"
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openHref(part.href);
            }}
          >
            {part.value}
          </a>
        ) : (
          <span key={`t-${index}`}>{part.value}</span>
        ),
      )}
    </p>
  );
}
