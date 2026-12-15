/** Persisted pool-cooldown override, published only after the atomic save. */
export declare class PoolCooldown {
    private readonly path;
    private current;
    private writes;
    constructor(path?: string);
    /** The explicit override, or `undefined` to follow `pool.cooldown`. */
    get(): boolean | undefined;
    set(cooldown: boolean): Promise<void>;
}
