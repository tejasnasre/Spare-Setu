import Image from "next/image";
import { PhoneScreen } from "@/components/PhoneScreen";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NAV_LINKS, SITE_LINKS } from "@/config/links";
import { APP_SCREENS } from "@/config/media";

export function Opening() {
  return (
    <header id="top" className="opening">
      <div className="opening-bar">
        <a href="#top" rel="home" className="brand">
          <Image src="/logo.jpg" alt="" width={40} height={40} preload />
          Spare Setu
        </a>
        <nav aria-label="Main">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <ThemeToggle />
      </div>

      <h1>Find the part that stopped your line</h1>
      <p className="opening-context">
        Post one request. Dealers, repair shops and factories near you send
        offers with price, distance and pickup time.
      </p>
      <PhoneScreen screen={APP_SCREENS.home} preload className="opening-phone" />
      <div className="opening-action">
        <a className="button button-ink" href={SITE_LINKS.appDownload.url}>
          Download the app
        </a>
        <p>{SITE_LINKS.appDownload.platform}</p>
      </div>
    </header>
  );
}
