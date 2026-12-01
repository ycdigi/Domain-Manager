import {readSiteSearch} from './site-search-reader'
// Bundling retains the reader's parser dependencies inside Chrome's isolated world.
;(globalThis as typeof globalThis&{__dmSiteSearch?:typeof readSiteSearch}).__dmSiteSearch=readSiteSearch
