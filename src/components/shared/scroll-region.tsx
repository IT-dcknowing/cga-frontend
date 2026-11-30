import type { ReactNode } from 'react';

/**
 * Zone à défilement horizontal d'un tableau large (04-UX-UI §5.2, §9 ; WCAG 2.1.1) : nommée et atteignable
 * au clavier, pour que l'on puisse la faire défiler avec les flèches sans souris (étape 9.7).
 */
export function ScrollRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      // Zone à défilement : le focus permet de la faire défiler au clavier.
      tabIndex={0}
      className="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {children}
    </div>
  );
}
