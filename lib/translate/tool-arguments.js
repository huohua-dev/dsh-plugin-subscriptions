/**
 * A tool call's arguments as JSON text, for storing a call and for sending a
 * stored one back.
 *
 * The harness documents the arguments as a JSON string and runs blank ones as
 * `{}`. Providers are stricter about a history: Meta refuses the whole request
 * when any call in it holds arguments that are not JSON (HTTP 400 "`arguments`
 * must be valid JSON"), and since the history is sent back every time, the
 * session fails until that call is compacted away.
 */
/** The arguments of a call made without any. */
const NO_ARGUMENTS = '{}';
/**
 * The arguments to store for a call the model has finished.
 *
 * Claude streams a call without arguments as no text at all. That is stored as
 * the `{}` it stands for. Everything else is stored as the model wrote it,
 * broken JSON included: the harness reports that to the model, and must not run
 * the tool without arguments instead.
 * @param text - the argument text accumulated from the stream.
 * @returns the arguments of the stored call.
 */
export function storedToolArguments(text) {
    return text.trim().length === 0 ? NO_ARGUMENTS : text;
}
/**
 * The arguments to send for a stored call: always a JSON object.
 *
 * An object is sent byte for byte, which keeps the provider's prompt cache.
 * Blank text (sessions stored before {@link storedToolArguments}), broken JSON
 * and other JSON values are sent as `{}`, as DSH's own adapters do; the call's
 * result already tells the model what was wrong with it.
 * @param raw - the stored arguments.
 * @returns the arguments of the wire call.
 */
export function sentToolArguments(raw) {
    if (typeof raw !== 'string')
        return NO_ARGUMENTS;
    try {
        const parsed = JSON.parse(raw);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed))
            return raw;
    }
    catch {
        // Not JSON: sent without arguments, like any other value that is no object.
    }
    return NO_ARGUMENTS;
}
