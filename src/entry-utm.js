/**
 * The home page's campaign tags, carried through the entry box (stock-analyst-platform#4715).
 *
 * A visitor who lands on `/?utm_source=x&utm_medium=social&utm_campaign=test` and presses Analyze
 * should reach /go/try with the ticker AND those three keys, so the app can count the campaign.
 * The form is still a plain GET to /go/try: this adds up to three hidden fields to it, and the
 * Worker's own bounded forwarding (buildAppRedirect) does the rest. Nothing is stored, shown or sent
 * anywhere by this file; with it absent the form is exactly what it was.
 *
 * The values are untrusted, read off the visitor's address bar. Each is held to
 * UTM_VALUE_PATTERN before it becomes a field, and a value that fails is dropped, never trimmed or
 * repaired. Only the three keys in ENTRY_UTM_KEYS are ever read; ci/check-entry-box.mjs pins both
 * declarations to their exact text.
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
