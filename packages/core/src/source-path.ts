import { posix } from "node:path";

export const isAbsolute: (path: string) => boolean = (path) => /^([/\\~$]|[A-Za-z]:)/.test(path);

export const nameOf: (source: string) => string = (source) => posix.basename(source, posix.extname(source));
