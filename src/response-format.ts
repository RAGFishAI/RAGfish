export const DUAL_FORMAT_INSTRUCTION = [
    'Response format:',
    'Reply with a JSON object only, with no markdown fences and no extra commentary.',
    'The object must use these fields: "text", "html", and "data".',
    'Use "text" for the answer. It may use Markdown (headings, lists, tables, or emphasis).',
    'Use "html" only when a skill asks for HTML.',
    'Use "data" only when a skill asks for structured data; it must be a JSON object, never a string.',
    'If "text" is present with "html" or "data", "text" is the short summary and the other field is the richer body.',
    'Set an unused field to null. Do not return any other top-level fields.',
].join(' ');

export type DualFormatReply = {
    text: string | null;
    html: string | null;
    data: Record<string, unknown> | null;
};

const HTML_STRUCTURE = /<\/?[a-z][\s\S]*>/i;

export function looksLikeHtml(value: string): boolean {
    return HTML_STRUCTURE.test(value);
}

function asNullableString(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function asNullableObject(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    return value as Record<string, unknown>;
}

const VALID_ESCAPES = new Set(['"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u']);
const CONTROL_ESCAPES: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' };

function nextSignificantChar(text: string, from: number): string | undefined {
    for (let index = from; index < text.length; index++) {
        if (!/\s/.test(text[index])) {
            return text[index];
        }
    }
    return undefined;
}

export function repairJsonText(text: string): string {
    let output = '';
    let inString = false;
    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (!inString) {
            if (char === '"') {
                inString = true;
            }
            output += char;
            continue;
        }
        if (char === '\\') {
            const next = text[index + 1];
            if (next !== undefined && VALID_ESCAPES.has(next)) {
                output += char + next;
                index++;
            } else {
                output += '\\\\';
            }
            continue;
        }
        if (char === '"') {
            const following = nextSignificantChar(text, index + 1);
            if (following === undefined || [',', '}', ']', ':'].includes(following)) {
                inString = false;
                output += char;
            } else {
                output += '\\"';
            }
            continue;
        }
        output += CONTROL_ESCAPES[char] ?? (char < ' ' ? '' : char);
    }
    return output;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
    try {
        const parsed = JSON.parse(text) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return null;
        }
        return parsed as Record<string, unknown>;
    } catch {
        return null;
    }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end <= start) {
        return null;
    }

    const json = candidate.slice(start, end + 1);
    return parseJsonObject(json) ?? parseJsonObject(repairJsonText(json));
}

export function parseDualFormatResponse(raw: string): DualFormatReply {
    const parsed = extractJsonObject(raw);
    if (
        parsed
        && ('text' in parsed || 'html' in parsed || 'data' in parsed)
    ) {
        const text = asNullableString(parsed.text);
        const html = asNullableString(parsed.html);
        const data = asNullableObject(parsed.data);
        if (text || html || data) {
            return { text, html, data };
        }
    }

    const prose = raw.trim();
    if (!prose) {
        return { text: null, html: null, data: null };
    }
    if (looksLikeHtml(prose)) {
        return { text: null, html: prose, data: null };
    }
    return { text: prose, html: null, data: null };
}

export function serializeDualFormatHistory(
    reply: Pick<DualFormatReply, 'text' | 'html'>,
): string {
    return JSON.stringify({
        text: reply.text,
        html: reply.html,
    });
}

export function withDualFormatInstruction(systemPrompt: string): string {
    const trimmed = systemPrompt.trim();
    if (!trimmed) {
        return DUAL_FORMAT_INSTRUCTION;
    }
    if (trimmed.includes(DUAL_FORMAT_INSTRUCTION)) {
        return trimmed;
    }
    return `${trimmed}\n\n${DUAL_FORMAT_INSTRUCTION}`;
}
