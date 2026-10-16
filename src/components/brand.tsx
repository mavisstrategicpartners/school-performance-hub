import Image from "next/image";
import Link from "next/link";

// Brand marks. The MSP vendor logo is currently used as the product mark (see
// docs/architecture.md); its alt text names it as such. Assets live in public/brand/.

// Header: logo top-left at 32 px, wordmark from md up, both linking to "/" (the router decides
// where each person lands).
export function BrandMark() {
  return (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-2"
      aria-label="School Performance Hub home"
    >
      <Image
        src="/brand/logo-header.png"
        alt="MSP"
        width={32}
        height={32}
        priority
        data-testid="brand-logo"
      />
      <span className="hidden text-sm font-semibold md:inline">School Performance Hub</span>
    </Link>
  );
}

// Sign-in and the other auth screens: logo centred above the card at 56 px, wordmark below.
export function BrandLockup() {
  return (
    <div className="flex flex-col items-center gap-2">
      <Image
        src="/brand/logo-login.png"
        alt="MSP"
        width={56}
        height={56}
        priority
        data-testid="brand-logo"
      />
      <p className="text-center text-sm font-semibold tracking-wide whitespace-nowrap">
        School Performance Hub
      </p>
    </div>
  );
}
