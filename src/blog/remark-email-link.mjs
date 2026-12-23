import { EMAIL_SIGNUP_URL } from "./email.mjs";

/**
 * Markdown cannot set `rel`, and the content gate refuses an outside link without it. This sets it on the weekly
 * email's sign-up link and on nothing else, so any other outside link in a post still fails the gate.
 */
export function remarkEmailLink() {
  const walk = (node) => {
    if (node.type === "link" && node.url === EMAIL_SIGNUP_URL) {
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, rel: "noopener noreferrer" } };
    }
    for (const child of node.children ?? []) walk(child);
  };
  return walk;
}
