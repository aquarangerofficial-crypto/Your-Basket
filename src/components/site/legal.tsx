/**
 * DRAFTS. They describe what the software does today. Have them checked by someone
 * qualified where you operate before opening to the public, and keep them true as it changes.
 */
import type { ReactNode } from "react";
import type { SiteConfig } from "../../lib/api";

function Page({ title, children }: { title: string; children: ReactNode }) {
  return <main className="legal"><p><a href="/">Your Basket</a></p><h1>{title}</h1>{children}</main>;
}
const who = (s: SiteConfig) => s.operator || "the operator of this site";
const Contact = ({ site }: { site: SiteConfig }) => site.contactEmail ? <p>Questions? Write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.</p> : null;

export function Privacy({ site }: { site: SiteConfig }) {
  return (
    <Page title="Privacy">
      <p>Your Basket is run by {who(site)}. This page says what it keeps, who else sees it, and how to remove it.</p>
      <h2>What is kept</h2>
      <p>Your email address and, if you use one, your password in scrambled form. The files, links and notes you add, with the names, Bins, text and details found in them. How many things you've had sorted each month. If you turn on notifications, the address your device gives for them. While you're signed in, the internet address and browser you use, to keep your account safe.</p>
      <h2>How sorting works</h2>
      <p>To sort something, it is sent to Anthropic, the company that makes the Claude AI, which looks at it and sends back a description. Location and camera details are removed from photos first. For a PDF, only the first five pages are sent. Anthropic may keep what is sent for a limited time under its own terms. People are described only in general terms, never identified.</p>
      <h2>Who else is involved</h2>
      <p>The companies that host this site, its database and its files{site.email && ", and the one that delivers its emails"}{site.google && ", and Google if you sign in with it"}. They handle your data only to provide that service. Nothing is sold, and there are no ads or trackers. The only cookies are the ones that keep you signed in.</p>
      <h2>Removing things</h2>
      <p>What you take out of your basket is deleted from storage shortly afterwards. Deleting your account, under Your account, removes it and everything in it. Copies in backups, if the host keeps them, disappear as those expire.</p>
      <h2>Before you add something</h2>
      <p>Only add what you have the right to share, and think twice about very sensitive documents. Your Basket isn't meant for children under 13, or under the age your country requires.</p>
      <Contact site={site} />
    </Page>
  );
}
export function Terms({ site }: { site: SiteConfig }) {
  return (
    <Page title="Terms">
      <p>These are the terms for using Your Basket, run by {who(site)}. By creating an account you agree to them.</p>
      <h2>Your things stay yours</h2>
      <p>You keep all rights to what you add. You allow it to be stored and processed only as needed to run Your Basket for you, as the <a href="/privacy">privacy page</a> describes.</p>
      <h2>Fair use</h2>
      <p>Don't add anything illegal or anything you have no right to have, don't try to get into other people's baskets, and don't get around the limits. Accounts that do can be closed.</p>
      <h2>Sorting can be wrong</h2>
      <p>AI does the sorting, and it makes mistakes. Check amounts, dates and other details before you rely on them. Your Basket isn't a backup: keep your own copies of anything important.</p>
      <h2>Changes</h2>
      <p>Your Basket is provided as it is. Features and limits can change, and if it ever closes you'll get fair notice to save your things. You can stop and delete your account at any time.</p>
      <Contact site={site} />
    </Page>
  );
}
