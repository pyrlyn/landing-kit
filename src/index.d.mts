import type { Server } from 'node:http';

export interface AssetManifestEntry {
  path: string;
  size: number;
  sha256: string;
}
export interface ArtifactManifest {
  schemaVersion: 1;
  commit: string;
  fileCount: number;
  totalBytes: number;
  files: AssetManifestEntry[];
}
export declare function safeAssetPath(path: string): string;
export declare function createManifest(dir: string, commit: string): Promise<ArtifactManifest>;
export declare function writeManifest(dir: string, output: string, commit: string): Promise<ArtifactManifest>;
export declare function verifyManifest(dir: string, input: string, commit: string): Promise<ArtifactManifest>;
export declare function createArtifactServer(dir: string): Promise<Server>;
export declare function listenArtifact(dir: string, port: number): Promise<Server>;
export { defineLandingConfig, guardExternalRequests, PLAYWRIGHT_VERSION, type LandingConfigOptions } from './playwright.mjs';
