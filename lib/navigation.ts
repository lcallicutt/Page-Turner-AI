export type NavItem = {
  title: string;
  href: string;
};

export const marketingNav: NavItem[] = [
  { title: "Features", href: "/features" },
  { title: "Pricing", href: "/pricing" },
  { title: "FAQ", href: "/faq" },
];

export const dashboardNav: NavItem[] = [
  { title: "Overview", href: "/dashboard" },
  { title: "My Books", href: "/dashboard/projects" },
  { title: "Resource Vault", href: "/dashboard/resources" },
  { title: "Account", href: "/dashboard/account" },
];

export const footerNav: NavItem[] = [
  { title: "Features", href: "/features" },
  { title: "Pricing", href: "/pricing" },
  { title: "FAQ", href: "/faq" },
  { title: "Privacy Policy", href: "/privacy" },
  { title: "Terms of Service", href: "/terms" },
  { title: "Refund Policy", href: "/refund-policy" },
];
