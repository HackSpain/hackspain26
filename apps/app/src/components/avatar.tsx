import { CircleUserRound } from "lucide-react";
import {
  Avatar as AvatarRoot,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

export function initialsOf(name: string | null | undefined): string {
  return (
    name
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("")
      .toUpperCase() ?? ""
  );
}

/**
 * Profile picture with an initials fallback. `src` is either our own
 * /api/files path or the GitHub avatar URL.
 */
export function Avatar({
  name,
  src,
  className,
  textClassName,
}: {
  name?: string | null;
  src?: string | null;
  className?: string;
  textClassName?: string;
}) {
  const initials = initialsOf(name);
  return (
    <AvatarRoot className={className} aria-hidden>
      {src ? (
        <AvatarImage
          src={src}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          decoding="async"
        />
      ) : null}
      <AvatarFallback>
        {initials ? (
          <span className={textClassName}>{initials}</span>
        ) : (
          <CircleUserRound className="size-1/2" />
        )}
      </AvatarFallback>
    </AvatarRoot>
  );
}
