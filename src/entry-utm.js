/**
 * The visitor's own campaign tags, carried into the app: from the home page's entry box
 * (stock-analyst-platform#4715) and two Connect links (stock-analyst-platform#4746), and from /book's ways in
 * (stock-analyst-platform#4707, carryVisitorUtm below).
 *
 * A visitor who lands on `/?utm_source=x&utm_medium=social&utm_campaign=test` and presses Analyze
 * should reach /go/try with the ticker AND those three keys, so the app can count the campaign.
 * The form is still a plain GET to /go/try: this adds up to three hidden fields to it, and the
 * Worker's own bounded forwarding (buildAppRedirect) does the rest. Connect gets the same three keys on
 * its address. Nothing is stored, shown or sent anywhere by this file; with it absent the form and the
 * links are exactly what they were.
 *
 * The values are untrusted, read off the visitor's address bar. Each is held to
 * UTM_VALUE_PATTERN before it becomes a field or a query key, and a value that fails is dropped, never
 * trimmed or repaired. Only the three keys in ENTRY_UTM_KEYS are ever read; ci/check-entry-box.mjs pins
 * both declarations to their exact text.
 */
export const ENTRY_UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"];
export const UTM_VALUE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** The tags in a query string that pass the bound, as [key, value] pairs. */
export function readEntryUtm(search) {
  const params = new URLSearchParams(search);
  const tags = [];
  for (const key of ENTRY_UTM_KEYS) {
    const raw = params.get(key);
    if (raw !== null && UTM_VALUE_PATTERN.test(raw)) tags.push([key, raw]);
  }
  return tags;
}

/** Add one hidden field per surviving tag to the entry form. Returns how many were added. */
export function mountEntryUtm(form, search = window.location.search) {
  if (!form) return 0;
  const tags = readEntryUtm(search);
  for (const [name, value] of tags) {
    const field = form.ownerDocument.createElement("input");
    field.type = "hidden";
    field.name = name;
    field.value = value;
    form.append(field);
  }
  return tags.length;
}

/**
 * Add the surviving tags to the home page's own Connect links (`/go/connect?at=…`), whose path and `at`
 * are written in the page. Returns how many links were tagged.
 */
export function tagConnectLinks(root, search = window.location.search) {
  const tags = readEntryUtm(search);
  if (tags.length === 0) return 0;
  const links = root.querySelectorAll('a[href^="/go/connect?at="]');
  const query = new URLSearchParams(tags).toString();
  for (const link of links) link.setAttribute("href", `${link.getAttribute("href")}&${query}`);
  return links.length;
}

/**
 * /book's ways into the app, and /potato's. The page writes its own three tags on its analysis links and its stock box. A
 * visitor who arrived with tags keeps theirs: the page's three come off and the visitor's go on, as one set,
 * so two campaigns are never mixed. The sign-in links carry none of the page's own and gain the visitor's.
 * /potato's box, stock links and link to /book work the same way, and so does the top bar's link on the guessing game a
 * video sends people to (stock-analyst-platform#4776).
 * Arriving without a tag that passes the bound, nothing is touched. `at`, which says the press came from
 * that page, is written in the page and stays either way. Returns how many tags were carried.
 */
export function carryVisitorUtm(root, search = window.location.search) {
  const tags = readEntryUtm(search);
  if (tags.length === 0) return 0;
  for (const link of root.querySelectorAll('a[href^="/go/try?"], a[href^="/book?"], a[href="/go/signin"]')) {
    const [path, query] = link.getAttribute("href").split("?");
    const params = new URLSearchParams(query);
    for (const key of ENTRY_UTM_KEYS) params.delete(key);
    for (const [key, value] of tags) params.append(key, value);
    link.setAttribute("href", `${path}?${params}`);
  }
  const form = root.querySelector("#entry-form");
  if (form) {
    for (const key of ENTRY_UTM_KEYS) form.querySelector(`input[type="hidden"][name="${key}"]`)?.remove();
    mountEntryUtm(form, search);
  }
  return tags.length;
}
