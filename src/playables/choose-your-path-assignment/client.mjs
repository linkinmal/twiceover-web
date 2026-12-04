/**
 * Block script for "Choose your path: assignment" (ADR 1088 Decision 1). Bundled to
 * public/js/blog-choose-your-path-assignment.js. It hands the page root and the tree the build printed from
 * (assignment.mjs) to the kit's branching step, which plays it. Nothing is sent, stored or read from the address.
 */
import { mount } from "../_kit/branching-step-client.mjs";
import { TREE } from "./assignment.mjs";

/** @param {Element} root the [data-br-root] element */
export const init = (root) => mount(root, TREE);

if (typeof document !== "undefined") {
  for (const root of document.querySelectorAll("[data-br-root]")) init(root);
}
