import { NAV_LINKS, SITE_LINKS } from "@/config/links";

export function Footer() {
  return (
    <footer className="footer wrap">
      <p>
        Spare Setu <span lang="hi">(सेतु)</span> means bridge. Starting in MIDC
        Hingna, Nagpur. Screenshots show demo data.
      </p>
      <nav aria-label="Footer">
        {NAV_LINKS.map((link) => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        ))}
        <a href={SITE_LINKS.repositoryUrl}>GitHub</a>
      </nav>
    </footer>
  );
}
