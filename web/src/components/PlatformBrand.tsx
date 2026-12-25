import { APP_ROUTES, PLATFORM_NAME } from "../product";
import { cn } from "../ui/cn";

export default function PlatformBrand({
  href = APP_ROUTES.chat,
  className,
}: {
  href?: string;
  className?: string;
}) {
  return (
    <a className={cn("wb-brand", className)} href={href}>
      <span className="wb-brand-mark">P</span>
      <span>
        PenAI<small>{PLATFORM_NAME}</small>
      </span>
    </a>
  );
}
