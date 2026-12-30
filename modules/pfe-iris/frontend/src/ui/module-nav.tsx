import styles from './ui.module.css';

export interface ModuleNavItem {
  href: string;
  label: string;
  active?: boolean;
}

export interface ModuleNavProps {
  items: ModuleNavItem[];
}

export function ModuleNav({ items }: ModuleNavProps) {
  return (
    <nav aria-label="Navigation du module PFE IRIS" className={styles['nav']}>
      {items.map((item) => (
        <a
          key={item.href}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          className={`${styles['navLink'] ?? ''} ${item.active ? (styles['navLinkActive'] ?? '') : ''}`}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
