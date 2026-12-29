import { SITE_LINKS, TEST_LOGINS } from "@/config/links";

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
        <div className="test-logins">
          <h3>Try it with a test login</h3>
          <dl>
            {TEST_LOGINS.accounts.map(({ role, email }) => (
              <div key={email}>
                <dt>{role}</dt>
                <dd>{email}</dd>
              </div>
            ))}
            <div>
              <dt>Password for all three</dt>
              <dd>{TEST_LOGINS.password}</dd>
            </div>
          </dl>
          <p>Everyone shares these accounts, so don’t enter real business details.</p>
        </div>
      </div>
    </section>
  );
}
