import Image from "next/image";

/** Decorative arched food photograph at the top of a section page. The page's own h1 carries the meaning. */
export function PhotoBanner({ src, className = "" }: { src: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`relative mb-5 h-36 overflow-hidden arch border border-line sm:h-44 ${className}`}>
      <Image src={src} alt="" fill sizes="(min-width: 1024px) 48rem, 100vw" className="photo-settle object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-bg/80 via-bg/10 to-transparent" />
    </div>
  );
}
