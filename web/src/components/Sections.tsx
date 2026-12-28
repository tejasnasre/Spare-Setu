import Image from "next/image";
import { Camera, Mic, ScanLine, Search } from "lucide-react";
import { PhoneScreen } from "@/components/PhoneScreen";
import { SITE_LINKS } from "@/config/links";
import { APP_SCREENS } from "@/config/media";

export function Problem() {
  return (
    <section className="problem wrap">
      <h2>One small bearing can stop a whole factory. The same bearing may be on a shelf nearby.</h2>
      <p>
        That stock sits in paper registers and Excel sheets, so nobody can find
        it in time. Spare Setu asks the people around you. It alerts the five
        best matches first, then searches wider if nobody replies.
      </p>
    </section>
  );
}

export function SubstituteCheck() {
  return (
    <section className="substitute" aria-labelledby="substitute-title">
      <div className="wrap substitute-grid">
        <div>
          <h2 id="substitute-title">Know if another bearing will fit</h2>
          <p>
            The app compares bore, outer diameter, width and seal against a
            hand-checked bearing table. Here the size matches but the seal
            differs, so the order stays locked until a technician approves it.
          </p>
          <p>AI can explain the result. It cannot change it.</p>
        </div>
        <Image
          className="crop"
          src={APP_SCREENS.substituteOffer.src}
          alt={APP_SCREENS.substituteOffer.alt}
          width={1000}
          height={1234}
        />
      </div>
    </section>
  );
}

const SEARCH_WAYS = [
  { icon: Search, title: "Type it", body: "A part number, a name or a brand." },
  { icon: Mic, title: "Say it", body: "Speak in English, Hindi or Marathi. Your voice is turned into text on the phone." },
  { icon: ScanLine, title: "Scan it", body: "Point at a barcode or QR code on the label." },
  { icon: Camera, title: "Photograph it", body: "Use a picture of the part to find similar listings." },
] as const;

export function SearchWays() {
  return (
    <section className="search wrap" aria-labelledby="search-title">
      <div>
        <h2 id="search-title">Search without knowing the part number</h2>
        <dl>
          {SEARCH_WAYS.map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <dt>
                <Icon size={22} aria-hidden="true" />
                {title}
              </dt>
              <dd>{body}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="search-window">
        <PhoneScreen screen={APP_SCREENS.search} />
      </div>
    </section>
  );
}

export function PrivateSellers() {
  return (
    <section className="private wrap" aria-labelledby="private-title">
      <h2 id="private-title">Sell to a rival without showing your name first</h2>
      <Image
        className="crop"
        src={APP_SCREENS.privateSeller.src}
        alt={APP_SCREENS.privateSeller.alt}
        width={1000}
        height={636}
      />
      <p>
        A factory in private mode can answer a request with its name hidden.
        When the buyer accepts, the seller sees who is asking and chooses to
        confirm or decline.
      </p>
    </section>
  );
}

export function StockTools() {
  return (
    <section className="stock" aria-labelledby="stock-title">
      <div className="wrap stock-grid">
        <PhoneScreen screen={APP_SCREENS.stock} />
        <div>
          <h2 id="stock-title">Put your shelf online without typing it all</h2>
          <ul>
            <li>Photograph a page of your stock register and edit the rows it finds.</li>
            <li>Scan box labels one after another.</li>
            <li>Import a CSV file.</li>
            <li>See which parts nearby buyers asked for, so you know what to keep.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/** Links out because the video owner has turned off playback on other websites. */
export function DemoVideo() {
  return (
    <section id="video" className="video wrap" aria-labelledby="video-title">
      <h2 id="video-title">See a request go from post to pickup</h2>
      <a className="button button-accent" href={SITE_LINKS.youtubeVideoUrl}>
        Watch on YouTube
      </a>
    </section>
  );
}
