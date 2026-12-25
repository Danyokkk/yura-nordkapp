/// <reference types="vite/client" />
/// <reference types="node" />
/** id of this build, see vite.config.ts */
declare const __BUILD__: string;
/** the question the head of the page has already sent to /api/now */
interface Window { first?: Promise<unknown> }
