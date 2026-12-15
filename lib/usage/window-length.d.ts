/** Window lengths used to classify and display reported quota windows. */
export declare const WINDOW_LENGTH_MS: {
    readonly fiveHour: number;
    readonly weekly: number;
    readonly monthlyMin: number;
    readonly monthlyMax: number;
};
/** Shared ±5% tolerance for provider classification, tracking and compact labels. */
export declare function matchesWindow(value: number, expected: number): boolean;
