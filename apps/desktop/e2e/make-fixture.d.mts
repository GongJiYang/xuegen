export interface MadeFixture {
  root: string;
  vault: string;
  home: string;
}

export function makeFixture(root: string): Promise<MadeFixture>;
