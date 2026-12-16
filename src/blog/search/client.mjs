/**
 * The search bundle's entry, built to /js/blog-search.js and loaded once on every blog page (ADR 1197). The data
 * module is fetched by this one literal, when the reader first focuses or types in the box.
 */
import { mount } from "./box.mjs";

const root = document.querySelector("[data-search]");
if (root) mount(root, () => import("/js/blog-search-index.js"));
