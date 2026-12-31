// Extension points of the pages, the counterpart of worker/extend.ts. How to: docs/extending.md, with a working example in test/extension
import type { Component } from 'vue';
import type { RouteRecordRaw } from 'vue-router';
import type { Lang } from '../shared/i18n/index.ts';
import type { AdminNote } from '../shared/types.ts';
import type { Story } from './lib/admin.ts';
import type { Book } from './lib/guide.ts';

// Where <Extra> stands, and what it passes on:
export type Spot =
  | 'shell' // next to the page content on every page after signing in
  | 'side' // sidebar on a computer, above your own name
  | 'home' // home page, between the trips and the messages
  | 'day' // expenses, above every day: i is which day, sizes how many expenses each day has
  | 'settle' // settling up, between the parts: n is 1, 2 or 3, empty is whether nothing has been recorded yet
  | 'map' | 'places' // above the map, and below the list of places: aiming is whether a spot is being picked, n how many places there are
  | 'me' // My profile, below the contact details
  | 'links' // the links at the bottom of the home and public pages
  | 'settings' // trip and group settings, near the end
  | 'guide'; // title bar of the user guide
export interface Extension {
  pages?: RouteRecordRaw[]; // More pages. One with the name of a built-in page (see src/router.ts) replaces it
  extras?: Partial<Record<Spot, Component>>;
  story?(n: AdminNote): Story | undefined; // How the change log shows the entries your own server code adds
  guide?: Record<Lang, Book>; // Your own user guide instead of the built-in one
}
const list: Extension[] = []; let closed = false;
export const ext: readonly Extension[] = list;
export function extend(e: Extension) { if (closed) throw new Error('extend() was called too late: import the file that calls it before src/main.ts'); list.push(e); }
export const seal = () => { closed = true; };
