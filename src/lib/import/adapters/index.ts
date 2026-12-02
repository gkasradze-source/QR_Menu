import { fileAdapter } from './file';
import { posterAdapter } from './poster';
export const adapters = { file: fileAdapter, poster: posterAdapter } as const;
export type AdapterId = keyof typeof adapters;
