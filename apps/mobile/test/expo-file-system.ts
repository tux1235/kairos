/**
 * A stand-in for `expo-file-system`, aliased in by `vitest.config.ts`: the device's file system
 * as a map of URI to text, so a test can hand the app a picked file and read back what it wrote.
 */
export const fileSystemState = {
  files: new Map<string, string>(),
  reset() {
    this.files.clear();
  },
};

export const Paths = { cache: 'file:///cache' };

export class File {
  readonly uri: string;

  constructor(...parts: string[]) {
    this.uri = parts.join('/');
  }

  create(_options?: { overwrite?: boolean }): void {
    fileSystemState.files.set(this.uri, '');
  }

  write(content: string): void {
    fileSystemState.files.set(this.uri, content);
  }

  async text(): Promise<string> {
    const text = fileSystemState.files.get(this.uri);
    if (text === undefined) throw new Error(`No such file: ${this.uri}`);
    return text;
  }
}
