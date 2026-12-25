/** Where a discovery answer came from. */
export type SystemProxySource = 'macos-scutil' | 'windows-registry' | 'env' | 'none';
/** Credentials a proxy origin requires, kept on the host side only. */
export interface SystemProxyAuth {
    username: string;
    password: string;
}
/** One discovery result. */
export interface SystemProxyInfo {
    /** Whether a usable HTTP(S) proxy origin was found. */
    found: boolean;
    /** Proxy origin (`http://host:port`), when {@link found}. */
    url?: string;
    /**
     * Credentials for {@link url}, when the OS reports an authenticated proxy.
     * Host-side only: the settings page is served a copy without them.
     */
    auth?: SystemProxyAuth;
    /** Hosts the OS says must bypass the proxy, loopback entries included. */
    bypass: string[];
    /** Which probe produced this answer. */
    source: SystemProxySource;
    /** Why discovery could not answer, when it could not. */
    error?: string;
}
/**
 * Hosts that must never reach a proxy. Loopback callbacks (OAuth redirect
 * listeners) and the host machine itself are always local; sending them
 * through a proxy makes a healthy proxy look broken.
 */
export declare const LOOPBACK_BYPASS: readonly string[];
/** Fold the OS bypass entries and the mandatory loopback ones into one list. */
export declare function mergeBypass(...lists: ReadonlyArray<readonly string[] | undefined>): string[];
/**
 * Parse `scutil --proxy`. The output is an Apple plist-ish dictionary with a
 * nested `ExceptionsList` array; only the flat keys and that array matter.
 * @param text - the command's stdout.
 * @returns the discovery result (never throws).
 */
export declare function parseScutilProxy(text: string): SystemProxyInfo;
/**
 * Parse `reg query "<Internet Settings>"`, the WinINET proxy store.
 * `ProxyServer` is either `host:port` or a per-scheme list
 * (`http=h:p;https=h:p`); `ProxyOverride` is a `;`-separated bypass list.
 * @param text - the command's stdout.
 * @returns the discovery result (never throws).
 */
export declare function parseWindowsProxyOutput(text: string): SystemProxyInfo;
/**
 * Parse the conventional proxy environment variables.
 * @param env - the process environment (or a stand-in in tests).
 * @returns the discovery result (never throws).
 */
export declare function parseEnvProxy(env: Record<string, string | undefined>): SystemProxyInfo;
/**
 * Ask the operating system for its proxy configuration.
 * @returns the discovery result; a probe failure is reported, never thrown.
 */
export declare function detectSystemProxy(): Promise<SystemProxyInfo>;
