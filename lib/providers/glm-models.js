import { proxiedFetch } from '../http.js';
/** OpenAI-compatible API root per station (no `/api/paas/v4` suffix). */
function rootOf(station) {
    return station === 'zai' ? 'https://api.z.ai' : 'https://open.bigmodel.cn';
}
/**
 * List the account's Coding Plan models.
 * @param session - the minted-key session.
 * @param fetchFn - transport (injectable for tests).
 * @param signal - caller cancellation.
 * @returns model IDs in server order; throws when the endpoint fails or is empty.
 */
export async function fetchGlmModels(session, fetchFn = proxiedFetch, signal) {
    const response = await fetchFn(`${rootOf(session.station)}/api/paas/v4/models`, {
        redirect: 'error',
        headers: { 'authorization': `Bearer ${session.accessToken}`, 'accept': 'application/json' },
        ...signal === undefined ? {} : { signal },
    });
    if (!response.ok)
        throw new Error(`GLM model discovery failed (HTTP ${String(response.status)})`);
    const body = await response.json();
    const rows = Array.isArray(body.data) ? body.data : [];
    const ids = [];
    const seen = new Set();
    for (const row of rows) {
        if (typeof row !== 'object' || row === null)
            continue;
        const id = row.id;
        if (typeof id !== 'string' || id.length === 0 || seen.has(id))
            continue;
        if (!/^glm-5(?:[.-]|$)/i.test(id) || /-legal$/i.test(id))
            continue;
        seen.add(id);
        ids.push(id);
    }
    if (ids.length === 0)
        throw new Error('GLM model discovery returned no coding-plan models');
    return ids;
}
