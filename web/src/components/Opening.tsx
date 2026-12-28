import { PhoneScreen } from "@/components/PhoneScreen";
import { SITE_LINKS } from "@/config/links";
import { APP_SCREENS } from "@/config/media";

export function Opening() {
  return (
    <section id="top" className="opening">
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
    </section>
  );
}
