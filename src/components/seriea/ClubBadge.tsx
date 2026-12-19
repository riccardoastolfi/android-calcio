import type { ClubRecord } from "../../data/schema";

const SIZE_CLASSES = {
  sm: "h-6 w-6 text-[10px] rounded-md",
  md: "h-8 w-8 text-xs rounded-lg",
  lg: "h-12 w-12 text-base rounded-xl",
} as const;

interface ClubBadgeProps {
  club: ClubRecord;
  size?: keyof typeof SIZE_CLASSES;
}

/** Club abbreviation chip using the documented club colours. */
export default function ClubBadge({ club, size = "md" }: ClubBadgeProps) {
  return (
    <span
      className={`cm-badge inline-flex shrink-0 items-center justify-center font-heading font-bold ${SIZE_CLASSES[size]}`}
      style={{
        backgroundColor: club.documented.primaryColor,
        color: club.documented.secondaryColor,
        boxShadow: `inset 0 0 0 1px ${club.documented.secondaryColor}`,
      }}
      aria-hidden="true"
    >
      {club.documented.abbreviation}
    </span>
  );
}
