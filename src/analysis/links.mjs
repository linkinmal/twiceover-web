/**
 * The only addresses a captured page may link to (Security P-3): sec.gov, the hosts the product's two
 * narrative readers are limited to (twiceover-app `MACRO_NARRATIVE_DOMAIN_ALLOWLIST`, copied here, so a host
 * the product adds is refused until it is added here too), and the fixed credit links. https only.
 */
import { DATA_CREDIT_URL } from "../data-credit.mjs";

export const SOURCE_HOSTS = Object.freeze([
  "sec.gov",
  "federalreserve.gov",
  "ecb.europa.eu",
  "bea.gov",
  "treasury.gov",
  "cbo.gov",
  "whitehouse.gov",
  "bls.gov",
  "congress.gov",
  "federalregister.gov",
  "eur-lex.europa.eu",
  "ustr.gov",
  "financialresearch.gov",
  "fdic.gov",
  "eia.gov",
  "usda.gov",
  "cdc.gov",
  "ecdc.europa.eu",
]);

/**
 * A printed report date links the company's own announcement (PM's scope, item 4). Those are hand-entered in
 * stocks.mjs, never captured, and their hosts are this closed list: a new host is a line here, on a pull request.
 */
export const REPORT_SOURCE_HOSTS = Object.freeze(["sec.gov", "jpmorganchase.com", "investor.bankofamerica.com", "ir.netflix.net", "investor.pypl.com"]);

export const WORLD_BANK_GEP = "https://datacatalog.worldbank.org/search/dataset/0037888/global-economic-prospects";
export const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
export const EDGAR_URL = "https://www.sec.gov/edgar";

export const CREDIT_LINKS = Object.freeze([DATA_CREDIT_URL, EDGAR_URL, WORLD_BANK_GEP, CC_BY]);

/** The host of a plain https address, or null: no other scheme, no login, no port. */
function hostOf(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  return url.hostname.toLowerCase();
}

const under = (host, domains) => host !== null && domains.some((d) => host === d || host.endsWith(`.${d}`));

export function isAllowedLink(href) {
  if (CREDIT_LINKS.includes(href)) return true;
  const host = hostOf(href);
  if (under(host, ["ofac.treasury.gov"])) return false;
  return under(host, SOURCE_HOSTS);
}

export const isSecLink = (href) => under(hostOf(href), ["sec.gov"]);
export const isReportSource = (href) => under(hostOf(href), REPORT_SOURCE_HOSTS);
