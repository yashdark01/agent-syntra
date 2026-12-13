export interface Workspace {
  readonly root: string;
}

export interface ResolvedWorkspacePath {
  /** Absolute path that is guaranteed to be inside `root`. */
  absolute: string;
  /** Path relative to the workspace root, using POSIX separators. */
  relative: string;
}
