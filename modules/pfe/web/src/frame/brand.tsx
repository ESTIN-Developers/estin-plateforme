import Image from 'next/image';

/**
 * Marque de l'en-tête : logo PFE et nom de l'application (ancienne application : `Marque`). Le
 * logo, toujours visible, se charge tout de suite (`preload`), jamais en différé.
 */
export function Brand({ href }: { href: string }) {
  return (
    <a className="brand" href={href}>
      <Image
        src="/logos/pfe-logo-court-inverse.svg"
        alt="PFE"
        width={56}
        height={28}
        unoptimized
        preload
      />
      <span>ESTIN · Gestion des PFE</span>
    </a>
  );
}
