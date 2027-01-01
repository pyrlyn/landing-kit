import type { BrowserContext, PlaywrightTestConfig } from '@playwright/test';

export interface LandingConfigOptions {
  artifactDir: string;
  testDir?: string;
  port?: number;
  rendererId: string;
  functionalWidths?: (320 | 768)[];
  functionalMode?: 'matrix' | 'single';
  snapshotNamespace?: string;
  testMatch?: PlaywrightTestConfig['testMatch'];
}

export declare const PLAYWRIGHT_VERSION: '1.66.1';
export declare function defineLandingConfig(options: LandingConfigOptions): PlaywrightTestConfig;
export declare function guardExternalRequests(context: BrowserContext, baseURL: string): Promise<void>;
