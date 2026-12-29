export const isPlayerId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{16,64}$/i.test(v);
