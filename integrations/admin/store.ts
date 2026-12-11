import { contentRoot } from '../../src/lib/content-root.ts';
import { createStore } from '../../src/lib/store/index.ts';
import { site } from '../../src/site.config.ts';

/** The store the editor writes through: PILLEUM_CONTENT_DIR, or ./content. */
export const store = createStore({ root: contentRoot(), images: site.images });
