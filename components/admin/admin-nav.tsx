'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { LayoutDashboard, Building2, Store, HardDrive, SlidersHorizontal, Cpu, KeyRound, CircleDollarSign, Search, Brain, Wrench, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

type AdminNavItem = { href: string; key: string; icon: LucideIcon; exact?: boolean };

// Super-Admin navigation grouped by FUNCTIONAL DOMAIN (not a flat page-per-feature
// list). Add a new admin surface under the right domain, not as a new top-level
// item. Section labels live in messages at `admin.nav.sections.*`.
export const ADMIN_NAV_SECTIONS: { sectionKey: string; items: AdminNavItem[] }[] = [
  {
    sectionKey: 'overview',
    items: [{ href: '/admin', key: 'overview', icon: LayoutDashboard, exact: true }],
  },
  {
    sectionKey: 'tenants',
    items: [{ href: '/admin/companies', key: 'companies', icon: Building2 }],
  },
  {
    sectionKey: 'aiGateway',
    items: [
      { href: '/admin/models', key: 'models', icon: Cpu },
      { href: '/admin/providers', key: 'providers', icon: KeyRound },
      { href: '/admin/knowledge', key: 'knowledge', icon: Brain },
      { href: '/admin/tools', key: 'tools', icon: Wrench },
    ],
  },
  {
    sectionKey: 'integrations',
    items: [{ href: '/admin/search', key: 'search', icon: Search }],
  },
  {
    sectionKey: 'commerce',
    items: [
      { href: '/admin/pricing', key: 'pricing', icon: CircleDollarSign },
      { href: '/admin/plans', key: 'plans', icon: HardDrive },
      { href: '/admin/services', key: 'services', icon: Store },
    ],
  },
  {
    sectionKey: 'platform',
    items: [{ href: '/admin/settings', key: 'settings', icon: SlidersHorizontal }],
  },
];

// Flat list (for the phone strip) derived from the sections — one source of truth.
export const ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_SECTIONS.flatMap((s) => s.items);

export function AdminNav() {
  const t = useTranslations('admin.nav');
  const path = usePathname();
  return (
    <nav className="flex-1 space-y-4 p-4">
      {ADMIN_NAV_SECTIONS.map((section) => (
        <div key={section.sectionKey} className="space-y-1">
          <p className="px-3 pb-0.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
            {t(`sections.${section.sectionKey}`)}
          </p>
          {section.items.map(({ href, key, icon: Icon, exact }) => {
            const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-gradient-brand-soft text-primary ring-1 ring-primary/20'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" />
                {t(key)}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
