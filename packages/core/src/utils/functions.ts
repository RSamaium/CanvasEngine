export function isPercent(value?: string | number) {
    if (!value) return false
    if (typeof value === "string") {
        return value.endsWith("%")
    }
    return false
}

/** Converts a numeric string ("10") to a number. Any other value, such as "50%", is returned as is. */
export function toNumeric<T>(value: T): T | number {
    if (typeof value !== "string" || value.trim() === "") return value
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : value
}
