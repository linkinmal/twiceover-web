/**
 * The search bundle's entry, built to /js/blog-search.js and loaded once on every blog page (ADR 1197). The data
 * module is fetched by this one literal, when the reader first focuses or types in the box.
 */
import { mount } from "./box.mjs";

// The bar's box, and on a post, game or tool page the one at its end. Both share the one module.
const load = () => import("/js/blog-search-index.js");
for (const root of document.querySelectorAll("[data-search]")) mount(root, load);
