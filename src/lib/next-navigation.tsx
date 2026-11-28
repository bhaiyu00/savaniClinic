'use client';

import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ComponentProps, ReactNode } from 'react';
import { useCallback } from 'react';

type LinkProps = Omit<ComponentProps<typeof NextLink>, 'href'> & { to: string };

export function Link({ to, ...props }: LinkProps) {
  return <NextLink href={to} {...props} />;
}

type NavLinkProps = Omit<ComponentProps<typeof NextLink>, 'href' | 'className'> & {
  to: string;
  end?: boolean;
  className?: string | ((state: { isActive: boolean; isPending: boolean; isTransitioning: boolean }) => string);
  children: ReactNode;
};

export function NavLink({ to, end = false, className, children, ...props }: NavLinkProps) {
  const pathname = usePathname();
  const isActive = end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);
  const resolvedClassName =
    typeof className === 'function'
      ? className({ isActive, isPending: false, isTransitioning: false })
      : className;

  return (
    <NextLink href={to} className={resolvedClassName} aria-current={isActive ? 'page' : undefined} {...props}>
      {children}
    </NextLink>
  );
}

export function useNavigate() {
  const router = useRouter();

  return useCallback(
    (href: string, options?: { replace?: boolean }) => {
      if (options?.replace) {
        router.replace(href);
      } else {
        router.push(href);
      }
    },
    [router]
  );
}
