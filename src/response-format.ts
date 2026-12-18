export const DUAL_FORMAT_INSTRUCTION = [
    'Response format:',
    'Reply with a JSON object only, with no markdown fences and no extra commentary.',
    'The object must use these fields: "text", "markdown", and "html".',
    'Use "text" for a short plain-language answer with no Markdown or HTML syntax.',
    'Use "markdown" for a structured Markdown answer (headings, lists, tables, or emphasis).',
    'Use "html" for a structured HTML answer when a skill asks for HTML.',
    'You may fill one or more of these fields.',
    'If "text" is present with "markdown" or "html", "text" is the short summary and the other field is the richer body.',
    'Set an unused field to null. Do not return any other top-level fields.',
    'Do not fill both "markdown" and "html" unless a skill asks for both.',
].join(' ');

export type DualFormatReply = {
    text: string | null;
    markdown: string | null;
    html: string | null;
};

const MARKDOWN_STRUCTURE =
    /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```)|\|.+\||\*\*[^*]+\*\*|__[^_]+__|\[[^\]]+]\([^)]+\)/;

const HTML_STRUCTURE = /<\/?[a-z][\s\S]*>/i;

export function looksLikeMarkdown(value: string): boolean {
    return MARKDOWN_STRUCTURE.test(value);
}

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

function extractJsonObject(raw: string): Record<string, unknown> | null {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end <= start) {
        return null;
    }

    try {
        const parsed = JSON.parse(candidate.slice(start, end + 1)) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return null;
        }
        return parsed as Record<string, unknown>;
    } catch {
        return null;
    }
}

export function parseDualFormatResponse(raw: string): DualFormatReply {
    const parsed = extractJsonObject(raw);
    if (parsed && ('text' in parsed || 'markdown' in parsed || 'html' in parsed)) {
        const text = asNullableString(parsed.text);
        const markdown = asNullableString(parsed.markdown);
        const html = asNullableString(parsed.html);
        if (text || markdown || html) {
            return { text, markdown, html };
        }
    }

    const prose = raw.trim();
    if (!prose) {
        return { text: null, markdown: null, html: null };
    }
    if (looksLikeHtml(prose)) {
        return { text: null, markdown: null, html: prose };
    }
    if (looksLikeMarkdown(prose)) {
        return { text: null, markdown: prose, html: null };
    }
    return { text: prose, markdown: null, html: null };
}

export function serializeDualFormatHistory(reply: DualFormatReply): string {
    return JSON.stringify({
        text: reply.text,
        markdown: reply.markdown,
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
