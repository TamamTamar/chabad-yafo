import type { RequestHandler } from "express";

// Bounded per-process burst protection; never logs client identifiers.
export const createRequestRateLimit = (maximumRequests: number, windowMs = 15 * 60 * 1000): RequestHandler => {
    const clients = new Map<string, { count: number; resetAt: number }>();
    return (req, res, next) => {
        const now = Date.now();
        for (const [key, entry] of clients) if (entry.resetAt <= now) clients.delete(key);
        const key = req.ip || req.socket.remoteAddress || "unknown";
        let entry = clients.get(key);
        if (!entry && clients.size >= 10000) {
            res.setHeader("Retry-After", "60");
            res.status(429).json({ success: false, message: "יותר מדי ניסיונות. נסו שוב בעוד מספר דקות." });
            return;
        }
        if (!entry) { entry = { count: 0, resetAt: now + windowMs }; clients.set(key, entry); }
        entry.count++;
        const seconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.setHeader("RateLimit-Limit", String(maximumRequests));
        res.setHeader("RateLimit-Remaining", String(Math.max(0, maximumRequests - entry.count)));
        if (entry.count > maximumRequests) {
            res.setHeader("Retry-After", String(seconds));
            res.status(429).json({ success: false, message: "יותר מדי ניסיונות. נסו שוב בעוד מספר דקות." });
            return;
        }
        next();
    };
};
