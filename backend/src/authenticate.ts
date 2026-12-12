import type { RequestHandler } from "express";
import { errors, jwtVerify } from "jose";

export function authenticate(key: Uint8Array): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +([^\s]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const reject = () => res.status(401).set("WWW-Authenticate", "Bearer")
      .json({ error: "Unauthorized" });
    if (!token) return reject();

    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ["HS256"],
        requiredClaims: ["exp", "sub"],
      });
      const id = Number(payload.sub);
      if (!Number.isSafeInteger(id) || id < 1 || String(id) !== payload.sub) return reject();
      res.locals.userId = id;
    } catch (error) {
      if (error instanceof errors.JOSEError) return reject();
      throw error;
    }
    next();
  };
}
