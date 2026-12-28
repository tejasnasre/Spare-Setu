import { SITE_LINKS } from "@/config/links";

export function Downloads() {
  const { appDownload, dataBridgeDownload } = SITE_LINKS;

  return (
    <section id="download" className="downloads" aria-labelledby="download-title">
      <div className="wrap downloads-grid">
        <div>
          <h2 id="download-title">Get the app before the next breakdown</h2>
          <a className="button button-ink" href={appDownload.url}>
            {appDownload.label}
          </a>
          <p>{appDownload.platform}. In English, हिन्दी and मराठी.</p>
        </div>
        <div className="downloads-second">
          <h3>Stock in Excel?</h3>
          <a className="button button-outline" href={dataBridgeDownload.url}>
            {dataBridgeDownload.label}
          </a>
          <p>{dataBridgeDownload.platform}. Reads .xlsx and .xlsm files.</p>
        </div>
      </div>
    </section>
  );
}
