export interface NavbarMenuLink {
  href: string;
  label: string;
  comingSoon?: boolean;
}

export const primaryMenuLinks: NavbarMenuLink[] = [
  { href: "/", label: "HOME" },
  { href: "/projects", label: "WORK" },
  { href: "/about", label: "ABOUT" },
  { href: "/contact", label: "CONTACT", comingSoon: true },
];
