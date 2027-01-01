import type { SiteConfig } from "../../lib/api";
import { BINS, type Bin } from "../../lib/bins";
import { BasketMessage, BigBasket } from "../basket";
import { BinIcon } from "../drawer/bin-icon";
import { AuthForm } from "./auth-form";

const TRIPS: [string, Bin][] = [
  ["A screenshot of a pasta recipe", "recipes"],
  ["A crumpled dinner receipt", "receipts"],
  ["Nineteen photos of the dog", "pets"],
  ["Concert tickets for March", "events"],
  ["That lamp you liked", "shopping"],
];

export function Landing({ site, onSignedIn }: { site: SiteConfig; onSignedIn: () => void }) {
  return (
    <div className="landing">
      <section className="hero">
        <div className="wide">
          <div>
            <h1>Toss it in Your Basket. It gets sorted for you.</h1>
            <p>Photos, screenshots, PDFs, links and notes. Each one is looked at, named and put in the right Bin, so you can find it again.</p>
            <BigBasket className="hero-basket" />
          </div>
          <AuthForm site={site} onSignedIn={onSignedIn} />
        </div>
      </section>
      <section className="trips">
        <div className="wide">
          <h2>You add it. It knows where it goes.</h2>
          <ul>{TRIPS.map(([what, bin]) => <li key={bin}><span>{what}</span><BinIcon bin={bin} filled /><b>{BINS[bin].label}</b></li>)}</ul>
        </div>
      </section>
      <section className="facts">
        <div className="wide">
          <div className="meet"><BasketMessage message="Hi, I'm Basket! Close the page whenever you like. I'll keep sorting." /></div>
          <dl>
            <div><dt>Search what's inside</dt><dd>Totals, dates, addresses and the words in a screenshot can all be searched.</dd></div>
            <div><dt>Your call is final</dt><dd>Move something to another Bin and it stays there.</dd></div>
            <div><dt>Only yours</dt><dd>Nobody else can open your basket, and you can delete it all at any time.</dd></div>
            <div><dt>Free to use</dt><dd>{site.sortsPerMonth} things sorted each month. Anything more is saved and sorted the next month.</dd></div>
          </dl>
        </div>
      </section>
      <footer className="wide"><a href="/privacy">Privacy</a><a href="/terms">Terms</a>{site.contactEmail && <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>}</footer>
    </div>
  );
}
