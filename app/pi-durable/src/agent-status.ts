type ConfigNode = { readonly data?: Readonly<Record<string, unknown>> | undefined };

const parse = (value: unknown): Record<string, unknown> | undefined => {
    if (typeof value !== 'string') return undefined;
    try {
        const parsed: unknown = JSON.parse(value);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : undefined;
    } catch {
        return undefined;
    }
};

/** Read model and effort from the one committed agent document; never edits or re-parses other docs. */
export const agentIdentity = (
    nodes: readonly ConfigNode[],
): { readonly model?: string; readonly effort?: string } => {
    const config = nodes.find((node) => node.data?.['doc'] === 'pi.agent');
    const agent = parse(config?.data?.['json']);
    const modelValue = agent?.['model'];
    const model =
        modelValue && typeof modelValue === 'object' && !Array.isArray(modelValue)
            ? (modelValue as Record<string, unknown>)
            : undefined;
    const effort =
        typeof agent?.['thinkingLevel'] === 'string'
            ? agent['thinkingLevel']
            : typeof model?.['providerThinkingLevel'] === 'string'
              ? model['providerThinkingLevel']
              : undefined;
    return {
        ...(typeof model?.['modelId'] === 'string' ? { model: model['modelId'] } : {}),
        ...(effort ? { effort } : {}),
    };
};
